-- =====================================================================
--  CLARIO AI — Migration « compte prof » : essai sans compte, enregistrement avec Google
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-insultes-1.sql (avant ou après -2). Peut être relancé sans casse.
--  Doit passer AVANT le déploiement du front et AVANT le redéploiement de l'Edge Function
--  analyze-questions (qui lit is_trial et analyses_count). L'ancien front n'utilise rien de nouveau.
--
--  - Un compte anonyme (prof en essai) peut créer UNE salle à la fois.
--  - rooms.is_trial : rempli par la base (créateur anonyme), remis à false dès que le
--    prof s'enregistre avec Google (même identifiant, liaison d'identité).
--  - rooms.analyses_count : nombre d'analyses IA (3 au plus pour une salle en essai,
--    vérifié par l'Edge Function analyze-questions).
--  - room_transfers : si le compte Google existe déjà, les salles d'essai y sont
--    rattachées grâce à un jeton à usage unique, valable 30 minutes.
-- =====================================================================


-- =====================================================================
-- 1. NOUVELLES COLONNES (jamais écrites par l'appli : seul « titre » l'est)
-- =====================================================================
alter table public.rooms add column if not exists is_trial boolean not null default false;
alter table public.rooms add column if not exists analyses_count integer not null default 0
  check (analyses_count >= 0);


-- =====================================================================
-- 2. CRÉATION DE SALLE : ouverte aux comptes anonymes (prof en essai)
--    Un compte ne crée et ne gère toujours que SES salles (prof_id = auth.uid()).
-- =====================================================================
drop policy if exists rooms_insert_prof on public.rooms;
create policy rooms_insert_prof on public.rooms
  for insert to authenticated
  with check (prof_id = auth.uid());

-- Salle en essai si le créateur est anonyme ; 1 salle à la fois en essai
create or replace function public.set_room_trial()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_anonymous boolean;
begin
  select u.is_anonymous into v_anonymous from auth.users u where u.id = new.prof_id;
  new.is_trial := coalesce(v_anonymous, true);   -- inconnu : traité comme un essai
  new.analyses_count := 0;

  if new.is_trial then
    -- Sérialise deux créations simultanées du même compte
    perform pg_advisory_xact_lock(hashtext('clario-trial-room-' || new.prof_id::text));
    if exists (select 1 from public.rooms where prof_id = new.prof_id) then
      raise exception 'En mode essai, vous pouvez avoir une salle à la fois. Enregistrez-vous avec Google pour en créer d''autres.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists rooms_trial on public.rooms;
create trigger rooms_trial before insert on public.rooms
  for each row execute function public.set_room_trial();


-- =====================================================================
-- 3. ENREGISTREMENT AVEC GOOGLE (même identifiant) : les salles ne sont plus en essai
--    Le trigger ne doit JAMAIS bloquer une connexion : toute erreur est ignorée
--    (l'Edge Function corrige aussi is_trial si besoin).
-- =====================================================================
create or replace function public.on_user_upgraded()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  begin
    update public.rooms set is_trial = false where prof_id = new.id and is_trial;
  exception when others then
    raise warning 'Clario : is_trial non mis à jour pour % : %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists clario_user_upgraded on auth.users;
create trigger clario_user_upgraded
  after update on auth.users
  for each row
  when (old.is_anonymous is true and new.is_anonymous is false)
  execute function public.on_user_upgraded();


-- =====================================================================
-- 4. COMPTE GOOGLE DÉJÀ EXISTANT : transfert des salles d'essai
-- =====================================================================
create table if not exists public.room_transfers (
  token_hash text primary key,                 -- empreinte SHA-256 du jeton (jamais le jeton)
  from_user  uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '30 minutes',
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
alter table public.room_transfers enable row level security;   -- aucune politique : illisible
revoke all on public.room_transfers from anon, authenticated;

-- Appelée par le prof EN ESSAI juste avant de se connecter avec le compte Google existant.
-- Renvoie le jeton (à garder 30 min dans le navigateur), ou null s'il n'a aucune salle.
create or replace function public.create_room_transfer()
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text;
begin
  if v_uid is null
     or not coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), false) then
    raise exception 'Seul un compte en mode essai peut transférer ses salles.';
  end if;
  if not exists (select 1 from public.rooms where prof_id = v_uid) then
    return null;
  end if;

  delete from public.room_transfers where from_user = v_uid or expires_at < now();
  -- 2 UUID aléatoires (générateur sûr de Postgres) : 244 bits
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.room_transfers (token_hash, from_user)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid);
  return v_token;
end;
$$;

-- Appelée après la connexion Google : rattache les salles d'essai au compte connecté.
-- Renvoie le nombre de salles rattachées.
create or replace function public.claim_room_transfer(p_token text)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_from  uuid;
  v_count integer;
begin
  if v_uid is null
     or coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'Connectez-vous avec Google pour récupérer vos salles d''essai.';
  end if;

  update public.room_transfers
  set used_at = now()
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    and used_at is null
    and expires_at > now()
  returning from_user into v_from;

  if v_from is null then
    raise exception 'Le délai pour récupérer vos salles d''essai est dépassé (30 minutes).';
  end if;
  if v_from = v_uid then
    return 0;
  end if;
  -- Seules des salles d'un compte encore anonyme peuvent être reprises
  if not coalesce((select u.is_anonymous from auth.users u where u.id = v_from), false) then
    raise exception 'Ces salles ne sont plus en mode essai.';
  end if;

  update public.rooms set prof_id = v_uid, is_trial = false where prof_id = v_from;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


-- =====================================================================
-- 5. ANALYSES IA : compteur (Edge Function, clé service role)
-- =====================================================================
create or replace function public.count_room_analysis(p_room_id uuid)
returns integer
language sql security definer
set search_path = public
as $$
  update public.rooms set analyses_count = analyses_count + 1
  where id = p_room_id
  returning analyses_count;
$$;


-- =====================================================================
-- 6. DROITS
-- =====================================================================
revoke execute on function public.set_room_trial()             from public, anon, authenticated;
revoke execute on function public.on_user_upgraded()           from public, anon, authenticated;
revoke execute on function public.count_room_analysis(uuid)    from public, anon, authenticated;
revoke execute on function public.create_room_transfer()        from public, anon;
revoke execute on function public.claim_room_transfer(text)    from public, anon;
grant  execute on function public.create_room_transfer()        to authenticated;
grant  execute on function public.claim_room_transfer(text)    to authenticated;
grant  execute on function public.count_room_analysis(uuid)    to service_role;

notify pgrst, 'reload schema';


-- =====================================================================
-- 7. VÉRIFICATION (attendu : 0, true, 1, 1, false, false)
-- =====================================================================
select 'salles existantes en essai' as verification, count(*)::text as resultat
from public.rooms where is_trial
union all
select 'création ouverte aux comptes anonymes',
       (not exists (select 1 from pg_policies
                    where tablename = 'rooms' and policyname = 'rooms_insert_prof'
                      and with_check ilike '%is_anonymous%'))::text
union all
select 'trigger 1 salle en essai', count(*)::text from pg_trigger where tgname = 'rooms_trial'
union all
select 'trigger enregistrement Google', count(*)::text from pg_trigger where tgname = 'clario_user_upgraded'
union all
select 'room_transfers lisible par l''appli',
       has_table_privilege('authenticated', 'public.room_transfers', 'SELECT')::text
union all
select 'is_trial modifiable par l''appli',
       has_column_privilege('authenticated', 'public.rooms', 'is_trial', 'UPDATE')::text;

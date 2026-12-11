-- =====================================================================
--  Clario AI — corrections de l'audit (docs/audit.md)
--  À coller dans Supabase > SQL Editor APRÈS migration-design-prof.sql,
--  et APRÈS la mise en ligne du front (Vercel) qui accompagne ce fichier.
--  Peut être relancé sans risque.
--
--  1. Signaux « je suis perdu » : un étudiant ne peut plus en envoyer en rafale.
--  2. Réactions : au plus 10 ajouts / changements par 10 s et par étudiant
--     (protège l'écran projeté des pluies d'emojis et de sons).
--  3. Codes de salle : au plus 20 codes inconnus essayés par 10 minutes et par
--     compte (empêche de deviner les codes à la chaîne).
-- =====================================================================


-- =====================================================================
-- 1. ANTI-SPAM : signaux « je suis perdu »
--    Un nouveau signal du même étudiant, dans la même salle, moins de 5 s après
--    le précédent est ignoré SANS erreur (le précédent est encore tout frais :
--    la jauge ne change pas, l'appli affiche toujours « Signal envoyé »).
--    Le trigger s'appelle signals_rate_limit : il passe APRÈS signals_fill_session
--    (ordre alphabétique).
-- =====================================================================
create index if not exists signals_user_room_created_idx
  on public.signals (user_id, room_id, created_at desc);

create or replace function public.limit_signal_rate()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    return new;   -- insertion côté serveur : pas de limite
  end if;

  -- Sérialise les envois d'un même étudiant dans une salle
  perform pg_advisory_xact_lock(hashtext('clario-signal-' || new.user_id::text || '-' || new.room_id::text));

  if exists (
    select 1 from public.signals
    where user_id = new.user_id
      and room_id = new.room_id
      and created_at > now() - interval '5 seconds'
  ) then
    return null;   -- ignoré : aucune ligne insérée, aucune erreur
  end if;

  return new;
end;
$$;

drop trigger if exists signals_rate_limit on public.signals;
create trigger signals_rate_limit before insert on public.signals
  for each row execute function public.limit_signal_rate();


-- =====================================================================
-- 2. ANTI-SPAM : réactions (ajout ou changement d'emoji)
--    Les retraits ne sont pas comptés : la suppression en cascade d'une salle
--    ou d'une question n'est jamais bloquée.
-- =====================================================================
create table if not exists public.reaction_log (
  user_id    uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists reaction_log_idx on public.reaction_log (user_id, created_at desc);
alter table public.reaction_log enable row level security;   -- aucune politique : illisible par l'appli
revoke all on public.reaction_log from anon, authenticated;

create or replace function public.limit_reaction_rate()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_recent int;
begin
  if v_uid is null then
    return new;   -- clé service role : pas de limite
  end if;

  perform pg_advisory_xact_lock(hashtext('clario-reaction-' || v_uid::text));

  select count(*) into v_recent from public.reaction_log
  where user_id = v_uid and created_at > now() - interval '10 seconds';
  if v_recent >= 10 then
    raise exception 'Doucement : attends quelques secondes avant de réagir à nouveau.' using errcode = 'P0001';
  end if;

  -- Le journal reste minuscule : on ne garde que la dernière minute
  delete from public.reaction_log where user_id = v_uid and created_at < now() - interval '1 minute';
  insert into public.reaction_log (user_id) values (v_uid);
  return new;
end;
$$;

drop trigger if exists reactions_rate_limit on public.reactions;
create trigger reactions_rate_limit before insert or update on public.reactions
  for each row execute function public.limit_reaction_rate();


-- =====================================================================
-- 3. CODES DE SALLE : 20 codes inconnus au plus par 10 minutes et par compte
--    Un code inconnu ne lève plus d'erreur (sinon l'essai ne serait pas
--    enregistré) : la fonction ne renvoie aucune ligne, et l'appli affiche
--    « Code de salle inconnu », comme avant.
-- =====================================================================
create table if not exists public.join_failures (
  user_id    uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists join_failures_idx on public.join_failures (user_id, created_at desc);
alter table public.join_failures enable row level security;   -- aucune politique : illisible par l'appli
revoke all on public.join_failures from anon, authenticated;

create or replace function public.join_room(p_code text)
returns table (id uuid, titre text)
language plpgsql security definer
set search_path = public
as $$
declare
  v_room  public.rooms%rowtype;
  v_fails int;
begin
  if auth.uid() is null then
    raise exception 'Vous devez être connecté pour rejoindre une salle.';
  end if;

  select count(*) into v_fails from public.join_failures f
  where f.user_id = auth.uid() and f.created_at > now() - interval '10 minutes';
  if v_fails >= 20 then
    raise exception 'Trop de codes essayés. Patiente quelques minutes avant de réessayer.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms r
  where r.code = upper(trim(p_code));

  if not found then
    delete from public.join_failures f
    where f.user_id = auth.uid() and f.created_at < now() - interval '1 day';
    insert into public.join_failures (user_id) values (auth.uid());
    return;   -- aucune ligne : code inconnu
  end if;

  insert into public.room_members (room_id, user_id)
  values (v_room.id, auth.uid())
  on conflict do nothing;

  return query select v_room.id, v_room.titre;
end;
$$;


-- =====================================================================
-- 4. DROITS SUR LES FONCTIONS
-- =====================================================================
revoke execute on function public.limit_signal_rate()   from public, anon, authenticated;
revoke execute on function public.limit_reaction_rate() from public, anon, authenticated;
revoke execute on function public.join_room(text)       from public, anon;
grant  execute on function public.join_room(text)       to authenticated;


-- =====================================================================
-- 5. VÉRIFICATION (facultatif) : sélectionne ces lignes puis « Run selected ».
--    Attendu : « aucune » pour les trois premières, false, puis 4.
-- =====================================================================
-- select 'tables sans RLS' as verification,
--        coalesce(string_agg(c.relname, ', '), 'aucune') as resultat
-- from pg_class c join pg_namespace n on n.oid = c.relnamespace
-- where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
-- union all
-- select 'fonctions SECURITY DEFINER sans search_path',
--        coalesce(string_agg(p.proname, ', '), 'aucune')
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.prosecdef
--   and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
-- union all
-- select 'vues sans security_invoker',
--        coalesce(string_agg(c.relname, ', '), 'aucune')
-- from pg_class c join pg_namespace n on n.oid = c.relnamespace
-- where n.nspname = 'public' and c.relkind = 'v'
--   and not coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on'], false)
-- union all
-- select 'questions.user_id lisible',
--        has_column_privilege('authenticated', 'public.questions', 'user_id', 'SELECT')::text
-- union all
-- select 'triggers anti-spam', count(*)::text from pg_trigger
-- where tgname in ('questions_rate_limit', 'rooms_creation_limit', 'signals_rate_limit', 'reactions_rate_limit');


notify pgrst, 'reload schema';

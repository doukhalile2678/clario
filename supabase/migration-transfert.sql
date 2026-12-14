-- =====================================================================
--  Clario : passage de l'essai à Google (correctif)
--  À exécuter APRÈS migration-limites.sql, AVANT de pousser l'appli.
--  Le script peut être relancé sans risque.
--
--  1. Transfert des salles d'essai vers un compte Google déjà inscrit :
--     la salle redevient une salle normale (plus de fin d'essai), le journal
--     de ses analyses suit (il garde sa marque « essai »), messages précis.
--  2. Enregistrement avec Google (même compte) : fin d'essai effacée aussi.
--  3. Annulation : le jeton de transfert est supprimé tout de suite.
--  Les essais par IP (private.trial_starts) et les quotas du jour ne bougent pas.
-- =====================================================================


-- =====================================================================
-- 1. TRANSFERT VERS UN COMPTE GOOGLE DÉJÀ INSCRIT
-- =====================================================================
create or replace function public.claim_room_transfer(p_token text)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_transfer public.room_transfers%rowtype;
  v_rooms    uuid[];
begin
  if v_uid is null
     or coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'Connectez-vous avec Google pour récupérer votre salle d''essai.' using errcode = 'P0001';
  end if;

  select * into v_transfer
  from public.room_transfers
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;

  if not found then
    raise exception 'Ce transfert n''est plus valable : réessayez « Enregistrer avec Google » depuis votre salle d''essai.' using errcode = 'P0001';
  end if;
  if v_transfer.used_at is not null then
    raise exception 'Cette salle d''essai a déjà été ajoutée à un compte Google.' using errcode = 'P0001';
  end if;
  if v_transfer.expires_at <= now() then
    raise exception 'Le délai pour ajouter votre salle d''essai est dépassé (30 minutes).' using errcode = 'P0001';
  end if;

  update public.room_transfers set used_at = now() where token_hash = v_transfer.token_hash;

  -- Même compte (enregistrement réussi avec Google) : rien à déplacer
  if v_transfer.from_user = v_uid then
    return 0;
  end if;
  -- Seules les salles d'un compte encore anonyme peuvent être reprises
  if not coalesce((select u.is_anonymous from auth.users u where u.id = v_transfer.from_user), false) then
    raise exception 'Cette salle n''est plus en mode essai.' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(id), '{}') into v_rooms
  from public.rooms where prof_id = v_transfer.from_user;

  if cardinality(v_rooms) = 0 then
    raise exception 'Votre salle d''essai n''existe plus : elle a été supprimée.' using errcode = 'P0001';
  end if;

  -- La salle devient une salle normale du compte Google (essai terminé ou non : réactivée)
  update public.rooms
  set prof_id = v_uid, is_trial = false, trial_expires_at = null
  where id = any(v_rooms);

  -- Le journal de ses analyses suit la salle. Il garde sa marque « essai » (is_trial) :
  -- ces analyses ne comptent pas dans les 20 par jour du compte Google, et les quotas
  -- globaux du jour (qui comptent toutes les lignes) restent identiques.
  update public.analysis_log
  set prof_id = v_uid
  where prof_id = v_transfer.from_user and room_id = any(v_rooms);

  return cardinality(v_rooms);
end;
$$;


-- =====================================================================
-- 2. ENREGISTREMENT AVEC GOOGLE (même compte) : plus de fin d'essai
-- =====================================================================
create or replace function public.on_user_upgraded()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  begin
    update public.rooms set is_trial = false, trial_expires_at = null
    where prof_id = new.id and (is_trial or trial_expires_at is not null);
  exception when others then
    raise warning 'Clario : essai non retiré pour % : %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- Salles déjà enregistrées ou transférées avant ce correctif
update public.rooms set trial_expires_at = null
where not is_trial and trial_expires_at is not null;


-- =====================================================================
-- 3. ANNULATION : le jeton de transfert du compte connecté est supprimé
-- =====================================================================
create or replace function public.cancel_room_transfer()
returns void
language sql security definer
set search_path = public
as $$
  delete from public.room_transfers
  where from_user = auth.uid() and used_at is null;
$$;


-- =====================================================================
-- 4. DROITS
-- =====================================================================
revoke execute on function public.claim_room_transfer(text)   from public, anon;
revoke execute on function public.cancel_room_transfer()      from public, anon;
revoke execute on function public.on_user_upgraded()          from public, anon, authenticated;
grant  execute on function public.claim_room_transfer(text)   to authenticated;
grant  execute on function public.cancel_room_transfer()      to authenticated;


-- =====================================================================
-- 5. VÉRIFICATION (résultat attendu : true, true, 0)
-- =====================================================================
select 'transfert : fin d''essai effacée' as verification,
       (pg_get_functiondef('public.claim_room_transfer(text)'::regprocedure) like '%trial_expires_at = null%')::text as resultat
union all
select 'annulation disponible',
       (to_regprocedure('public.cancel_room_transfer()') is not null)::text
union all
select 'salles normales avec une fin d''essai',
       (select count(*) from public.rooms where not is_trial and trial_expires_at is not null)::text;

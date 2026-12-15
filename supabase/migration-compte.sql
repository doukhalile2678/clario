-- =====================================================================
--  CLARIO AI — Migration « compte » : « Mon compte » et suppression du compte
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-pause.sql. Peut être relancé sans casse.
--  Compatible avec le site actuel (deux fonctions nouvelles, rien n'est modifié).
--
--  1. get_my_usage() : analyses IA utilisées aujourd'hui par le prof connecté (compte Google),
--     comptées exactement comme la limite du jour (get_analysis_status).
--  2. delete_account_data(p_user_id) : efface les salles du compte (et, en cascade, leurs
--     séances, questions, réactions, thèmes, signaux) et les journaux anti-abus qui portent
--     son identifiant. Réservée à la clé service_role : seule l'Edge Function
--     « delete-account » l'appelle, avec l'identifiant tiré du jeton de connexion, puis
--     supprime le compte (auth.admin.deleteUser).
--     Gardé : le journal des analyses (analysis_log : ni nom, ni e-mail, ni texte ; le lien
--     vers la salle est vidé), pour que les plafonds du jour restent justes.
-- =====================================================================


-- =====================================================================
-- 1. ANALYSES UTILISÉES AUJOURD'HUI (compte Google)
-- =====================================================================
create or replace function public.get_my_usage()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_used integer;
begin
  if v_uid is null then
    raise exception 'Non connecté.';
  end if;

  select count(*) into v_used from public.analysis_log
  where prof_id = v_uid and not is_trial and status in ('ok', 'reserve')
    and created_at >= private.quota_day_start();

  return jsonb_build_object(
    'used', v_used,
    'limit', private.app_limit('prof_daily_analyses', 20),
    'now', now()
  );
end;
$$;


-- =====================================================================
-- 2. EFFACER LES DONNÉES D'UN COMPTE (service_role seulement)
--    Refuse un compte d'essai (anonyme) et un compte inconnu.
-- =====================================================================
create or replace function public.delete_account_data(p_user_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_anonymous boolean;
  v_rooms     integer;
begin
  select is_anonymous into v_anonymous from auth.users where id = p_user_id;
  if not found then
    raise exception 'Compte introuvable.' using errcode = 'P0001';
  end if;
  if coalesce(v_anonymous, false) then
    raise exception 'Un compte d''essai ne se supprime pas ici.' using errcode = 'P0001';
  end if;

  -- Salles du compte : séances, questions, réactions, thèmes, signaux, membres suivent en cascade.
  -- Le journal des analyses garde ses lignes (lien vers la salle vidé : on delete set null).
  delete from public.rooms where prof_id = p_user_id;
  get diagnostics v_rooms = row_count;

  -- Journaux anti-abus qui portent l'identifiant du compte
  delete from public.room_creation_log where prof_id = p_user_id;
  delete from public.reaction_log      where user_id = p_user_id;
  delete from public.join_failures     where user_id = p_user_id;
  delete from public.room_transfers    where from_user = p_user_id;
  delete from private.trial_starts     where user_id = p_user_id;

  return jsonb_build_object('rooms', v_rooms);
end;
$$;


-- =====================================================================
-- 3. DROITS
-- =====================================================================
revoke execute on function public.get_my_usage()             from public, anon;
grant  execute on function public.get_my_usage()             to authenticated;
revoke execute on function public.delete_account_data(uuid)  from public, anon, authenticated;
grant  execute on function public.delete_account_data(uuid)  to service_role;

notify pgrst, 'reload schema';


-- =====================================================================
-- 4. VÉRIFICATION (attendu : true, true, false)
-- =====================================================================
select 'get_my_usage' as verification,
       (to_regprocedure('public.get_my_usage()') is not null)::text as resultat
union all
select 'delete_account_data',
       (to_regprocedure('public.delete_account_data(uuid)') is not null)::text
union all
select 'delete_account_data appelable par l''appli',
       has_function_privilege('authenticated', 'public.delete_account_data(uuid)', 'EXECUTE')::text;

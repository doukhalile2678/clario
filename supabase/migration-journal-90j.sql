-- =====================================================================
--  CLARIO AI — Migration « journal 90 j » : le journal des analyses IA est vidé après 90 jours
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-compte.sql. Peut être relancé sans casse.
--  Compatible avec le site actuel (rien ne change pour l'appli ni pour l'Edge Function).
--
--  - Les lignes de public.analysis_log de plus de 90 jours sont effacées, pour tous les comptes
--    (comptes Google, essais, comptes supprimés).
--  - Le nettoyage est ajouté à la tâche planifiée existante « clario-maintenance » (pg_cron,
--    chaque minute) ; il ne s'exécute qu'une fois par jour (GMT), et rattrape un jour manqué.
--  - Le reste de la tâche (fin des essais, salles d'essai supprimées, trial_starts) est recopié
--    à l'identique de migration-limites.sql.
--  - Les limites ne changent pas : elles ne regardent que le jour en cours, la dernière minute
--    ou la séance en cours.
--  Si migration-limites.sql est relancée un jour, relancer ensuite celle-ci.
-- =====================================================================


-- =====================================================================
-- 1. NETTOYAGE DU JOURNAL (une fois par jour)
-- =====================================================================
create table if not exists private.maintenance_days (
  task     text primary key,
  last_day date not null
);
revoke all on private.maintenance_days from public, anon, authenticated;

-- Efface les lignes de plus de 90 jours ; renvoie leur nombre
create or replace function private.purge_analysis_log()
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  delete from public.analysis_log where created_at < now() - interval '90 days';
  get diagnostics v_count = row_count;
  insert into private.maintenance_days (task, last_day)
  values ('journal-analyses', (now() at time zone 'utc')::date)
  on conflict (task) do update set last_day = excluded.last_day;
  return v_count;
end;
$$;


-- =====================================================================
-- 2. TÂCHE PLANIFIÉE (chaque minute) : même contenu + le nettoyage du jour
-- =====================================================================
create or replace function private.clario_maintenance()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  -- Essai écoulé : la séance en cours se termine (les téléphones le voient en direct)
  update public.sessions s
  set ended_at = greatest(r.trial_expires_at, s.started_at)
  from public.rooms r
  where s.room_id = r.id and s.ended_at is null
    and r.is_trial and r.trial_expires_at is not null and r.trial_expires_at <= now();

  -- Salles d'essai jamais enregistrées : supprimées N jours après la fin de l'essai
  -- (ou après leur création si aucune séance n'a été démarrée)
  delete from public.rooms
  where is_trial
    and coalesce(trial_expires_at, created_at)
        < now() - make_interval(days => private.app_limit('trial_delete_days', 7));

  delete from private.trial_starts where created_at < now() - interval '48 hours';

  -- Journal des analyses : lignes de plus de 90 jours, une fois par jour (GMT)
  if not exists (select 1 from private.maintenance_days
                 where task = 'journal-analyses' and last_day >= (now() at time zone 'utc')::date) then
    perform private.purge_analysis_log();
  end if;
end;
$$;


-- =====================================================================
-- 3. DROITS (réservé à la base : ni l'appli ni les étudiants)
-- =====================================================================
revoke execute on function private.purge_analysis_log() from public, anon, authenticated;
revoke execute on function private.clario_maintenance() from public, anon, authenticated;

-- Premier nettoyage tout de suite (les jours suivants : la tâche planifiée)
select private.purge_analysis_log();


-- =====================================================================
-- 4. VÉRIFICATION (attendu : true, false, 0, 1)
--    La dernière ligne vaut 0 si pg_cron n'est pas activé.
-- =====================================================================
select 'tâche planifiée avec le nettoyage du journal' as verification,
       (pg_get_functiondef('private.clario_maintenance()'::regprocedure) like '%purge_analysis_log%')::text as resultat
union all
select 'nettoyage appelable par l''appli',
       has_function_privilege('authenticated', 'private.purge_analysis_log()', 'EXECUTE')::text
union all
select 'lignes du journal de plus de 90 jours',
       (select count(*) from public.analysis_log where created_at < now() - interval '90 days')::text
union all
select 'tâche pg_cron', private.cron_job_count()::text;

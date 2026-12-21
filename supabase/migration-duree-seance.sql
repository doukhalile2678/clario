-- =====================================================================
--  CLARIO AI — Migration « durée des séances » : toute séance se termine seule après 3 h
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-journal-90j.sql (et migration-pause.sql). Peut être relancé sans casse.
--  Aucune Edge Function à redéployer.
--
--  - Nouvelle limite app_limits.max_session_minutes = 180 (modifiable dans Table Editor :
--    vaut pour les séances démarrées ensuite).
--  - Chaque séance a une heure de fin prévue (sessions.auto_end_at) : début + 180 min.
--    Une séance ouverte, en direct OU en pause, se termine seule à cette heure
--    (tâche planifiée « clario-maintenance », chaque minute). Les téléphones voient
--    « Séance terminée » en direct ; la séance va dans l'historique, comme une fin normale.
--  - Le prof peut prolonger d'1 h (extend_session), autant de fois que nécessaire ; jamais
--    une salle d'essai, qui garde sa règle des 3 h (trial_expires_at), appliquée en premier.
--  - Séances déjà ouvertes au moment de la migration : fin prévue = leur début + 180 min ;
--    celles ouvertes depuis plus longtemps se terminent dans la minute qui suit.
--  - La tâche planifiée reprend à l'identique migration-journal-90j.sql (fin des essais,
--    salles d'essai supprimées, trial_starts, nettoyage du journal à 90 jours) et ajoute la
--    fin des séances. Si migration-limites.sql ou migration-journal-90j.sql sont relancées
--    un jour, relancer ensuite celle-ci.
-- =====================================================================


-- =====================================================================
-- 1. LIMITE ET HEURE DE FIN PRÉVUE
-- =====================================================================
insert into public.app_limits (key, value, description) values
  ('max_session_minutes', 180, 'Toutes les séances : fin automatique (minutes après le début, ou après la dernière prolongation d''1 h)')
on conflict (key) do nothing;

alter table public.sessions add column if not exists auto_end_at timestamptz;   -- fin automatique prévue

-- Séances déjà ouvertes : fin prévue à partir de leur début
update public.sessions
set auto_end_at = started_at + make_interval(mins => private.app_limit('max_session_minutes', 180))
where ended_at is null and auto_end_at is null;

-- Nouvelle séance : fin prévue calculée par la base (l'appli ne peut pas la choisir)
create or replace function private.set_session_auto_end()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  new.auto_end_at := new.started_at + make_interval(mins => private.app_limit('max_session_minutes', 180));
  return new;
end;
$$;

drop trigger if exists sessions_auto_end on public.sessions;
create trigger sessions_auto_end before insert on public.sessions
  for each row execute function private.set_session_auto_end();


-- =====================================================================
-- 2. PROLONGER D'1 H (prof de la salle ; jamais une salle d'essai)
--    La fin prévue recule d'1 h. Renvoie la séance, ou null si aucune n'est ouverte.
-- =====================================================================
create or replace function public.extend_session(p_room_id uuid)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut prolonger la séance.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and is_trial) then
    raise exception 'Une salle d''essai ne peut pas être prolongée : enregistrez-vous avec Google pour des séances sans limite d''essai.' using errcode = 'P0001';
  end if;

  update public.sessions
  set auto_end_at = greatest(
        coalesce(auto_end_at, started_at + make_interval(mins => private.app_limit('max_session_minutes', 180))),
        now()) + interval '1 hour'
  where room_id = p_room_id and ended_at is null
  returning * into v;

  return v;
end;
$$;


-- =====================================================================
-- 3. TÂCHE PLANIFIÉE (chaque minute) : contenu de migration-journal-90j.sql + fin des séances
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

  -- Durée maximale atteinte (depuis le début ou la dernière prolongation), en direct ou en pause :
  -- la séance se termine à son heure prévue (les téléphones le voient en direct)
  update public.sessions
  set ended_at = greatest(auto_end_at, started_at)
  where ended_at is null and auto_end_at is not null and auto_end_at <= now();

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
-- 4. DROITS
-- =====================================================================
revoke execute on function private.set_session_auto_end() from public, anon, authenticated;
revoke execute on function private.clario_maintenance()   from public, anon, authenticated;
revoke execute on function public.extend_session(uuid)    from public, anon;
grant  execute on function public.extend_session(uuid)    to authenticated;

notify pgrst, 'reload schema';


-- =====================================================================
-- 5. VÉRIFICATION (attendu : 180, true, true, 0, true, false, 1)
--    La dernière ligne vaut 0 si pg_cron n'est pas activé.
-- =====================================================================
select 'durée maximale (minutes)' as verification,
       (select value from public.app_limits where key = 'max_session_minutes')::text as resultat
union all
select 'tâche planifiée : fin des séances',
       (pg_get_functiondef('private.clario_maintenance()'::regprocedure) like '%auto_end_at <= now()%')::text
union all
select 'tâche planifiée : nettoyage du journal gardé',
       (pg_get_functiondef('private.clario_maintenance()'::regprocedure) like '%purge_analysis_log%')::text
union all
select 'séances ouvertes sans fin prévue',
       (select count(*) from public.sessions where ended_at is null and auto_end_at is null)::text
union all
select 'prolongation appelable par un prof',
       has_function_privilege('authenticated', 'public.extend_session(uuid)', 'EXECUTE')::text
union all
select 'prolongation appelable sans compte',
       has_function_privilege('anon', 'public.extend_session(uuid)', 'EXECUTE')::text
union all
select 'tâche pg_cron', private.cron_job_count()::text;

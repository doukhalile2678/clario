-- =====================================================================
--  CLARIO AI — Migration « pause » : mettre une séance en pause, puis la reprendre
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-reactions.sql, AVANT de pousser la refonte v3.
--  Peut être relancé sans casse. Compatible avec le site actuel : tant qu'aucune
--  séance n'est mise en pause, rien ne change (les nouvelles colonnes restent vides).
--
--  Pendant une pause :
--  - la séance reste ouverte (ended_at vide) : mêmes questions, mêmes thèmes ;
--  - la base refuse les signaux « perdu », les questions et les réactions, avec un message clair ;
--  - la jauge est vide (active_signals ne renvoie rien) ; à la reprise, les signaux
--    d'avant la pause ne reviennent pas ;
--  - l'analyse IA reste possible (thèmes acceptés) ;
--  - « Terminer » marche comme avant ; la fin d'essai automatique (pg_cron) ferme aussi
--    une séance en pause : la pause ne prolonge pas les 3 h d'essai.
--  Les téléphones voient la pause en direct : sessions est déjà dans Realtime.
-- =====================================================================


-- =====================================================================
-- 1. COLONNES
-- =====================================================================
alter table public.sessions add column if not exists paused_at  timestamptz;   -- null = pas en pause
alter table public.sessions add column if not exists resumed_at timestamptz;   -- dernière reprise


-- =====================================================================
-- 2. METTRE EN PAUSE, REPRENDRE (prof de la salle, mêmes droits que end_session)
-- =====================================================================
create or replace function public.pause_session(p_room_id uuid)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut mettre la séance en pause.';
  end if;

  update public.sessions set paused_at = now()
  where room_id = p_room_id and ended_at is null and paused_at is null
  returning * into v;
  if found then
    return v;
  end if;

  -- Déjà en pause : on la renvoie telle quelle
  select * into v from public.sessions where room_id = p_room_id and ended_at is null;
  if not found then
    raise exception 'Aucune séance en cours.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create or replace function public.resume_session(p_room_id uuid)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut reprendre la séance.';
  end if;

  if private.room_trial_expired(p_room_id) then
    raise exception 'Votre essai est terminé : cette salle est en lecture seule. Enregistrez-vous avec Google (gratuit) pour la réactiver et la garder.'
      using errcode = 'P0001';
  end if;

  update public.sessions set paused_at = null, resumed_at = now()
  where room_id = p_room_id and ended_at is null and paused_at is not null
  returning * into v;
  if found then
    return v;
  end if;

  -- Pas en pause : on renvoie la séance en cours
  select * into v from public.sessions where room_id = p_room_id and ended_at is null;
  if not found then
    raise exception 'Aucune séance en cours.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;


-- =====================================================================
-- 3. DÉMARRER = REPRENDRE une séance en pause
--    (reprend start_session de migration-sujet.sql ; l'ancienne forme sans sujet l'appelle)
-- =====================================================================
create or replace function public.start_session(p_room_id uuid, p_subject text)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v         public.sessions;
  v_subject text;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut démarrer une séance.';
  end if;

  if private.room_trial_expired(p_room_id) then
    raise exception 'Votre essai est terminé : cette salle est en lecture seule. Enregistrez-vous avec Google (gratuit) pour la réactiver et la garder.'
      using errcode = 'P0001';
  end if;

  v_subject := private.clean_subject(p_subject);

  -- Déjà une séance ouverte : on la renvoie (son sujet ne change pas ici) ; en pause, elle reprend
  select * into v from public.sessions where room_id = p_room_id and ended_at is null;
  if found then
    if v.paused_at is not null then
      update public.sessions set paused_at = null, resumed_at = now()
      where id = v.id
      returning * into v;
    end if;
    return v;
  end if;

  begin
    insert into public.sessions (room_id, subject) values (p_room_id, v_subject) returning * into v;
  exception when unique_violation then
    -- Deux clics simultanés : l'autre a déjà créé la séance
    select * into v from public.sessions where room_id = p_room_id and ended_at is null;
  end;

  update public.rooms
  set trial_expires_at = now() + make_interval(mins => private.app_limit('trial_minutes', 180))
  where id = p_room_id and is_trial and trial_expires_at is null;

  return v;
end;
$$;


-- =====================================================================
-- 4. SIGNAUX ET QUESTIONS REFUSÉS PENDANT LA PAUSE
--    (reprend fill_session_id de migration-limites.sql ; les thèmes de l'analyse restent acceptés)
-- =====================================================================
create or replace function public.fill_session_id()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_session uuid;
  v_paused  timestamptz;
begin
  select id, paused_at into v_session, v_paused
  from public.sessions
  where room_id = new.room_id and ended_at is null;

  if v_session is null or private.room_trial_expired(new.room_id) then
    raise exception 'Aucune séance en cours' using errcode = 'P0001';
  end if;

  if v_paused is not null and tg_table_name in ('questions', 'signals') then
    raise exception 'Séance en pause : réessaie quand le prof la reprend.' using errcode = 'P0001';
  end if;

  new.session_id := v_session;   -- toujours la séance en cours, jamais une valeur envoyée par l'appli
  return new;
end;
$$;


-- =====================================================================
-- 5. RÉACTIONS REFUSÉES PENDANT LA PAUSE
--    (reprend set_reaction de migration-reactions.sql, plus la pause)
-- =====================================================================
create or replace function public.set_reaction(p_question_id uuid, p_emoji text)
returns text   -- 'added' | 'replaced' | 'removed'
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_ended   timestamptz;
  v_paused  timestamptz;
  v_hidden  timestamptz;
  v_access  text;
  v_current text;
  v_choices text[];
begin
  if p_emoji is null or not (p_emoji = any (private.reaction_catalog())) then
    raise exception 'Réaction inconnue : %', p_emoji using errcode = 'P0001';
  end if;

  select q.room_id, s.ended_at, s.paused_at, q.hidden_at, private.question_access(q.id)
    into v_room_id, v_ended, v_paused, v_hidden, v_access
  from public.questions q
  join public.sessions s on s.id = q.session_id
  where q.id = p_question_id;

  if v_room_id is null or v_access is null then
    raise exception 'Question introuvable.';
  end if;
  if v_hidden is not null then
    raise exception 'Cette question a été masquée par le prof.';
  end if;
  if v_ended is not null then
    raise exception 'Cette séance est terminée : les réactions sont fermées.';
  end if;
  if v_paused is not null then
    raise exception 'Séance en pause : les réactions reprennent avec la séance.' using errcode = 'P0001';
  end if;
  if not public.is_room_member(v_room_id) then
    raise exception 'Vous n''êtes pas membre de cette salle.';
  end if;

  select emoji into v_current from public.reactions
  where question_id = p_question_id and user_id = auth.uid();

  -- Retirer sa propre réaction : toujours possible, même si le prof ne la propose plus
  if v_current is not null and v_current = p_emoji then
    delete from public.reactions
    where question_id = p_question_id and user_id = auth.uid();
    return 'removed';
  end if;

  -- Ajouter ou changer : seulement une réaction proposée dans la salle
  select reaction_choices into v_choices from public.rooms where id = v_room_id;
  if not (p_emoji = any (coalesce(v_choices, array[]::text[]))) then
    raise exception 'Cette réaction n''est pas proposée dans cette salle.' using errcode = 'P0001';
  end if;

  if v_current is null then
    insert into public.reactions (question_id, user_id, emoji)
    values (p_question_id, auth.uid(), p_emoji);
    return 'added';
  else
    update public.reactions set emoji = p_emoji, created_at = now()
    where question_id = p_question_id and user_id = auth.uid();
    return 'replaced';
  end if;
end;
$$;


-- =====================================================================
-- 6. JAUGE « JE SUIS PERDU » : vide pendant la pause ; après la reprise, seuls les
--    signaux envoyés depuis la reprise comptent (reprend la vue de migration-insultes-1.sql)
-- =====================================================================
create or replace view public.active_signals
with (security_invoker = true) as
  select distinct on (s.room_id, s.user_id)
         s.id, s.room_id, s.user_id, s.created_at
  from public.signals s
  join public.sessions se on se.id = s.session_id and se.ended_at is null
  where s.created_at > now() - interval '2 minutes'
    and se.paused_at is null
    and (se.resumed_at is null or s.created_at > se.resumed_at)
    and not private.is_muted(s.session_id, s.user_id)
  order by s.room_id, s.user_id, s.created_at desc;

grant select on public.active_signals to authenticated;


-- =====================================================================
-- 7. DROITS
-- =====================================================================
revoke execute on function public.pause_session(uuid)              from public, anon;
revoke execute on function public.resume_session(uuid)             from public, anon;
revoke execute on function public.start_session(uuid, text)        from public, anon;
revoke execute on function public.set_reaction(uuid, text)         from public, anon;
revoke execute on function public.fill_session_id()                from public, anon, authenticated;
grant  execute on function public.pause_session(uuid)              to authenticated;
grant  execute on function public.resume_session(uuid)             to authenticated;
grant  execute on function public.start_session(uuid, text)        to authenticated;
grant  execute on function public.set_reaction(uuid, text)         to authenticated;

notify pgrst, 'reload schema';


-- =====================================================================
-- 8. VÉRIFICATION (attendu : 2, true, true, true, true, false)
-- =====================================================================
select 'colonnes paused_at et resumed_at' as verification, count(*)::text as resultat
from information_schema.columns
where table_schema = 'public' and table_name = 'sessions' and column_name in ('paused_at', 'resumed_at')
union all
select 'pause_session et resume_session',
       (to_regprocedure('public.pause_session(uuid)') is not null
        and to_regprocedure('public.resume_session(uuid)') is not null)::text
union all
select 'questions et signaux refusés en pause',
       (pg_get_functiondef('public.fill_session_id()'::regprocedure) like '%v_paused%')::text
union all
select 'réactions refusées en pause',
       (pg_get_functiondef('public.set_reaction(uuid, text)'::regprocedure) like '%v_paused%')::text
union all
select 'jauge vide en pause',
       (pg_get_viewdef('public.active_signals'::regclass) like '%paused_at%')::text
union all
select 'questions.user_id lisible',
       has_column_privilege('authenticated', 'public.questions', 'user_id', 'SELECT')::text;

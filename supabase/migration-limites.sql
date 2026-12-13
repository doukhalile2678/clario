-- =====================================================================
--  CLARIO AI — Migration « limites anti-abus » (étape 3)
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-compte-prof.sql. Peut être relancé sans casse
--  (les valeurs déjà modifiées dans app_limits sont gardées).
--  Doit passer AVANT le déploiement du front et AVANT le redéploiement de
--  l'Edge Function analyze-questions. L'ancien front et l'ancienne fonction
--  continuent de marcher avec cette migration.
--  Activer d'abord l'extension pg_cron (Database > Extensions) : sinon la tâche
--  planifiée n'est pas créée (les refus côté serveur s'appliquent quand même).
--
--  - app_limits : tous les chiffres, modifiables dans Table Editor sans redéployer.
--  - Salle d'essai : active 3 h à partir de sa première séance, puis lecture seule ;
--    supprimée 7 jours après si le prof ne s'est pas enregistré avec Google.
--  - Analyses IA : journal analysis_log ; quotas réservés de façon atomique
--    (par séance, par minute pour toute l'appli, par jour, essais) ; cache.
--  - Essais : 5 comptes d'essai par adresse IP et par jour (IP jamais stockée
--    en clair : empreinte salée, effacée après 48 h).
-- =====================================================================


-- =====================================================================
-- 1. CHIFFRES (Table Editor > app_limits > modifier « value »)
-- =====================================================================
create table if not exists public.app_limits (
  key         text primary key,
  value       integer not null check (value >= 0),
  description text
);
alter table public.app_limits enable row level security;   -- aucune politique : illisible par l'appli
revoke all on public.app_limits from anon, authenticated;

insert into public.app_limits (key, value, description) values
  ('trial_minutes',                180, 'Essai : durée d''une salle (minutes) à partir du démarrage de sa première séance'),
  ('trial_delete_days',              7, 'Essai : suppression des salles non enregistrées (jours après la fin de l''essai)'),
  ('trial_max_analyses',             3, 'Essai : analyses IA réussies par compte d''essai (= par salle, 1 salle à la fois)'),
  ('trial_starts_per_ip_daily',      5, 'Essai : comptes d''essai par adresse IP sur 24 h'),
  ('prof_daily_analyses',           20, 'Compte Google : analyses IA réussies par prof et par jour (minuit GMT)'),
  ('global_daily_analyses',         46, 'Toute l''appli : analyses IA réussies par jour (minuit GMT)'),
  ('trial_global_daily_analyses',   14, 'Toute l''appli : analyses IA réussies par jour pour les essais (inclus dans le plafond global)'),
  ('global_analyses_per_minute',     2, 'Toute l''appli : appels à l''IA sur 60 secondes glissantes'),
  ('session_cooldown_seconds',      60, 'Délai entre deux analyses d''une même séance (secondes)'),
  ('min_questions',                  3, 'Nombre minimum de questions visibles pour lancer une analyse'),
  ('max_questions',                150, 'Questions envoyées à l''IA au plus (les plus récentes)'),
  ('question_max_chars',           280, 'Chaque question est coupée à ce nombre de caractères'),
  ('questions_budget_chars',      8000, 'Budget total de caractères des questions envoyées à l''IA'),
  ('max_tokens',                  1200, 'Réponse de l''IA : nombre maximum de tokens')
on conflict (key) do nothing;

-- Lecture d'un chiffre (fonctions SQL et Edge Function)
create or replace function private.app_limit(p_key text, p_default integer)
returns integer
language sql stable security definer
set search_path = public
as $$
  select coalesce((select value from public.app_limits where key = p_key), p_default);
$$;


-- =====================================================================
-- 2. SALLE D'ESSAI TEMPORAIRE
-- =====================================================================
alter table public.rooms add column if not exists trial_expires_at timestamptz;

-- Salle d'essai dont la durée est écoulée (et toujours en essai)
create or replace function private.room_trial_expired(p_room_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.rooms
    where id = p_room_id and is_trial and trial_expires_at is not null and trial_expires_at <= now()
  );
$$;

-- Séance en cours : aucune dans une salle d'essai terminée (questions, signaux, thèmes refusés)
create or replace function public.fill_session_id()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_session uuid;
begin
  select id into v_session
  from public.sessions
  where room_id = new.room_id and ended_at is null;

  if v_session is null or private.room_trial_expired(new.room_id) then
    raise exception 'Aucune séance en cours' using errcode = 'P0001';
  end if;

  new.session_id := v_session;   -- toujours la séance en cours, jamais une valeur envoyée par l'appli
  return new;
end;
$$;

-- Démarrer une séance : refusé dans une salle d'essai terminée ; la 1re séance d'un essai
-- lance le compte à rebours (3 h)
create or replace function public.start_session(p_room_id uuid)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut démarrer une séance.';
  end if;

  if private.room_trial_expired(p_room_id) then
    raise exception 'Votre essai est terminé : cette salle est en lecture seule. Enregistrez-vous avec Google (gratuit) pour la réactiver et la garder.'
      using errcode = 'P0001';
  end if;

  -- Déjà une séance en cours : on la renvoie
  select * into v from public.sessions where room_id = p_room_id and ended_at is null;
  if found then
    return v;
  end if;

  begin
    insert into public.sessions (room_id) values (p_room_id) returning * into v;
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
-- 3. ESSAIS PAR ADRESSE IP (empreinte salée seulement, effacée après 48 h)
-- =====================================================================
create table if not exists private.settings (
  key   text primary key,
  value text not null
);
revoke all on private.settings from public, anon, authenticated;
insert into private.settings (key, value)
values ('ip_salt', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create table if not exists private.trial_starts (
  ip_hash    text not null,
  ip_source  text not null,                  -- en-tête utilisé (contrôle), jamais l'adresse
  user_id    uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists trial_starts_idx on private.trial_starts (ip_hash, created_at desc);
revoke all on private.trial_starts from public, anon, authenticated;

-- Adresse IP de la requête (en-têtes transmis par l'API Supabase), ou null
create or replace function private.request_ip()
returns table (ip text, source text)
language plpgsql stable
set search_path = public
as $$
declare
  v_headers jsonb;
  v_ip text;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  if v_headers is null then
    return;
  end if;
  v_ip := nullif(trim(v_headers ->> 'cf-connecting-ip'), '');
  if v_ip is not null then ip := v_ip; source := 'cf-connecting-ip'; return next; return; end if;
  v_ip := nullif(trim(v_headers ->> 'x-real-ip'), '');
  if v_ip is not null then ip := v_ip; source := 'x-real-ip'; return next; return; end if;
  v_ip := nullif(trim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '');
  if v_ip is not null then ip := v_ip; source := 'x-forwarded-for'; return next; end if;
end;
$$;

-- Création de salle : essai si le créateur est anonyme ; 1 salle à la fois ;
-- au plus N comptes d'essai par adresse IP sur 24 h
create or replace function public.set_room_trial()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_anonymous boolean;
  v_ip   text;
  v_src  text;
  v_hash text;
begin
  select u.is_anonymous into v_anonymous from auth.users u where u.id = new.prof_id;
  new.is_trial := coalesce(v_anonymous, true);   -- inconnu : traité comme un essai
  new.analyses_count := 0;
  new.trial_expires_at := null;                   -- fixé au démarrage de la 1re séance

  if new.is_trial then
    -- Sérialise deux créations simultanées du même compte
    perform pg_advisory_xact_lock(hashtext('clario-trial-room-' || new.prof_id::text));
    if exists (select 1 from public.rooms where prof_id = new.prof_id) then
      raise exception 'En mode essai, vous pouvez avoir une salle à la fois. Enregistrez-vous avec Google pour en créer d''autres.'
        using errcode = 'P0001';
    end if;

    select r.ip, r.source into v_ip, v_src from private.request_ip() r;
    if v_ip is not null then
      v_hash := encode(sha256(convert_to(
        (select value from private.settings where key = 'ip_salt') || '|' || v_ip, 'UTF8')), 'hex');
      perform pg_advisory_xact_lock(hashtext('clario-trial-ip-' || v_hash));
      if not exists (select 1 from private.trial_starts
                     where ip_hash = v_hash and user_id = new.prof_id
                       and created_at > now() - interval '24 hours') then
        if (select count(distinct user_id) from private.trial_starts
            where ip_hash = v_hash and created_at > now() - interval '24 hours')
           >= private.app_limit('trial_starts_per_ip_daily', 5) then
          raise exception 'Trop d''essais sans compte depuis cette connexion aujourd''hui. Continuez avec Google (gratuit), ou réessayez demain.'
            using errcode = 'P0001';
        end if;
        insert into private.trial_starts (ip_hash, ip_source, user_id) values (v_hash, v_src, new.prof_id);
      end if;
    end if;
  end if;
  return new;
end;
$$;


-- =====================================================================
-- 4. JOURNAL DES ANALYSES IA
--    Gardé si la salle est supprimée (room_id = null) : supprimer une salle ne rend
--    aucun quota. Lisible seulement par le prof concerné.
-- =====================================================================
create table if not exists public.analysis_log (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid references public.rooms(id) on delete set null,
  session_id        uuid references public.sessions(id) on delete set null,
  prof_id           uuid not null,
  is_trial          boolean not null default false,
  status            text not null check (status in ('reserve', 'ok', 'cache', 'echec', 'refus')),
  reason            text,             -- motif d'un refus ou d'un échec
  question_count    integer,          -- questions analysables dans la séance
  sent_count        integer,          -- questions réellement envoyées à l'IA
  prompt_tokens     integer,
  completion_tokens integer,
  total_tokens      integer,
  created_at        timestamptz not null default now(),
  finished_at       timestamptz
);
create index if not exists analysis_log_created_idx on public.analysis_log (created_at desc);
create index if not exists analysis_log_prof_idx on public.analysis_log (prof_id, created_at desc);
alter table public.analysis_log enable row level security;
revoke all on public.analysis_log from anon, authenticated;
grant select on public.analysis_log to authenticated;
drop policy if exists analysis_log_select_prof on public.analysis_log;
create policy analysis_log_select_prof on public.analysis_log
  for select to authenticated
  using (prof_id = auth.uid() or (room_id is not null and public.is_room_prof(room_id)));

-- Empreinte des questions de la dernière analyse réussie (cache)
alter table public.sessions add column if not exists last_analysis_fingerprint text;

-- Questions envoyées à l'IA : validées, non masquées, les PLUS RÉCENTES (dans l'ordre d'envoi)
create or replace function public.get_questions_for_analysis(p_session_id uuid, p_limit integer default 150)
returns table (id uuid, texte text)
language sql stable security definer
set search_path = public
as $$
  select t.id, t.texte from (
    select q.id, q.texte, q.created_at
    from public.questions q
    join public.question_moderation m on m.question_id = q.id
    where q.session_id = p_session_id
      and q.hidden_at is null
      and m.status = 'visible'
    order by q.created_at desc
    limit least(greatest(p_limit, 1), 500)
  ) t
  order by t.created_at;
$$;

-- Début de la journée de quota : minuit GMT (= heure de Nouakchott)
create or replace function private.quota_day_start()
returns timestamptz
language sql stable
as $$
  select date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
$$;

-- Réserve une analyse (Edge Function, clé service role). Une seule réservation à la fois
-- pour toute l'appli (verrou) : aucun quota ne peut être dépassé par des clics simultanés.
-- Renvoie { status: cache | reserve | refus, reason, retry_after, log_id }.
create or replace function public.reserve_analysis(
  p_room_id uuid, p_session_id uuid, p_prof_id uuid, p_trial boolean,
  p_question_count integer, p_fingerprint text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_now      timestamptz := now();
  v_day      timestamptz := private.quota_day_start();
  v_last     timestamptz;
  v_print    text;
  v_cooldown integer := private.app_limit('session_cooldown_seconds', 60);
  v_oldest   timestamptz;
  v_reason   text;
  v_retry    integer;
  v_id       uuid;
begin
  perform pg_advisory_xact_lock(hashtext('clario-analysis'));

  -- Réservations abandonnées (fonction arrêtée en cours de route) : libérées
  update public.analysis_log set status = 'echec', reason = 'abandon', finished_at = v_now
  where status = 'reserve' and created_at < v_now - interval '2 minutes';

  select last_analysis_at, last_analysis_fingerprint into v_last, v_print
  from public.sessions where id = p_session_id and ended_at is null
  for update;
  if not found then
    return jsonb_build_object('status', 'refus', 'reason', 'no_session');
  end if;

  -- 1. Cache : mêmes questions que la dernière analyse réussie, thèmes encore là
  if p_fingerprint is not null and v_print = p_fingerprint
     and exists (select 1 from public.themes where session_id = p_session_id) then
    insert into public.analysis_log (room_id, session_id, prof_id, is_trial, status, question_count, finished_at)
    values (p_room_id, p_session_id, p_prof_id, p_trial, 'cache', p_question_count, v_now);
    return jsonb_build_object('status', 'cache');
  end if;

  -- 2. Délai entre deux analyses de la séance
  if v_last is not null and v_last > v_now - make_interval(secs => v_cooldown) then
    v_reason := 'cooldown';
    v_retry := greatest(1, ceil(extract(epoch from (v_last + make_interval(secs => v_cooldown) - v_now)))::integer);
  end if;

  -- 3. Appels à l'IA sur 60 s glissantes, pour toute l'appli (réussis, en cours ou échoués)
  if v_reason is null then
    select min(created_at) into v_oldest from (
      select created_at from public.analysis_log
      where status in ('reserve', 'ok', 'echec') and reason is distinct from 'abandon'
        and created_at > v_now - interval '60 seconds'
      order by created_at desc
      limit private.app_limit('global_analyses_per_minute', 2)
    ) w
    having count(*) >= private.app_limit('global_analyses_per_minute', 2);
    if v_oldest is not null then
      v_reason := 'busy';
      v_retry := greatest(1, ceil(extract(epoch from (v_oldest + interval '60 seconds' - v_now)))::integer);
    end if;
  end if;

  -- 4. Quotas
  if v_reason is null and p_trial then
    if (select count(*) from public.analysis_log
        where prof_id = p_prof_id and is_trial and status in ('ok', 'reserve'))
       >= private.app_limit('trial_max_analyses', 3) then
      v_reason := 'trial_limit';
    elsif (select count(*) from public.analysis_log
           where is_trial and status in ('ok', 'reserve') and created_at >= v_day)
          >= private.app_limit('trial_global_daily_analyses', 14) then
      v_reason := 'trial_daily';
    end if;
  elsif v_reason is null then
    if (select count(*) from public.analysis_log
        where prof_id = p_prof_id and not is_trial and status in ('ok', 'reserve') and created_at >= v_day)
       >= private.app_limit('prof_daily_analyses', 20) then
      v_reason := 'prof_daily';
    end if;
  end if;
  if v_reason is null
     and (select count(*) from public.analysis_log
          where status in ('ok', 'reserve') and created_at >= v_day)
         >= private.app_limit('global_daily_analyses', 46) then
    v_reason := 'global_daily';
  end if;

  if v_reason is not null then
    insert into public.analysis_log (room_id, session_id, prof_id, is_trial, status, reason, question_count, finished_at)
    values (p_room_id, p_session_id, p_prof_id, p_trial, 'refus', v_reason, p_question_count, v_now);
    return jsonb_build_object('status', 'refus', 'reason', v_reason, 'retry_after', v_retry);
  end if;

  -- 5. Réservé : le délai de la séance démarre maintenant
  update public.sessions set last_analysis_at = v_now where id = p_session_id;
  insert into public.analysis_log (room_id, session_id, prof_id, is_trial, status, question_count)
  values (p_room_id, p_session_id, p_prof_id, p_trial, 'reserve', p_question_count)
  returning id into v_id;
  return jsonb_build_object('status', 'reserve', 'log_id', v_id);
end;
$$;

-- Fin d'une analyse réservée (Edge Function) : ok ou echec, tokens réels.
-- p_retry_after : délai demandé par l'IA (erreur 429) ; remplace celui de la séance.
create or replace function public.finish_analysis(
  p_log_id uuid, p_status text, p_reason text, p_sent_count integer,
  p_prompt_tokens integer, p_completion_tokens integer, p_total_tokens integer,
  p_fingerprint text, p_retry_after integer)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_session uuid;
  v_room    uuid;
begin
  if p_status not in ('ok', 'echec') then
    raise exception 'Statut invalide : %', p_status;
  end if;

  update public.analysis_log
  set status = p_status, reason = p_reason, sent_count = p_sent_count,
      prompt_tokens = p_prompt_tokens, completion_tokens = p_completion_tokens,
      total_tokens = p_total_tokens, finished_at = now()
  where id = p_log_id and status = 'reserve'
  returning session_id, room_id into v_session, v_room;
  if v_session is null then
    return;
  end if;

  if p_status = 'ok' then
    update public.sessions set last_analysis_fingerprint = p_fingerprint where id = v_session;
    update public.rooms set analyses_count = analyses_count + 1 where id = v_room;
  elsif p_retry_after is not null then
    update public.sessions
    set last_analysis_at = now() - make_interval(secs => greatest(
      private.app_limit('session_cooldown_seconds', 60) - p_retry_after, 0))
    where id = v_session;
  end if;
end;
$$;

-- Chiffres pour la fonction (lus une fois par appel)
create or replace function public.get_analysis_limits()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from public.app_limits;
$$;

-- État pour l'interface du prof : délai, analyses restantes, fin de l'essai
create or replace function public.get_analysis_status(p_room_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_room    public.rooms;
  v_session public.sessions;
  v_used    integer;
  v_limit   integer;
  v_next    timestamptz;
begin
  if v_uid is null or not public.is_room_prof(p_room_id) then
    raise exception 'Accès refusé à cette salle.';
  end if;
  select * into v_room from public.rooms where id = p_room_id;
  select * into v_session from public.sessions where room_id = p_room_id and ended_at is null;

  if v_room.is_trial then
    v_limit := private.app_limit('trial_max_analyses', 3);
    select count(*) into v_used from public.analysis_log
    where prof_id = v_room.prof_id and is_trial and status in ('ok', 'reserve');
  else
    v_limit := private.app_limit('prof_daily_analyses', 20);
    select count(*) into v_used from public.analysis_log
    where prof_id = v_room.prof_id and not is_trial and status in ('ok', 'reserve')
      and created_at >= private.quota_day_start();
  end if;

  if v_session.last_analysis_at is not null then
    v_next := v_session.last_analysis_at
              + make_interval(secs => private.app_limit('session_cooldown_seconds', 60));
    if v_next <= now() then v_next := null; end if;
  end if;

  return jsonb_build_object(
    'now', now(),
    'trial', v_room.is_trial,
    'trial_expires_at', case when v_room.is_trial then v_room.trial_expires_at end,
    'trial_expired', v_room.is_trial and v_room.trial_expires_at is not null and v_room.trial_expires_at <= now(),
    'trial_minutes', private.app_limit('trial_minutes', 180),
    'remaining', greatest(v_limit - v_used, 0),
    'limit', v_limit,
    'next_at', v_next,
    'min_questions', private.app_limit('min_questions', 3)
  );
end;
$$;


-- =====================================================================
-- 5. TÂCHE PLANIFIÉE (chaque minute) : fin des essais, nettoyage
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
end;
$$;

-- Nombre de tâches Clario dans pg_cron (0 si l'extension n'est pas activée)
create or replace function private.cron_job_count()
returns integer
language plpgsql stable
as $$
declare
  v integer := 0;
begin
  if to_regclass('cron.job') is not null then
    execute 'select count(*) from cron.job where jobname = ''clario-maintenance''' into v;
  end if;
  return v;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('clario-maintenance', '* * * * *', 'select private.clario_maintenance()');
  else
    raise notice 'pg_cron non activé : tâche planifiée non créée (Database > Extensions > pg_cron, puis relancer cette migration).';
  end if;
end;
$$;


-- =====================================================================
-- 6. DROITS
-- =====================================================================
revoke execute on function private.app_limit(text, integer)       from public, anon, authenticated;
revoke execute on function private.room_trial_expired(uuid)       from public, anon, authenticated;
revoke execute on function private.request_ip()                   from public, anon, authenticated;
revoke execute on function private.quota_day_start()              from public, anon, authenticated;
revoke execute on function private.clario_maintenance()           from public, anon, authenticated;
revoke execute on function private.cron_job_count()               from public, anon, authenticated;
revoke execute on function public.get_questions_for_analysis(uuid, integer) from public, anon, authenticated;
revoke execute on function public.reserve_analysis(uuid, uuid, uuid, boolean, integer, text) from public, anon, authenticated;
revoke execute on function public.finish_analysis(uuid, text, text, integer, integer, integer, integer, text, integer) from public, anon, authenticated;
revoke execute on function public.get_analysis_limits()           from public, anon, authenticated;
revoke execute on function public.get_analysis_status(uuid)       from public, anon;
grant  execute on function public.get_questions_for_analysis(uuid, integer) to service_role;
grant  execute on function public.reserve_analysis(uuid, uuid, uuid, boolean, integer, text) to service_role;
grant  execute on function public.finish_analysis(uuid, text, text, integer, integer, integer, integer, text, integer) to service_role;
grant  execute on function public.get_analysis_limits()           to service_role;
grant  execute on function public.get_analysis_status(uuid)       to authenticated;

notify pgrst, 'reload schema';


-- =====================================================================
-- 7. VÉRIFICATION (attendu : 14, false, false, true, 1, 1)
--    La dernière ligne vaut 0 si pg_cron n'est pas activé.
-- =====================================================================
select 'chiffres dans app_limits' as verification, count(*)::text as resultat from public.app_limits
union all
select 'app_limits lisible par l''appli', has_table_privilege('authenticated', 'public.app_limits', 'SELECT')::text
union all
select 'analysis_log modifiable par l''appli', has_table_privilege('authenticated', 'public.analysis_log', 'INSERT')::text
union all
select 'analysis_log lisible (ses analyses)', has_table_privilege('authenticated', 'public.analysis_log', 'SELECT')::text
union all
select 'colonne trial_expires_at', count(*)::text from information_schema.columns
  where table_schema = 'public' and table_name = 'rooms' and column_name = 'trial_expires_at'
union all
select 'tâche pg_cron', private.cron_job_count()::text;

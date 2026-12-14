-- =====================================================================
--  Clario : « Sujet du jour » + analyse IA en 3 catégories
--  À exécuter APRÈS migration-transfert.sql, AVANT de pousser l'appli.
--  Le script peut être relancé sans risque.
--
--  1. sessions.subject : sujet du jour, facultatif (120 caractères au plus),
--     choisi au démarrage de la séance et modifiable pendant la séance par
--     le prof de la salle seulement. Lisible par les étudiants de la salle.
--  2. themes.kind : 'sujet' (thème du cours), 'organisation' (questions pratiques)
--     ou 'hors_sujet'. Les anciennes analyses restent lisibles ('sujet' par défaut).
--  3. unmark_off_topic : le prof remet une question « hors sujet » dans les questions.
-- =====================================================================


-- =====================================================================
-- 1. SUJET DU JOUR
-- =====================================================================
alter table public.sessions add column if not exists subject text;
alter table public.sessions drop constraint if exists sessions_subject_check;
alter table public.sessions add constraint sessions_subject_check
  check (subject is null or char_length(subject) between 1 and 120);

-- Sujet nettoyé : espaces (et retours à la ligne) réduits, vide = pas de sujet.
-- Mêmes espaces que \s côté appli (dont l'espace insécable), quelle que soit la locale.
create or replace function private.clean_subject(p_subject text)
returns text
language plpgsql immutable
set search_path = public
as $$
declare
  v text := nullif(btrim(regexp_replace(coalesce(p_subject, ''),
    '[[:space:][:cntrl:]\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')), '');
begin
  if v is not null and char_length(v) > 120 then
    raise exception 'Le sujet du jour est trop long (120 caractères au plus).' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Démarrer une séance avec un sujet du jour (même logique que migration-limites.sql)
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

  -- Déjà une séance en cours : on la renvoie (son sujet ne change pas ici)
  select * into v from public.sessions where room_id = p_room_id and ended_at is null;
  if found then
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

-- Ancienne forme (sans sujet) : gardée, elle appelle la nouvelle.
-- Deux fonctions sans paramètre par défaut : l'API sait toujours laquelle appeler.
create or replace function public.start_session(p_room_id uuid)
returns public.sessions
language sql security definer
set search_path = public
as $$
  select public.start_session(p_room_id, null::text);
$$;

-- Modifier le sujet pendant la séance (prof de la salle, séance en cours)
create or replace function public.set_session_subject(p_session_id uuid, p_subject text)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  select * into v from public.sessions where id = p_session_id;
  if not found or not public.is_room_prof(v.room_id) then
    raise exception 'Seul le prof de la salle peut modifier le sujet du jour.' using errcode = 'P0001';
  end if;
  if v.ended_at is not null then
    raise exception 'Cette séance est terminée : son sujet ne peut plus être modifié.' using errcode = 'P0001';
  end if;

  update public.sessions set subject = private.clean_subject(p_subject)
  where id = p_session_id
  returning * into v;
  return v;
end;
$$;


-- =====================================================================
-- 2. CATÉGORIES DE L'ANALYSE IA
-- =====================================================================
alter table public.themes add column if not exists kind text not null default 'sujet';
alter table public.themes drop constraint if exists themes_kind_check;
alter table public.themes add constraint themes_kind_check
  check (kind in ('sujet', 'organisation', 'hors_sujet'));


-- =====================================================================
-- 3. « REMETTRE DANS LES QUESTIONS » (question classée hors sujet par erreur)
--    Jusqu'à la prochaine analyse : la question n'a plus d'étiquette.
-- =====================================================================
create or replace function public.unmark_off_topic(p_question_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_room    uuid;
  v_session uuid;
begin
  select room_id, session_id into v_room, v_session from public.questions where id = p_question_id;
  if v_room is null or not public.is_room_prof(v_room) then
    raise exception 'Seul le prof de la salle peut reclasser une question.' using errcode = 'P0001';
  end if;

  -- Bloc « Hors sujet » (et ancien thème intitulé « Hors sujet », comme le lit l'appli) de la séance
  update public.themes
  set question_ids = array_remove(question_ids, p_question_id)
  where session_id = v_session
    and p_question_id = any(question_ids)
    and (kind = 'hors_sujet' or (kind = 'sujet' and btrim(titre) ~* '^hors[[:space:]-]*sujet$'));

  delete from public.themes
  where session_id = v_session
    and cardinality(question_ids) = 0
    and (kind = 'hors_sujet' or (kind = 'sujet' and btrim(titre) ~* '^hors[[:space:]-]*sujet$'));
end;
$$;


-- =====================================================================
-- 4. DROITS
-- =====================================================================
revoke execute on function private.clean_subject(text)               from public, anon, authenticated;
revoke execute on function public.start_session(uuid, text)          from public, anon;
revoke execute on function public.start_session(uuid)                from public, anon;
revoke execute on function public.set_session_subject(uuid, text)    from public, anon;
revoke execute on function public.unmark_off_topic(uuid)             from public, anon;
grant  execute on function public.start_session(uuid, text)          to authenticated;
grant  execute on function public.start_session(uuid)                to authenticated;
grant  execute on function public.set_session_subject(uuid, text)    to authenticated;
grant  execute on function public.unmark_off_topic(uuid)             to authenticated;


-- =====================================================================
-- 5. VÉRIFICATION (résultat attendu : true, true, true, true, 0)
-- =====================================================================
select 'colonne sessions.subject' as verification,
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'sessions' and column_name = 'subject')::text as resultat
union all
select 'colonne themes.kind',
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'themes' and column_name = 'kind')::text
union all
select 'start_session avec sujet',
       (to_regprocedure('public.start_session(uuid, text)') is not null)::text
union all
select 'remettre dans les questions',
       (to_regprocedure('public.unmark_off_topic(uuid)') is not null)::text
union all
select 'thèmes sans catégorie valide',
       (select count(*) from public.themes where kind not in ('sujet', 'organisation', 'hors_sujet'))::text;

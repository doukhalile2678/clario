-- =====================================================================
--  CLARIO AI — Migration « une salle = une matière, avec des séances »
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS clario.sql. Peut être relancé sans casse.
-- =====================================================================


-- =====================================================================
-- 1. TABLE sessions (une séance = un cours)
-- =====================================================================
create table if not exists public.sessions (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at   timestamptz,                       -- null = séance en cours
  check (ended_at is null or ended_at >= started_at)
);

-- Une seule séance en cours par salle
create unique index if not exists sessions_one_open_per_room
  on public.sessions (room_id) where ended_at is null;
create index if not exists sessions_room_started_idx
  on public.sessions (room_id, started_at desc);


-- =====================================================================
-- 2. NOUVELLES COLONNES
-- =====================================================================
alter table public.signals   add column if not exists session_id uuid references public.sessions(id) on delete cascade;
alter table public.questions add column if not exists session_id uuid references public.sessions(id) on delete cascade;
alter table public.themes    add column if not exists session_id uuid references public.sessions(id) on delete cascade;
alter table public.questions add column if not exists answered_at timestamptz;   -- null = pas encore traitée

create index if not exists signals_session_idx   on public.signals (session_id, created_at desc);
create index if not exists questions_session_idx on public.questions (session_id, created_at);
create index if not exists themes_session_idx    on public.themes (session_id);


-- =====================================================================
-- 3. DONNÉES EXISTANTES : une séance terminée par salle
--    Elle regroupe les anciens signaux, questions et thèmes de la salle.
-- =====================================================================
with legacy as (
  select r.id as room_id,
         least(r.created_at, coalesce(min(x.created_at), r.created_at))    as started_at,
         greatest(r.created_at, coalesce(max(x.created_at), r.created_at)) as ended_at
  from public.rooms r
  left join (
    select room_id, created_at from public.signals   where session_id is null
    union all
    select room_id, created_at from public.questions where session_id is null
    union all
    select room_id, created_at from public.themes    where session_id is null
  ) x on x.room_id = r.id
  where not exists (select 1 from public.sessions s where s.room_id = r.id)
  group by r.id, r.created_at
)
insert into public.sessions (room_id, started_at, ended_at)
select room_id, started_at, ended_at from legacy;

-- Rattacher les anciennes lignes à la première séance de leur salle
update public.signals t set session_id = (
  select s.id from public.sessions s where s.room_id = t.room_id order by s.started_at limit 1
) where t.session_id is null;
update public.questions t set session_id = (
  select s.id from public.sessions s where s.room_id = t.room_id order by s.started_at limit 1
) where t.session_id is null;
update public.themes t set session_id = (
  select s.id from public.sessions s where s.room_id = t.room_id order by s.started_at limit 1
) where t.session_id is null;

alter table public.signals   alter column session_id set not null;
alter table public.questions alter column session_id set not null;
alter table public.themes    alter column session_id set not null;


-- =====================================================================
-- 4. TRIGGER : session_id rempli par la base avec la séance en cours
--    (aucune séance en cours = insertion refusée)
-- =====================================================================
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

  if v_session is null then
    raise exception 'Aucune séance en cours' using errcode = 'P0001';
  end if;

  new.session_id := v_session;   -- toujours la séance en cours, jamais une valeur envoyée par l'appli
  return new;
end;
$$;

drop trigger if exists signals_fill_session   on public.signals;
drop trigger if exists questions_fill_session on public.questions;
drop trigger if exists themes_fill_session    on public.themes;

create trigger signals_fill_session   before insert on public.signals
  for each row execute function public.fill_session_id();
create trigger questions_fill_session before insert on public.questions
  for each row execute function public.fill_session_id();
create trigger themes_fill_session    before insert on public.themes
  for each row execute function public.fill_session_id();


-- =====================================================================
-- 5. FONCTIONS : démarrer / terminer une séance (prof de la salle uniquement)
-- =====================================================================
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
  return v;
end;
$$;

create or replace function public.end_session(p_room_id uuid)
returns public.sessions
language plpgsql security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut terminer une séance.';
  end if;

  update public.sessions set ended_at = now()
  where room_id = p_room_id and ended_at is null
  returning * into v;

  return v;   -- null si aucune séance n'était en cours
end;
$$;


-- =====================================================================
-- 6. QUESTIONS TRAITÉES (prof de la salle uniquement)
-- =====================================================================
create or replace function public.set_answered(p_question_id uuid, p_answered boolean)
returns timestamptz
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_answered timestamptz;
begin
  select room_id into v_room_id from public.questions where id = p_question_id;
  if v_room_id is null then
    raise exception 'Question introuvable.';
  end if;
  if not public.is_room_prof(v_room_id) then
    raise exception 'Seul le prof de la salle peut marquer une question comme traitée.';
  end if;

  update public.questions
  set answered_at = case when p_answered then coalesce(answered_at, now()) else null end
  where id = p_question_id
  returning answered_at into v_answered;

  return v_answered;
end;
$$;


-- =====================================================================
-- 7. RÉACTIONS : refusées si la séance de la question est terminée
-- =====================================================================
create or replace function public.set_reaction(p_question_id uuid, p_emoji text)
returns text   -- 'added' | 'replaced' | 'removed'
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_ended   timestamptz;
  v_current text;
begin
  if p_emoji not in ('👍', '🤯', '🔥', '💡') then
    raise exception 'Emoji non autorisé : %', p_emoji;
  end if;

  select q.room_id, s.ended_at into v_room_id, v_ended
  from public.questions q
  join public.sessions s on s.id = q.session_id
  where q.id = p_question_id;

  if v_room_id is null then
    raise exception 'Question introuvable.';
  end if;
  if v_ended is not null then
    raise exception 'Cette séance est terminée : les réactions sont fermées.';
  end if;
  if not public.is_room_member(v_room_id) then
    raise exception 'Vous n''êtes pas membre de cette salle.';
  end if;

  select emoji into v_current from public.reactions
  where question_id = p_question_id and user_id = auth.uid();

  if v_current is null then
    insert into public.reactions (question_id, user_id, emoji)
    values (p_question_id, auth.uid(), p_emoji);
    return 'added';
  elsif v_current = p_emoji then
    delete from public.reactions
    where question_id = p_question_id and user_id = auth.uid();
    return 'removed';
  else
    update public.reactions set emoji = p_emoji, created_at = now()
    where question_id = p_question_id and user_id = auth.uid();
    return 'replaced';
  end if;
end;
$$;


-- =====================================================================
-- 8. VUE active_signals : uniquement la séance en cours
-- =====================================================================
create or replace view public.active_signals
with (security_invoker = true) as
  select distinct on (s.room_id, s.user_id)
         s.id, s.room_id, s.user_id, s.created_at
  from public.signals s
  join public.sessions se on se.id = s.session_id and se.ended_at is null
  where s.created_at > now() - interval '2 minutes'
  order by s.room_id, s.user_id, s.created_at desc;

grant select on public.active_signals to authenticated;


-- =====================================================================
-- 9. DROITS ET RLS
-- =====================================================================
-- sessions : lecture seule pour l'appli (écriture via start_session / end_session)
revoke all on public.sessions from anon, authenticated;
grant select on public.sessions to authenticated;

alter table public.sessions enable row level security;
drop policy if exists sessions_select on public.sessions;
create policy sessions_select on public.sessions
  for select to authenticated
  using (public.is_room_member(room_id) or public.is_room_prof(room_id));

-- questions : les nouvelles colonnes sont lisibles, user_id reste illisible.
-- La politique questions_select (membres ET prof, toute la salle) couvre déjà toutes les séances.
grant select (session_id, answered_at) on public.questions to authenticated;

-- Fonctions
revoke execute on function public.start_session(uuid)          from public, anon;
revoke execute on function public.end_session(uuid)            from public, anon;
revoke execute on function public.set_answered(uuid, boolean)  from public, anon;
revoke execute on function public.set_reaction(uuid, text)     from public, anon;
revoke execute on function public.fill_session_id()            from public, anon, authenticated;
grant  execute on function public.start_session(uuid)          to authenticated;
grant  execute on function public.end_session(uuid)            to authenticated;
grant  execute on function public.set_answered(uuid, boolean)  to authenticated;
grant  execute on function public.set_reaction(uuid, text)     to authenticated;


-- =====================================================================
-- 10. REALTIME sur sessions
-- =====================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sessions'
  ) then
    alter publication supabase_realtime add table public.sessions;
  end if;
end;
$$;

notify pgrst, 'reload schema';


-- =====================================================================
-- 11. VÉRIFICATION
--    user_id_lisible doit être false ; les autres lignes renvoient des nombres.
-- =====================================================================
select 'questions.user_id lisible' as verification,
       has_column_privilege('authenticated', 'public.questions', 'user_id', 'SELECT')::text as resultat
union all
select 'reactions.user_id lisible',
       has_column_privilege('authenticated', 'public.reactions', 'user_id', 'SELECT')::text
union all
select 'salles sans séance', count(*)::text
from public.rooms r where not exists (select 1 from public.sessions s where s.room_id = r.id)
union all
select 'questions sans séance', count(*)::text from public.questions where session_id is null;

-- =====================================================================
--  CLARIO AI — Migration « fiabilité et modération »
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS clario.sql puis migration-seances.sql. Peut être relancé sans casse.
-- =====================================================================


-- =====================================================================
-- 1. MODÉRATION : questions masquées
-- =====================================================================
alter table public.questions add column if not exists hidden_at timestamptz;   -- null = visible
grant select (hidden_at) on public.questions to authenticated;

-- Les étudiants ne voient plus les questions masquées ; le prof voit tout
drop policy if exists questions_select on public.questions;
create policy questions_select on public.questions
  for select to authenticated
  using (
    public.is_room_prof(room_id)
    or (public.is_room_member(room_id) and hidden_at is null)
  );

-- Masquer / réafficher (prof de la salle uniquement)
create or replace function public.set_hidden(p_question_id uuid, p_hidden boolean)
returns timestamptz
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_hidden  timestamptz;
begin
  select room_id into v_room_id from public.questions where id = p_question_id;
  if v_room_id is null then
    raise exception 'Question introuvable.';
  end if;
  if not public.is_room_prof(v_room_id) then
    raise exception 'Seul le prof de la salle peut masquer une question.';
  end if;

  update public.questions
  set hidden_at = case when p_hidden then coalesce(hidden_at, now()) else null end
  where id = p_question_id
  returning hidden_at into v_hidden;

  return v_hidden;
end;
$$;

-- Compteurs de réactions : les questions masquées ne comptent que pour le prof
create or replace function public.get_room_reactions(p_room_id uuid)
returns table (question_id uuid, emoji text, total bigint, is_mine boolean)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_prof boolean := public.is_room_prof(p_room_id);
begin
  if not (v_prof or public.is_room_member(p_room_id)) then
    raise exception 'Accès refusé à cette salle.';
  end if;

  return query
    select r.question_id, r.emoji, count(*)::bigint,
           bool_or(r.user_id = auth.uid())
    from public.reactions r
    join public.questions q on q.id = r.question_id
    where q.room_id = p_room_id
      and (v_prof or q.hidden_at is null)
    group by r.question_id, r.emoji;
end;
$$;

-- Réactions : refusées sur une question masquée ou une séance terminée
create or replace function public.set_reaction(p_question_id uuid, p_emoji text)
returns text   -- 'added' | 'replaced' | 'removed'
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_ended   timestamptz;
  v_hidden  timestamptz;
  v_current text;
begin
  if p_emoji not in ('👍', '🤯', '🔥', '💡') then
    raise exception 'Emoji non autorisé : %', p_emoji;
  end if;

  select q.room_id, s.ended_at, q.hidden_at into v_room_id, v_ended, v_hidden
  from public.questions q
  join public.sessions s on s.id = q.session_id
  where q.id = p_question_id;

  if v_room_id is null then
    raise exception 'Question introuvable.';
  end if;
  if v_hidden is not null then
    raise exception 'Cette question a été masquée par le prof.';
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
-- 2. ANTI-SPAM : questions (1 toutes les 15 s, 20 par séance)
--    Le trigger s'appelle questions_rate_limit : il passe APRÈS questions_fill_session
--    (ordre alphabétique), donc session_id est déjà rempli.
-- =====================================================================
create index if not exists questions_user_created_idx on public.questions (user_id, created_at desc);

create or replace function public.limit_question_rate()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_recent int;
  v_total  int;
begin
  if new.user_id is null then
    return new;   -- insertion côté serveur (clé service role) : pas de limite
  end if;

  -- Sérialise les envois d'un même étudiant (deux envois simultanés ne passent pas)
  perform pg_advisory_xact_lock(hashtext('clario-question-' || new.user_id::text));

  select count(*) into v_recent from public.questions
  where user_id = new.user_id and created_at > now() - interval '15 seconds';
  if v_recent > 0 then
    raise exception 'Attends quelques secondes avant de reposer une question.' using errcode = 'P0001';
  end if;

  select count(*) into v_total from public.questions
  where user_id = new.user_id and session_id = new.session_id;
  if v_total >= 20 then
    raise exception 'Tu as atteint la limite de 20 questions pour cette séance.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists questions_rate_limit on public.questions;
create trigger questions_rate_limit before insert on public.questions
  for each row execute function public.limit_question_rate();


-- =====================================================================
-- 3. ANTI-SPAM : au plus 10 salles créées par prof sur 24 heures
--    Un journal compte les créations : supprimer une salle ne « rend » pas de crédit.
-- =====================================================================
create table if not exists public.room_creation_log (
  prof_id    uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists room_creation_log_idx on public.room_creation_log (prof_id, created_at desc);
alter table public.room_creation_log enable row level security;   -- aucune politique : illisible par l'appli
revoke all on public.room_creation_log from anon, authenticated;

create or replace function public.limit_room_creation()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if new.prof_id is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('clario-room-' || new.prof_id::text));

  select count(*) into v_count from public.room_creation_log
  where prof_id = new.prof_id and created_at > now() - interval '24 hours';
  if v_count >= 10 then
    raise exception 'Tu as atteint la limite de 10 salles créées en 24 heures. Réessaie demain.' using errcode = 'P0001';
  end if;

  insert into public.room_creation_log (prof_id) values (new.prof_id);
  return new;
end;
$$;

drop trigger if exists rooms_creation_limit on public.rooms;
create trigger rooms_creation_limit before insert on public.rooms
  for each row execute function public.limit_room_creation();


-- =====================================================================
-- 4. ANALYSE IA : au plus une analyse toutes les 20 s par séance
--    (appelée uniquement par l'Edge Function, avec la clé service role)
-- =====================================================================
alter table public.sessions add column if not exists last_analysis_at timestamptz;

create or replace function public.claim_analysis(p_session_id uuid)
returns boolean
language sql security definer
set search_path = public
as $$
  with claimed as (
    update public.sessions
    set last_analysis_at = now()
    where id = p_session_id
      and ended_at is null
      and (last_analysis_at is null or last_analysis_at < now() - interval '20 seconds')
    returning 1
  )
  select exists (select 1 from claimed);
$$;


-- =====================================================================
-- 5. DROITS SUR LES FONCTIONS
-- =====================================================================
revoke execute on function public.set_hidden(uuid, boolean)     from public, anon;
revoke execute on function public.get_room_reactions(uuid)      from public, anon;
revoke execute on function public.set_reaction(uuid, text)      from public, anon;
revoke execute on function public.claim_analysis(uuid)          from public, anon, authenticated;
revoke execute on function public.limit_question_rate()         from public, anon, authenticated;
revoke execute on function public.limit_room_creation()         from public, anon, authenticated;
grant  execute on function public.set_hidden(uuid, boolean)     to authenticated;
grant  execute on function public.get_room_reactions(uuid)      to authenticated;
grant  execute on function public.set_reaction(uuid, text)      to authenticated;
grant  execute on function public.claim_analysis(uuid)          to service_role;

notify pgrst, 'reload schema';


-- =====================================================================
-- 6. VÉRIFICATION : user_id illisible (false) et triggers en place
-- =====================================================================
select 'questions.user_id lisible' as verification,
       has_column_privilege('authenticated', 'public.questions', 'user_id', 'SELECT')::text as resultat
union all
select 'reactions.user_id lisible',
       has_column_privilege('authenticated', 'public.reactions', 'user_id', 'SELECT')::text
union all
select 'triggers anti-spam', count(*)::text
from pg_trigger where tgname in ('questions_rate_limit', 'rooms_creation_limit');

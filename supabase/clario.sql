-- =====================================================================
--  CLARIO AI — schéma complet Supabase
--  À coller tel quel dans : Supabase > SQL Editor > New query > Run
--  Le script peut être relancé sans casse (if not exists / or replace).
-- =====================================================================

create extension if not exists pgcrypto;  -- pour gen_random_uuid()


-- =====================================================================
-- 1. GÉNÉRATEUR DE CODE DE SALLE (6 caractères, sans 0/O, 1/I/L)
-- =====================================================================
create or replace function public.generate_room_code()
returns text
language plpgsql
volatile
security definer   -- voit TOUTES les salles pour vérifier l'unicité du code
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    -- on recommence si, par malchance, le code existe déjà
    exit when not exists (select 1 from public.rooms where code = v_code);
  end loop;
  return v_code;
end;
$$;


-- =====================================================================
-- 2. TABLES
-- =====================================================================

-- Salles ---------------------------------------------------------------
create table if not exists public.rooms (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique default public.generate_room_code()
             check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$'),
  titre      text not null check (char_length(titre) between 1 and 200),
  prof_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Membres d'une salle (étudiants) ---------------------------------------
create table if not exists public.room_members (
  room_id    uuid not null references public.rooms(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- Signaux « je suis perdu » ---------------------------------------------
create table if not exists public.signals (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists signals_room_created_idx on public.signals (room_id, created_at desc);

-- Questions anonymes ------------------------------------------------------
create table if not exists public.questions (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  texte      text not null check (char_length(texte) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists questions_room_idx on public.questions (room_id, created_at);

-- Réactions emoji ----------------------------------------------------------
create table if not exists public.reactions (
  id          uuid primary key default gen_random_uuid(),   -- indispensable pour Realtime
  question_id uuid not null references public.questions(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji       text not null check (emoji in ('👍', '🤯', '🔥', '💡')),
  created_at  timestamptz not null default now(),
  unique (question_id, user_id)
);

-- Thèmes produits par l'IA -------------------------------------------------
create table if not exists public.themes (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms(id) on delete cascade,
  titre        text not null,
  resume       text,
  question_ids uuid[] not null default '{}',
  created_at   timestamptz not null default now()
);
create index if not exists themes_room_idx on public.themes (room_id);


-- =====================================================================
-- 3. FONCTIONS D'AIDE POUR LES RÈGLES DE SÉCURITÉ
--    (security definer = elles lisent les tables sans repasser par RLS,
--     ce qui évite les boucles infinies entre politiques)
-- =====================================================================
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_room_prof(p_room_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.rooms
    where id = p_room_id and prof_id = auth.uid()
  );
$$;


-- =====================================================================
-- 4. DROITS PAR COLONNE
--    Par défaut Supabase donne tous les droits à anon/authenticated.
--    On reprend tout et on ne rend que le nécessaire.
-- =====================================================================
revoke all on public.rooms, public.room_members, public.signals,
              public.questions, public.reactions, public.themes
  from anon, authenticated;

-- rooms : on lit tout, on n'écrit QUE le titre (code et prof_id = la base)
grant select                 on public.rooms to authenticated;
grant insert (titre)         on public.rooms to authenticated;
grant update (titre)         on public.rooms to authenticated;
grant delete                 on public.rooms to authenticated;

-- room_members : lecture seule (l'ajout passe par join_room)
grant select                 on public.room_members to authenticated;

-- signals : envoyer (room_id seulement), le prof lit
grant select                 on public.signals to authenticated;
grant insert (room_id)       on public.signals to authenticated;

-- questions : user_id JAMAIS lisible
grant select (id, room_id, texte, created_at) on public.questions to authenticated;
grant insert (room_id, texte)                 on public.questions to authenticated;

-- reactions : user_id JAMAIS lisible ; écriture via set_reaction()
grant select (id, question_id, emoji, created_at) on public.reactions to authenticated;

-- themes : lecture (le prof), écriture par le prof (ou par une Edge Function)
grant select, insert, delete on public.themes to authenticated;


-- =====================================================================
-- 5. ROW LEVEL SECURITY (qui voit / fait quoi, ligne par ligne)
-- =====================================================================
alter table public.rooms        enable row level security;
alter table public.room_members enable row level security;
alter table public.signals      enable row level security;
alter table public.questions    enable row level security;
alter table public.reactions    enable row level security;
alter table public.themes       enable row level security;

-- ---- rooms ----
drop policy if exists rooms_insert_prof   on public.rooms;
drop policy if exists rooms_select        on public.rooms;
drop policy if exists rooms_update_prof   on public.rooms;
drop policy if exists rooms_delete_prof   on public.rooms;

create policy rooms_insert_prof on public.rooms
  for insert to authenticated
  with check (
    prof_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy rooms_select on public.rooms
  for select to authenticated
  using (prof_id = auth.uid() or public.is_room_member(id));

create policy rooms_update_prof on public.rooms
  for update to authenticated
  using (prof_id = auth.uid()) with check (prof_id = auth.uid());

create policy rooms_delete_prof on public.rooms
  for delete to authenticated
  using (prof_id = auth.uid());

-- ---- room_members ----
drop policy if exists members_select on public.room_members;
create policy members_select on public.room_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_room_prof(room_id));

-- ---- signals ----
drop policy if exists signals_insert_member on public.signals;
drop policy if exists signals_select_prof   on public.signals;

create policy signals_insert_member on public.signals
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_room_member(room_id));

create policy signals_select_prof on public.signals
  for select to authenticated
  using (public.is_room_prof(room_id));

-- ---- questions ----
drop policy if exists questions_insert_member on public.questions;
drop policy if exists questions_select        on public.questions;

create policy questions_insert_member on public.questions
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_room_member(room_id));

create policy questions_select on public.questions
  for select to authenticated
  using (public.is_room_member(room_id) or public.is_room_prof(room_id));

-- ---- reactions ----
drop policy if exists reactions_select on public.reactions;
create policy reactions_select on public.reactions
  for select to authenticated
  using (exists (
    select 1 from public.questions q
    where q.id = question_id
      and (public.is_room_member(q.room_id) or public.is_room_prof(q.room_id))
  ));

-- ---- themes ----
drop policy if exists themes_select_prof on public.themes;
drop policy if exists themes_insert_prof on public.themes;
drop policy if exists themes_delete_prof on public.themes;

create policy themes_select_prof on public.themes
  for select to authenticated using (public.is_room_prof(room_id));
create policy themes_insert_prof on public.themes
  for insert to authenticated with check (public.is_room_prof(room_id));
create policy themes_delete_prof on public.themes
  for delete to authenticated using (public.is_room_prof(room_id));


-- =====================================================================
-- 6. VUE active_signals : un signal par étudiant, < 2 minutes
-- =====================================================================
create or replace view public.active_signals
with (security_invoker = true) as
  select distinct on (room_id, user_id)
         id, room_id, user_id, created_at
  from public.signals
  where created_at > now() - interval '2 minutes'
  order by room_id, user_id, created_at desc;

grant select on public.active_signals to authenticated;


-- =====================================================================
-- 7. FONCTIONS APPELÉES PAR L'APPLI (supabase.rpc(...))
-- =====================================================================

-- Rejoindre une salle avec son code ---------------------------------------
create or replace function public.join_room(p_code text)
returns table (id uuid, titre text)
language plpgsql security definer
set search_path = public
as $$
declare
  v_room public.rooms%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Vous devez être connecté pour rejoindre une salle.';
  end if;

  select * into v_room from public.rooms r
  where r.code = upper(trim(p_code));

  if not found then
    raise exception 'Code de salle inconnu : %', p_code using errcode = 'P0002';
  end if;

  insert into public.room_members (room_id, user_id)
  values (v_room.id, auth.uid())
  on conflict do nothing;

  return query select v_room.id, v_room.titre;
end;
$$;

-- Compteurs de réactions d'une salle ---------------------------------------
create or replace function public.get_room_reactions(p_room_id uuid)
returns table (question_id uuid, emoji text, total bigint, is_mine boolean)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not (public.is_room_member(p_room_id) or public.is_room_prof(p_room_id)) then
    raise exception 'Accès refusé à cette salle.';
  end if;

  return query
    select r.question_id, r.emoji, count(*)::bigint,
           bool_or(r.user_id = auth.uid())
    from public.reactions r
    join public.questions q on q.id = r.question_id
    where q.room_id = p_room_id
    group by r.question_id, r.emoji;
end;
$$;

-- Ajouter / remplacer / retirer ma réaction --------------------------------
create or replace function public.set_reaction(p_question_id uuid, p_emoji text)
returns text   -- 'added' | 'replaced' | 'removed'
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_current text;
begin
  if p_emoji not in ('👍', '🤯', '🔥', '💡') then
    raise exception 'Emoji non autorisé : %', p_emoji;
  end if;

  select room_id into v_room_id from public.questions where id = p_question_id;
  if v_room_id is null then
    raise exception 'Question introuvable.';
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

-- Qui peut appeler quoi
revoke execute on function public.join_room(text)                from public, anon;
revoke execute on function public.get_room_reactions(uuid)       from public, anon;
revoke execute on function public.set_reaction(uuid, text)       from public, anon;
revoke execute on function public.generate_room_code()           from public, anon;
grant  execute on function public.join_room(text)                to authenticated;
grant  execute on function public.get_room_reactions(uuid)       to authenticated;
grant  execute on function public.set_reaction(uuid, text)       to authenticated;
grant  execute on function public.generate_room_code()           to authenticated;
grant  execute on function public.is_room_member(uuid)           to authenticated;
grant  execute on function public.is_room_prof(uuid)             to authenticated;


-- =====================================================================
-- 8. REALTIME
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array['room_members', 'signals', 'questions', 'reactions', 'themes'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- Prévenir l'API (PostgREST) que le schéma a changé
notify pgrst, 'reload schema';


-- =====================================================================
-- 9. VÉRIFICATION : user_id doit être illisible (false partout)
-- =====================================================================
select r.role,
       t.tbl                                                    as table_name,
       has_column_privilege(r.role, 'public.' || t.tbl, 'user_id', 'SELECT') as user_id_lisible
from (values ('anon'), ('authenticated')) as r(role)
cross join (values ('questions'), ('reactions')) as t(tbl)
order by 2, 1;

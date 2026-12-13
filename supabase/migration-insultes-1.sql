-- =====================================================================
--  CLARIO AI — Migration « insultes » (1/2) : filtre, statuts, blocage silencieux
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-audit.sql. Peut être relancé sans casse.
--
--  Après cette migration, plus aucune question non validée n'est lisible, même
--  par les téléphones restés ouverts : leurs envois directs sont modérés par le
--  même trigger. La migration 2/2 supprime ensuite l'envoi direct (à coller APRÈS
--  le déploiement du front sur Vercel).
--
--  Statut d'une question (table question_moderation, 1 ligne par question) :
--    visible  → tout le monde
--    rejected → personne (l'auteur a reçu « reformule-la »)
--    shadow   → l'auteur seulement (appareil bloqué pour la séance)
--    flagged  → l'auteur seulement (signalée par l'IA ; le prof voit un compteur)
--    pending  → l'auteur seulement (vérification impossible : dans le doute, cachée)
--  Une question SANS ligne de statut est traitée comme « pending ».
-- =====================================================================

create extension if not exists unaccent with schema extensions;

-- Fonctions internes : hors de l'API (le schéma private n'est pas exposé par Supabase)
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;


-- =====================================================================
-- 1. NORMALISATION DU TEXTE (appliquée aux questions ET aux mots de la liste)
-- =====================================================================
create or replace function public.normalize_text(p_text text)
returns text
language plpgsql stable
set search_path = public, extensions
as $$
declare
  t    text;
  toks text[];
  tok  text;
  res  text[] := '{}';
  run  text := '';   -- lettres isolées qui se suivent (« c o n »)
begin
  if p_text is null then
    return '';
  end if;

  t := lower(p_text);
  t := extensions.unaccent(t);                      -- é → e, œ → oe…
  -- Arabe : harakat, signes coraniques et tatweel retirés ; أ إ آ ٱ → ا, ة → ه, ى → ي
  t := regexp_replace(t, '[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]', '', 'g');
  t := translate(t, 'أإآٱةى', 'ااااهي');
  -- Chiffres et symboles utilisés comme lettres
  t := translate(t, '01345@$', 'oieasas');
  -- Lettres répétées : 3 et plus → 2 (« connnnard » → « connard »)
  t := regexp_replace(t, '(.)\1{2,}', '\1\1', 'g');

  -- Découpage en mots : espaces, ponctuation, guillemets, tirets, ponctuation arabe
  toks := regexp_split_to_array(t,
    '[[:space:][:punct:]\u00A0\u00AB\u00BB\u2010-\u2015\u2018-\u201F\u2026\u060C\u061B\u061F\u066A-\u066D\u06D4]+');

  -- 3 lettres isolées ou plus à la suite sont recollées (« c.o.n » → « con »)
  toks := toks || null::text;   -- marque de fin
  foreach tok in array toks loop
    continue when tok = '';
    if tok is not null and char_length(tok) = 1 then
      run := run || tok;
      continue;
    end if;
    if char_length(run) >= 3 then
      res := res || run;
    elsif run <> '' then
      res := res || regexp_split_to_array(run, '');
    end if;
    run := '';
    if tok is not null then
      res := res || tok;
    end if;
  end loop;

  return array_to_string(res, ' ');
end;
$$;


-- =====================================================================
-- 2. LISTES DE MOTS (modifiables dans Table Editor ; illisibles par l'appli)
-- =====================================================================
create table if not exists public.banned_words (
  id            bigint generated always as identity primary key,
  mot           text not null check (char_length(btrim(mot)) between 1 and 100),
  langue        text not null default 'fr' check (langue in ('fr', 'ar', 'hassaniya', 'latin')),
  -- mot     : mot entier (ou expression entière) ; « concept » ne bloque pas « con »
  -- partout : trouvé aussi collé à d'autres mots ou coupé en deux (« groconnard », « con nard »)
  mode          text not null default 'mot' check (mode in ('mot', 'partout')),
  mot_normalise text,   -- rempli par la base
  created_at    timestamptz not null default now(),
  unique (mot, langue)
);

-- Exceptions : un mot (UN seul mot) de cette liste n'est jamais considéré comme une insulte
create table if not exists public.allowed_words (
  id            bigint generated always as identity primary key,
  mot           text not null unique check (char_length(btrim(mot)) between 1 and 100),
  mot_normalise text,
  created_at    timestamptz not null default now()
);

create or replace function public.fill_mot_normalise()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.mot := btrim(new.mot);
  new.mot_normalise := public.normalize_text(new.mot);
  return new;
end;
$$;

drop trigger if exists banned_words_normalise on public.banned_words;
create trigger banned_words_normalise before insert or update of mot on public.banned_words
  for each row execute function public.fill_mot_normalise();
drop trigger if exists allowed_words_normalise on public.allowed_words;
create trigger allowed_words_normalise before insert or update of mot on public.allowed_words
  for each row execute function public.fill_mot_normalise();

alter table public.banned_words  enable row level security;   -- aucune politique : illisible par l'appli
alter table public.allowed_words enable row level security;
revoke all on public.banned_words, public.allowed_words from anon, authenticated;

-- Première liste française (à compléter : arabe, hassaniya, lettres latines)
insert into public.banned_words (mot, langue, mode) values
  ('con', 'fr', 'mot'), ('conne', 'fr', 'mot'), ('connard', 'fr', 'partout'), ('connasse', 'fr', 'partout'),
  ('pute', 'fr', 'mot'), ('putain', 'fr', 'mot'), ('salope', 'fr', 'partout'), ('salaud', 'fr', 'mot'),
  ('enculé', 'fr', 'partout'), ('enfoiré', 'fr', 'partout'), ('batard', 'fr', 'mot'), ('bâtard', 'fr', 'mot'),
  ('merde', 'fr', 'mot'), ('merdeux', 'fr', 'mot'), ('abruti', 'fr', 'mot'), ('crétin', 'fr', 'mot'),
  ('imbécile', 'fr', 'mot'), ('ta gueule', 'fr', 'mot'), ('ferme ta gueule', 'fr', 'mot'),
  ('nique', 'fr', 'mot'), ('niquer', 'fr', 'mot'), ('ntm', 'fr', 'mot'), ('nique ta mère', 'fr', 'mot'),
  ('fdp', 'fr', 'mot'), ('fils de pute', 'fr', 'mot'), ('tg', 'fr', 'mot'), ('pd', 'fr', 'mot'),
  ('pédé', 'fr', 'mot'), ('gouine', 'fr', 'mot'), ('bouffon', 'fr', 'mot'), ('clochard', 'fr', 'mot'),
  ('tocard', 'fr', 'mot'), ('raclure', 'fr', 'mot'), ('pétasse', 'fr', 'partout'), ('pouffiasse', 'fr', 'partout'),
  ('chienne', 'fr', 'mot'), ('sale noir', 'fr', 'mot'), ('sale arabe', 'fr', 'mot')
on conflict (mot, langue) do nothing;

-- « salope » est cherché partout : « salopette » ne doit pas être bloqué
insert into public.allowed_words (mot) values ('salopette'), ('salopettes')
on conflict (mot) do nothing;

-- Recalcule les formes normalisées (utile si la normalisation change un jour)
update public.banned_words  set mot = mot;
update public.allowed_words set mot = mot;


-- =====================================================================
-- 3. RECHERCHE D'UN MOT INTERDIT : renvoie le mot (normalisé) trouvé, ou null
-- =====================================================================
create or replace function public.find_banned_word(p_text text)
returns text
language plpgsql stable
set search_path = public, extensions
as $$
declare
  n        text;
  tok      text;
  kept     text[] := '{}';
  padded   text;
  padded1  text;
  squashed text;
  v_found  text;
begin
  n := public.normalize_text(p_text);
  if n = '' then
    return null;
  end if;

  -- Mots autorisés : remplacés par un trou (leurs voisins ne sont pas recollés)
  foreach tok in array string_to_array(n, ' ') loop
    if exists (select 1 from public.allowed_words a where a.mot_normalise = tok) then
      kept := kept || '|'::text;
    else
      kept := kept || tok;
    end if;
  end loop;

  padded   := ' ' || array_to_string(kept, ' ') || ' ';
  padded1  := regexp_replace(padded, '(.)\1+', '\1', 'g');   -- toutes les répétitions → 1 (« cooon » → « con »)
  squashed := array_to_string(kept, '');                     -- sans espaces (« con nard » → « connard »)

  select b.mot_normalise into v_found
  from public.banned_words b
  where coalesce(b.mot_normalise, '') <> ''
    and (
      -- mot ou expression entière
      position(' ' || b.mot_normalise || ' ' in padded) > 0
      -- mot sans lettre double : comparé aussi avec les répétitions réduites à 1
      -- (« cône » reste différent de « conne », qui a une lettre double)
      or (b.mot_normalise !~ ' ' and b.mot_normalise !~ '(.)\1'
          and position(' ' || b.mot_normalise || ' ' in padded1) > 0)
      -- mode partout : collé ou coupé
      or (b.mode = 'partout' and position(replace(b.mot_normalise, ' ', '') in squashed) > 0)
    )
  order by char_length(b.mot_normalise) desc
  limit 1;

  return v_found;
end;
$$;


-- =====================================================================
-- 4. STATUT DES QUESTIONS ET APPAREILS BLOQUÉS (illisibles par l'appli)
-- =====================================================================
create table if not exists public.question_moderation (
  question_id uuid primary key references public.questions(id) on delete cascade,
  status      text not null default 'pending'
              check (status in ('pending', 'visible', 'rejected', 'shadow', 'flagged')),
  strike      boolean not null default false,   -- compte comme un refus (liste ou IA)
  reason      text,                             -- liste | ia | blocage | erreur
  matched     text,                             -- mot trouvé (forme normalisée)
  updated_at  timestamptz not null default now()
);
create index if not exists question_moderation_strike_idx on public.question_moderation (question_id) where strike;

-- Appareil bloqué silencieusement pour UNE séance (repart à zéro à la séance suivante).
-- Pour débloquer : supprimer la ligne dans Table Editor.
create table if not exists public.room_bans (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

alter table public.question_moderation enable row level security;   -- aucune politique
alter table public.room_bans           enable row level security;
revoke all on public.question_moderation, public.room_bans from anon, authenticated;

-- Nombre de refus (liste ou IA) d'un appareil dans une séance
create or replace function public.count_strikes(p_session_id uuid, p_user_id uuid)
returns integer
language sql stable
set search_path = public
as $$
  select count(*)::int
  from public.question_moderation m
  join public.questions q on q.id = m.question_id
  where q.session_id = p_session_id and q.user_id = p_user_id and m.strike;
$$;


-- =====================================================================
-- 5. MODÉRATION À L'INSERTION (même transaction : jamais visible avant)
-- =====================================================================
create or replace function public.moderate_question()
returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_status text := 'pending';
  v_strike boolean := false;
  v_reason text := 'erreur';
  v_match  text;
  v_banned boolean;
begin
  begin
    v_banned := new.user_id is not null and exists (
      select 1 from public.room_bans b
      where b.session_id = new.session_id and b.user_id = new.user_id);

    v_match := public.find_banned_word(new.texte);

    if v_match is null then
      v_status := case when v_banned then 'shadow' else 'visible' end;
      v_reason := case when v_banned then 'blocage' end;
    else
      v_strike := true;
      v_reason := 'liste';
      -- 3e refus de la séance (ou appareil déjà bloqué) : faux « envoyé »
      if v_banned or (new.user_id is not null
                      and public.count_strikes(new.session_id, new.user_id) + 1 >= 3) then
        v_status := 'shadow';
        insert into public.room_bans (session_id, user_id)
        values (new.session_id, new.user_id)
        on conflict do nothing;
      else
        v_status := 'rejected';
      end if;
    end if;
  exception when others then
    -- Dans le doute, on bloque : la question reste cachée
    v_status := 'pending';
    v_strike := false;
    v_reason := 'erreur';
    v_match  := null;
    raise warning 'Modération impossible pour la question % : %', new.id, sqlerrm;
  end;

  insert into public.question_moderation (question_id, status, strike, reason, matched)
  values (new.id, v_status, v_strike, v_reason, v_match)
  on conflict (question_id) do nothing;
  return null;
end;
$$;

drop trigger if exists questions_moderate on public.questions;
create trigger questions_moderate after insert on public.questions
  for each row execute function public.moderate_question();


-- =====================================================================
-- 6. LE SEUL MOYEN D'ENVOYER UNE QUESTION
--    Renvoie 'sent' ou 'rejected'. Un appareil bloqué reçoit toujours 'sent'.
-- =====================================================================
create or replace function public.post_question(p_room_id uuid, p_texte text)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_texte  text := btrim(coalesce(p_texte, ''));
  v_id     uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'Vous devez être connecté pour poser une question.';
  end if;
  if v_texte = '' then
    raise exception 'La question est vide.';
  end if;
  if char_length(v_texte) > 500 then
    raise exception 'La question est trop longue (500 caractères au plus).';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'Vous n''êtes pas membre de cette salle.';
  end if;

  -- Triggers : séance en cours (questions_fill_session), anti-spam (questions_rate_limit),
  -- puis modération (questions_moderate)
  insert into public.questions (room_id, user_id, texte)
  values (p_room_id, v_uid, v_texte)
  returning id into v_id;

  select status into v_status from public.question_moderation where question_id = v_id;
  return case when v_status = 'rejected' then 'rejected' else 'sent' end;
end;
$$;


-- =====================================================================
-- 7. QUI PEUT LIRE UNE QUESTION
-- =====================================================================
-- 'public' (validée), 'author' (lisible par son auteur seulement) ou null (personne)
create or replace function private.question_access(p_question_id uuid)
returns text
language sql stable security definer
set search_path = public
as $$
  select case
    when coalesce(m.status, 'pending') = 'visible' then 'public'
    when coalesce(m.status, 'pending') in ('shadow', 'flagged', 'pending')
         and q.user_id = auth.uid() then 'author'
  end
  from public.questions q
  left join public.question_moderation m on m.question_id = q.id
  where q.id = p_question_id;
$$;

-- Appareil bloqué dans cette séance ? Ne répond « oui » qu'au prof de la salle
-- (un étudiant ne peut jamais apprendre qu'il est bloqué).
create or replace function private.is_muted(p_session_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.room_bans b
    join public.sessions s on s.id = b.session_id
    where b.session_id = p_session_id and b.user_id = p_user_id
      and public.is_room_prof(s.room_id)
  );
$$;

drop policy if exists questions_select on public.questions;
create policy questions_select on public.questions
  for select to authenticated
  using (
    case private.question_access(id)
      when 'public' then public.is_room_prof(room_id)
                         or (public.is_room_member(room_id) and hidden_at is null)
      when 'author' then public.is_room_member(room_id) and hidden_at is null
      else false
    end
  );


-- =====================================================================
-- 8. FONCTIONS EXISTANTES, MÊMES RÈGLES
--    Réactions d'un appareil bloqué : acceptées, mais comptées pour lui seul.
-- =====================================================================
create or replace function public.get_room_reactions(p_room_id uuid)
returns table (question_id uuid, emoji text, total bigint, is_mine boolean)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_prof boolean := public.is_room_prof(p_room_id);
  v_uid  uuid := auth.uid();
begin
  if not (v_prof or public.is_room_member(p_room_id)) then
    raise exception 'Accès refusé à cette salle.';
  end if;

  return query
    select r.question_id, r.emoji, count(*)::bigint,
           bool_or(r.user_id = v_uid)
    from public.reactions r
    join public.questions q on q.id = r.question_id
    left join public.question_moderation m on m.question_id = q.id
    where q.room_id = p_room_id
      and (
        (coalesce(m.status, 'pending') = 'visible' and (v_prof or q.hidden_at is null))
        or (not v_prof and q.user_id = v_uid and q.hidden_at is null
            and coalesce(m.status, 'pending') in ('shadow', 'flagged', 'pending'))
      )
      and (r.user_id = v_uid or not exists (
        select 1 from public.room_bans b
        where b.session_id = q.session_id and b.user_id = r.user_id))
    group by r.question_id, r.emoji;
end;
$$;

create or replace function public.set_reaction(p_question_id uuid, p_emoji text)
returns text   -- 'added' | 'replaced' | 'removed'
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_ended   timestamptz;
  v_hidden  timestamptz;
  v_access  text;
  v_current text;
begin
  if p_emoji not in ('👍', '🤯', '🔥', '💡') then
    raise exception 'Emoji non autorisé : %', p_emoji;
  end if;

  select q.room_id, s.ended_at, q.hidden_at, private.question_access(q.id)
    into v_room_id, v_ended, v_hidden, v_access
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
  if v_room_id is null or private.question_access(p_question_id) is distinct from 'public' then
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

create or replace function public.set_answered(p_question_id uuid, p_answered boolean)
returns timestamptz
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id  uuid;
  v_answered timestamptz;
begin
  select room_id into v_room_id from public.questions where id = p_question_id;
  if v_room_id is null or private.question_access(p_question_id) is distinct from 'public' then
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

-- Mes questions : sans les refusées ; réactions des appareils bloqués non comptées
drop function if exists public.get_my_questions(uuid);
create function public.get_my_questions(p_room_id uuid)
returns table (
  id                 uuid,
  texte              text,
  created_at         timestamptz,
  session_id         uuid,
  session_started_at timestamptz,
  answered_at        timestamptz,
  reactions          jsonb
)
language sql stable security definer
set search_path = public
as $$
  select q.id, q.texte, q.created_at, q.session_id, s.started_at, q.answered_at,
         coalesce((
           select jsonb_object_agg(x.emoji, x.total)
           from (
             select r.emoji, count(*) as total
             from public.reactions r
             where r.question_id = q.id
               and (r.user_id = auth.uid() or not exists (
                 select 1 from public.room_bans b
                 where b.session_id = q.session_id and b.user_id = r.user_id))
             group by r.emoji
           ) x
         ), '{}'::jsonb)
  from public.questions q
  join public.sessions s on s.id = q.session_id
  left join public.question_moderation m on m.question_id = q.id
  where q.room_id = p_room_id
    and auth.uid() is not null
    and q.user_id = auth.uid()
    and q.hidden_at is null
    and coalesce(m.status, 'pending') <> 'rejected'
  order by q.created_at desc
  limit 500;
$$;

-- Jauge « Je suis perdu » : les signaux d'un appareil bloqué ne comptent pas
create or replace view public.active_signals
with (security_invoker = true) as
  select distinct on (s.room_id, s.user_id)
         s.id, s.room_id, s.user_id, s.created_at
  from public.signals s
  join public.sessions se on se.id = s.session_id and se.ended_at is null
  where s.created_at > now() - interval '2 minutes'
    and not private.is_muted(s.session_id, s.user_id)
  order by s.room_id, s.user_id, s.created_at desc;

grant select on public.active_signals to authenticated;


-- =====================================================================
-- 9. COMPTEUR POUR LE PROF ET FONCTIONS DE L'ANALYSE IA
-- =====================================================================
-- « X messages retirés par la modération » (refus de la liste + signalements de l'IA)
create or replace function public.get_moderation_count(p_session_id uuid)
returns integer
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_room_id uuid;
begin
  select room_id into v_room_id from public.sessions where id = p_session_id;
  if v_room_id is null or not public.is_room_prof(v_room_id) then
    raise exception 'Accès refusé à cette séance.';
  end if;
  return (
    select count(*)::int
    from public.question_moderation m
    join public.questions q on q.id = m.question_id
    where q.session_id = p_session_id and m.strike
  );
end;
$$;

-- Questions envoyées à l'IA : validées et non masquées (Edge Function, clé service role)
create or replace function public.get_questions_for_analysis(p_session_id uuid, p_limit integer default 200)
returns table (id uuid, texte text)
language sql stable security definer
set search_path = public
as $$
  select q.id, q.texte
  from public.questions q
  join public.question_moderation m on m.question_id = q.id
  where q.session_id = p_session_id
    and q.hidden_at is null
    and m.status = 'visible'
  order by q.created_at
  limit least(greatest(p_limit, 1), 500);
$$;

-- Questions signalées par l'IA : cachées (l'auteur les voit encore), comptées comme refus.
-- L'IA ne peut que cacher, jamais réafficher. Renvoie le nombre de questions cachées.
create or replace function public.flag_questions(p_session_id uuid, p_question_ids uuid[])
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_count int;
  v_users uuid[];
begin
  with flagged as (
    update public.question_moderation m
    set status = 'flagged', strike = true, reason = 'ia', updated_at = now()
    from public.questions q
    where q.id = m.question_id
      and q.session_id = p_session_id
      and q.id = any (coalesce(p_question_ids, '{}'))
      and m.status = 'visible'
    returning q.user_id
  )
  select count(*)::int, array_agg(distinct user_id) filter (where user_id is not null)
    into v_count, v_users
  from flagged;

  -- 3 refus dans la séance : appareil bloqué silencieusement
  insert into public.room_bans (session_id, user_id)
  select p_session_id, u
  from unnest(coalesce(v_users, '{}')) as u
  where public.count_strikes(p_session_id, u) >= 3
  on conflict do nothing;

  return coalesce(v_count, 0);
end;
$$;


-- =====================================================================
-- 10. QUESTIONS DÉJÀ ENREGISTRÉES : passées au filtre
--     (aucun refus compté, aucun blocage pour le passé)
-- =====================================================================
insert into public.question_moderation (question_id, status, strike, reason, matched)
select q.id,
       case when w.mot is null then 'visible' else 'rejected' end,
       false,
       case when w.mot is null then null else 'liste' end,
       w.mot
from public.questions q
cross join lateral (select public.find_banned_word(q.texte) as mot) w
where not exists (select 1 from public.question_moderation m where m.question_id = q.id);


-- =====================================================================
-- 11. DROITS SUR LES FONCTIONS
-- =====================================================================
revoke execute on function public.normalize_text(text)                    from public, anon, authenticated;
revoke execute on function public.find_banned_word(text)                  from public, anon, authenticated;
revoke execute on function public.fill_mot_normalise()                    from public, anon, authenticated;
revoke execute on function public.count_strikes(uuid, uuid)               from public, anon, authenticated;
revoke execute on function public.moderate_question()                     from public, anon, authenticated;
revoke execute on function public.get_questions_for_analysis(uuid, integer) from public, anon, authenticated;
revoke execute on function public.flag_questions(uuid, uuid[])            from public, anon, authenticated;
revoke execute on function private.question_access(uuid)                  from public, anon;
revoke execute on function private.is_muted(uuid, uuid)                   from public, anon;
revoke execute on function public.post_question(uuid, text)               from public, anon;
revoke execute on function public.get_moderation_count(uuid)              from public, anon;
revoke execute on function public.get_room_reactions(uuid)                from public, anon;
revoke execute on function public.set_reaction(uuid, text)                from public, anon;
revoke execute on function public.set_hidden(uuid, boolean)               from public, anon;
revoke execute on function public.set_answered(uuid, boolean)             from public, anon;
revoke execute on function public.get_my_questions(uuid)                  from public, anon;

-- private.* : nécessaires à l'évaluation des règles, mais hors de l'API
grant execute on function private.question_access(uuid)                   to authenticated;
grant execute on function private.is_muted(uuid, uuid)                    to authenticated;
grant execute on function public.post_question(uuid, text)                to authenticated;
grant execute on function public.get_moderation_count(uuid)               to authenticated;
grant execute on function public.get_room_reactions(uuid)                 to authenticated;
grant execute on function public.set_reaction(uuid, text)                 to authenticated;
grant execute on function public.set_hidden(uuid, boolean)                to authenticated;
grant execute on function public.set_answered(uuid, boolean)              to authenticated;
grant execute on function public.get_my_questions(uuid)                   to authenticated;
grant execute on function public.get_questions_for_analysis(uuid, integer) to service_role;
grant execute on function public.flag_questions(uuid, uuid[])             to service_role;

notify pgrst, 'reload schema';


-- =====================================================================
-- 12. TESTS DU FILTRE (facultatif) : sélectionne ce bloc et clique sur Run.
--     Attendu : null pour les phrases normales, un mot pour les autres.
-- =====================================================================
-- select t as texte, public.normalize_text(t) as normalise, public.find_banned_word(t) as trouve
-- from unnest(array[
--   'Je ne comprends pas le concept', 'Le volume du cône', 'Une salopette bleue',
--   'c''est peut-être une question idiote', 'La mer de Chine',
--   'c.o.n', 'C O N N A R D', 'connnnnard', 'c0nn4rd', 'grosconnard', 'con nard',
--   'cooon', 'ENCULÉ', 'f.d.p', 'ta gueule', 'TaGueule', 'n1que ta m3re'
-- ]) as t;


-- =====================================================================
-- 13. VÉRIFICATION (résultat affiché)
--     Les lignes « ancienne question cachée » sont les questions déjà posées que le
--     filtre vient de cacher. Si l'une est légitime : Table Editor > question_moderation,
--     mets status à visible, et ajoute le mot fautif à allowed_words.
-- =====================================================================
select 'mots interdits' as verification, count(*)::text as resultat from public.banned_words
union all
select 'questions sans statut', count(*)::text
from public.questions q where not exists (select 1 from public.question_moderation m where m.question_id = q.id)
union all
select 'question_moderation lisible par l''appli',
       has_table_privilege('authenticated', 'public.question_moderation', 'SELECT')::text
union all
select 'question_moderation dans Realtime',
       exists (select 1 from pg_publication_tables
               where pubname = 'supabase_realtime' and tablename = 'question_moderation')::text
union all
select 'trigger de modération', count(*)::text from pg_trigger where tgname = 'questions_moderate'
union all
(select 'ancienne question cachée : ' || left(q.texte, 80), m.matched
 from public.question_moderation m
 join public.questions q on q.id = m.question_id
 where m.status = 'rejected' and not m.strike
 order by q.created_at desc
 limit 50);

-- =====================================================================
--  CLARIO AI — Migration « insultes » (3/3) : français, anglais, arabe, arabizi, hassaniya
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-insultes-1.sql et -2.sql. Peut être relancé sans casse :
--  les mots déjà en base sont gardés et leurs formes normalisées recalculées.
--  Ensuite : node scripts/import-mots.mjs, puis coller supabase/import-mots.sql.
--
--  Ce qui change :
--   - arabe : voyelles et tatweel retirés, أ إ آ ٱ → ا, ة → ه, ى → ي, ؤ → و, ئ → ي, chiffres ٠-٩ → 0-9 ;
--   - arabizi (lettres latines) : forme « squelette » (3 → a, 7 → h, 9 → q/g, 5 → kh, 2 → a, 4 → gh,
--     ou → u, o → u, e → a, q → g), comparée seulement aux mots arabes et hassaniya
--     (« 5ara » ne devient jamais « sara », un prénom) ;
--   - partout : lettres répétées, espaces / points / tirets / étoiles entre les lettres (f.u.c.k, f*ck,
--     ك ل ب), expressions de plusieurs mots même avec des répétitions ou des séparateurs ;
--   - « partout » coupé en deux (« con nard ») : le mot doit COMMENCER un morceau du texte
--     (« un bit chez » ne donne pas « bitch », « pizza mal » ne donne pas « zamal ») ;
--   - langue « en » (anglais) acceptée dans la liste.
-- =====================================================================

create extension if not exists unaccent with schema extensions;
create schema if not exists private;

-- ---------------------------------------------------------------------
-- 1. LISTE : langue « en », colonne du squelette arabizi
-- ---------------------------------------------------------------------
alter table public.banned_words drop constraint if exists banned_words_langue_check;
alter table public.banned_words add constraint banned_words_langue_check
  check (langue in ('fr', 'en', 'ar', 'hassaniya', 'latin'));
alter table public.banned_words add column if not exists mot_squelette text;


-- ---------------------------------------------------------------------
-- 2. DÉCOUPAGE EN MORCEAUX (commun aux deux formes)
--    Les chiffres restent tels quels ici : ils sont lus ensuite comme lettres latines
--    (0 → o, 3 → e…) ou comme arabizi (3 → a, 7 → h…). Une étoile devient un joker.
-- ---------------------------------------------------------------------
create or replace function private.base_tokens(p_text text)
returns text[]
language plpgsql stable
set search_path = public, extensions
as $$
declare
  t    text;
  toks text[];
  tok  text;
  res  text[] := '{}';
  run  text := '';   -- lettres isolées qui se suivent (« c o n », « ك ل ب »)
begin
  if p_text is null then
    return '{}';
  end if;

  t := lower(p_text);
  t := extensions.unaccent(t);                      -- é → e, œ → oe…
  -- Arabe : harakat, signes coraniques et tatweel retirés ; formes de lettres unifiées
  t := regexp_replace(t, '[ؐ-ًؚ-ٰٟۖ-ۭـ]', '', 'g');
  t := translate(t, 'أإآٱةىؤئ', 'ااااهيوي');
  -- Chiffres arabes et persans → 0-9
  t := translate(t, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  -- Symboles utilisés comme lettres ; étoile = une lettre cachée (joker : ꙮ, lettre rare U+A66E, jamais prise pour de la ponctuation)
  t := translate(t, '@$', 'as');
  t := replace(t, '*', chr(42606));
  -- Lettres répétées : 3 et plus → 2 (« fuuuuck » → « fuuck », « كلللب » → « كللب »)
  t := regexp_replace(t, '(.)\1{2,}', '\1\1', 'g');

  -- Découpage : espaces, ponctuation, guillemets, tirets, ponctuation arabe
  toks := regexp_split_to_array(t,
    '[[:space:][:punct:] «»‐-―‘-‟…،؛؟٪-٭۔]+');

  -- 3 lettres isolées ou plus à la suite sont recollées (« f.u.c.k » → « fuck », « f * c k » → « f*ck »)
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

  return res;
end;
$$;

-- Forme latine : chiffres lus comme lettres (0 → o, 1 → i, 3 → e, 4 → a, 5 → s)
create or replace function private.std_token(p_tok text)
returns text
language sql immutable
as $$ select translate(p_tok, '01345', 'oieas') $$;

-- Forme arabizi (« squelette ») : 9a7ba, qahba, gahba → gahba ; kelb, kalb → kalb ; menyouk → manyuk
create or replace function private.skel_token(p_tok text)
returns text
language sql immutable
as $$
  select regexp_replace(
           translate(
             replace(
               translate(replace(replace(p_tok, '4', 'gh'), '5', 'kh'), '237901', 'aahgoi'),
               'ou', 'u'),
             'oeq', 'uag'),
           '(.)\1{2,}', '\1\1', 'g')
$$;


-- ---------------------------------------------------------------------
-- 3. NORMALISATION (même nom qu'avant : texte des questions ET mots de la liste)
-- ---------------------------------------------------------------------
create or replace function public.normalize_text(p_text text)
returns text
language sql stable
set search_path = public, extensions
as $$
  select coalesce(string_agg(private.std_token(t), ' ' order by i), '')
  from unnest(private.base_tokens(p_text)) with ordinality as x(t, i)
$$;

create or replace function public.normalize_skeleton(p_text text)
returns text
language sql stable
set search_path = public, extensions
as $$
  select coalesce(string_agg(private.skel_token(t), ' ' order by i), '')
  from unnest(private.base_tokens(p_text)) with ordinality as x(t, i)
$$;

create or replace function public.fill_mot_normalise()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.mot := btrim(new.mot);
  new.mot_normalise := public.normalize_text(new.mot);
  if tg_table_name = 'banned_words' then
    new.mot_squelette := public.normalize_skeleton(new.mot);
  end if;
  return new;
end;
$$;

drop trigger if exists banned_words_normalise on public.banned_words;
create trigger banned_words_normalise before insert or update of mot on public.banned_words
  for each row execute function public.fill_mot_normalise();
drop trigger if exists allowed_words_normalise on public.allowed_words;
create trigger allowed_words_normalise before insert or update of mot on public.allowed_words
  for each row execute function public.fill_mot_normalise();


-- ---------------------------------------------------------------------
-- 4. UN MOT DE LA LISTE EST-IL DANS LE TEXTE ?
--    m : mot normalisé (ou expression, mots séparés par une espace)
--    padded / padded1 : texte entre espaces, tel quel / répétitions réduites à 1
--    toks / toks1     : morceaux du texte (mots autorisés exclus), tels quels / répétitions à 1
--    wins / wins1     : 2 à 4 morceaux voisins recollés (« con nard » → « connard »)
--    stars            : morceaux avec étoile (joker)
-- ---------------------------------------------------------------------
create or replace function private.word_matches(m text, p_mode text, padded text, padded1 text,
  toks text[], toks1 text[], wins text[], wins1 text[], stars text[])
returns boolean
language plpgsql immutable
as $$
declare
  joker constant text := chr(42606);
  m0   text;     -- sans espaces
  m1   text;     -- répétitions réduites à 1
  dbl  boolean;  -- contient une lettre double (« conne », « asshole ») : jamais réduite
  expr boolean;  -- plusieurs mots
  t    text;
  k    integer;
  l    integer;
begin
  if coalesce(m, '') = '' then
    return false;
  end if;
  expr := position(' ' in m) > 0;
  m0   := replace(m, ' ', '');
  m1   := regexp_replace(m, '(.)\1+', '\1', 'g');
  dbl  := m0 ~ '(.)\1';
  l    := char_length(m0);

  if p_mode = 'mot' then
    -- Mot ou expression entière
    if position(' ' || m || ' ' in padded) > 0 then return true; end if;
    -- Répétitions réduites des deux côtés (« taaa gueuule », « cooon ») ; pas pour « conne » ≠ « cone »
    if (expr or not dbl) and position(' ' || m1 || ' ' in padded1) > 0 then return true; end if;
    -- Expression collée ou coupée autrement (« tagueule », « t.a.g.u.e.u.l.e », « fuckyou »)
    if expr then
      if m0 = any(toks) or replace(m1, ' ', '') = any(toks1) then return true; end if;
    end if;
    -- Coupé en morceaux (« con nard »), seulement pour 4 lettres et plus (« c on » n'est pas « con »)
    if expr or l >= 4 then
      if m0 = any(wins) then return true; end if;
      if not dbl and m0 = any(wins1) then return true; end if;
    end if;
    -- Étoile à la place d'une lettre (« sh*t », « f**k »)
    if not expr then
      foreach t in array stars loop
        if char_length(t) = l and m0 like replace(t, joker, '_') then return true; end if;
      end loop;
    end if;
  else
    -- Partout : dans un morceau (« groconnard », « fuckingly »)
    foreach t in array toks loop
      if position(m0 in t) > 0 then return true; end if;
    end loop;
    if not dbl then
      foreach t in array toks1 loop
        if position(m0 in t) > 0 then return true; end if;
      end loop;
    end if;
    -- Coupé en morceaux : le mot commence le premier morceau et finit le dernier
    -- (à une terminaison près : « con nards », « fu cking »)
    foreach t in array wins loop
      if t = m0 or (left(t, l) = m0 and substr(t, l + 1) in ('s', 'e', 'es', 'x', 'ing', 'er', 'ers', 'ed')) then
        return true;
      end if;
    end loop;
    if not dbl then
      foreach t in array wins1 loop
        if t = m0 or (left(t, l) = m0 and substr(t, l + 1) in ('s', 'e', 'es', 'x', 'ing', 'er', 'ers', 'ed')) then
          return true;
        end if;
      end loop;
    end if;
    -- Étoile dans le morceau (« f*cking », « b*tch »)
    foreach t in array stars loop
      for k in 1 .. greatest(char_length(t) - l + 1, 0) loop
        if m0 like replace(substr(t, k, l), joker, '_') then return true; end if;
      end loop;
    end loop;
  end if;
  return false;
end;
$$;

-- Cherche dans une forme du texte (latine ou squelette) ; « | » = mot autorisé (barrière)
create or replace function private.find_in_tokens(p_toks text[], p_skeleton boolean)
returns text
language plpgsql stable
set search_path = public, extensions
as $$
declare
  joker   constant text := chr(42606);
  n       integer := coalesce(array_length(p_toks, 1), 0);
  padded  text;
  padded1 text;
  toks    text[] := '{}';
  toks1   text[] := '{}';
  wins    text[] := '{}';
  wins1   text[] := '{}';
  stars   text[] := '{}';
  i       integer;
  j       integer;
  w       text;
  v_found text;
begin
  if n = 0 then
    return null;
  end if;
  padded  := ' ' || array_to_string(p_toks, ' ') || ' ';
  padded1 := regexp_replace(padded, '(.)\1+', '\1', 'g');
  for i in 1 .. n loop
    continue when p_toks[i] = '|';
    toks  := toks  || p_toks[i];
    toks1 := toks1 || regexp_replace(p_toks[i], '(.)\1+', '\1', 'g');
    if position(joker in p_toks[i]) > 0 and char_length(replace(p_toks[i], joker, '')) >= 2 then
      stars := stars || p_toks[i];
    end if;
    w := p_toks[i];
    for j in i + 1 .. least(i + 3, n) loop
      exit when p_toks[j] = '|';
      w := w || p_toks[j];
      exit when char_length(w) > 40;
      wins  := wins  || w;
      wins1 := wins1 || regexp_replace(w, '(.)\1+', '\1', 'g');
    end loop;
  end loop;

  select b.mot_normalise into v_found
  from public.banned_words b
  where (case when p_skeleton then b.langue in ('ar', 'hassaniya') else b.langue not in ('ar', 'hassaniya') end)
    and private.word_matches(case when p_skeleton then b.mot_squelette else b.mot_normalise end,
                             b.mode, padded, padded1, toks, toks1, wins, wins1, stars)
  order by char_length(b.mot_normalise) desc
  limit 1;
  return v_found;
end;
$$;

-- Renvoie le mot (normalisé) trouvé, ou null. Même nom qu'avant : le trigger de modération ne change pas.
create or replace function public.find_banned_word(p_text text)
returns text
language plpgsql stable
set search_path = public, extensions
as $$
declare
  base text[] := private.base_tokens(p_text);
  std  text[] := '{}';
  skel text[] := '{}';
  t    text;
  s    text;
begin
  if coalesce(array_length(base, 1), 0) = 0 then
    return null;
  end if;
  foreach t in array base loop
    s := private.std_token(t);
    -- Mot autorisé : remplacé par une barrière (ses voisins ne sont pas recollés à travers lui)
    if exists (select 1 from public.allowed_words a where a.mot_normalise = s) then
      std  := std  || '|'::text;
      skel := skel || '|'::text;
    else
      std  := std  || s;
      skel := skel || private.skel_token(t);
    end if;
  end loop;
  -- Français / anglais sur la forme latine ; arabe et hassaniya sur le squelette arabizi
  return coalesce(private.find_in_tokens(std, false), private.find_in_tokens(skel, true));
end;
$$;


-- ---------------------------------------------------------------------
-- 5. MOTS DÉJÀ EN BASE : formes recalculées avec la nouvelle normalisation
-- ---------------------------------------------------------------------
update public.banned_words  set mot = mot;
update public.allowed_words set mot = mot;


-- ---------------------------------------------------------------------
-- 6. DROITS : rien de tout ça n'est appelable par l'appli
-- ---------------------------------------------------------------------
revoke execute on function private.base_tokens(text)            from public, anon, authenticated;
revoke execute on function private.std_token(text)              from public, anon, authenticated;
revoke execute on function private.skel_token(text)             from public, anon, authenticated;
revoke execute on function public.normalize_text(text)          from public, anon, authenticated;
revoke execute on function public.normalize_skeleton(text)      from public, anon, authenticated;
revoke execute on function public.fill_mot_normalise()          from public, anon, authenticated;
revoke execute on function private.word_matches(text, text, text, text, text[], text[], text[], text[], text[])
                                                                 from public, anon, authenticated;
revoke execute on function private.find_in_tokens(text[], boolean) from public, anon, authenticated;
revoke execute on function public.find_banned_word(text)        from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- VÉRIFICATION (à lancer juste après ; la liste est encore celle d'avant, en français)
-- ---------------------------------------------------------------------
-- select t as texte, public.find_banned_word(t) as mot_trouve
-- from unnest(array['c.o.n.n.a.r.d', 'ta    gueuuule', 'n.i.q.u.e  ta  mèèère', 'cette technique', 'la salopette']) as t;
-- Attendu : connard, ta gueule, nique ta mere, puis null, null.
--
-- select count(*) as sans_forme from public.banned_words
-- where coalesce(mot_normalise, '') = '' or mot_squelette is null;
-- Attendu : 0.

-- =====================================================================
--  Clario : réactions choisies par le prof et affichage sur l'écran projeté
--  À exécuter APRÈS migration-sujet.sql, AVANT de pousser l'appli.
--  Le script peut être relancé sans risque.
--
--  1. 6 réactions possibles (l'emoji sert d'identifiant ; l'appli peut l'afficher en mot) :
--     👍 Moi aussi · 🤯 Pas compris · 🔥 À l'examen ? · 💡 Presque · 🙋 Un exemple ? · 🔁 Réexpliquer
--  2. Réglages par salle (rooms) :
--     - reaction_choices : réactions proposées aux étudiants (1 à 5, sans doublon) ;
--     - reaction_labels  : 'emoji' ou 'mot' (affichage) ;
--     - reaction_screen  : 'animees', 'discretes' ou 'masquees' (écran projeté).
--     Anciennes salles et nouvelles salles par défaut : « Classique »
--     (👍 🤯 🔥 💡, emojis, compteurs discrets).
--  3. set_room_reactions : seul le prof de la salle change les réglages (pas pendant un
--     essai terminé). À la création, la salle peut recevoir ses réglages directement.
--  4. set_reaction : une réaction non proposée dans la salle est refusée ; retirer SA
--     réaction reste toujours possible. Les réactions déjà envoyées restent comptées.
-- =====================================================================


-- =====================================================================
-- 1. LES 6 RÉACTIONS POSSIBLES
-- =====================================================================
create or replace function private.reaction_catalog()
returns text[]
language sql immutable
as $$
  select array['👍', '🤯', '🔥', '💡', '🙋', '🔁']::text[];
$$;

-- Liste valable : 1 à 5 réactions connues, sans doublon ni vide
create or replace function private.valid_reaction_choices(p_choices text[])
returns boolean
language sql immutable
set search_path = public
as $$
  select p_choices is not null
     and cardinality(p_choices) between 1 and 5
     and array_position(p_choices, null) is null
     and p_choices <@ private.reaction_catalog()
     and (select count(distinct c) from unnest(p_choices) as c) = cardinality(p_choices);
$$;

-- Les réactions enregistrées : une des 6 (les 4 anciennes en font partie).
-- Contraintes écrites en clair : une contrainte qui appelle une fonction est vérifiée avec
-- les droits de l'utilisateur (le schéma private lui est fermé).
alter table public.reactions drop constraint if exists reactions_emoji_check;
alter table public.reactions add constraint reactions_emoji_check
  check (emoji in ('👍', '🤯', '🔥', '💡', '🙋', '🔁'));


-- =====================================================================
-- 2. RÉGLAGES PAR SALLE (défaut = « Classique »)
-- =====================================================================
alter table public.rooms add column if not exists reaction_choices text[] not null default array['👍', '🤯', '🔥', '💡']::text[];
alter table public.rooms add column if not exists reaction_labels  text   not null default 'emoji';
alter table public.rooms add column if not exists reaction_screen  text   not null default 'discretes';

alter table public.rooms drop constraint if exists rooms_reaction_choices_check;
alter table public.rooms add constraint rooms_reaction_choices_check
  check (cardinality(reaction_choices) between 1 and 5
         and array_position(reaction_choices, null) is null
         and reaction_choices <@ array['👍', '🤯', '🔥', '💡', '🙋', '🔁']::text[]);
alter table public.rooms drop constraint if exists rooms_reaction_labels_check;
alter table public.rooms add constraint rooms_reaction_labels_check
  check (reaction_labels in ('emoji', 'mot'));
alter table public.rooms drop constraint if exists rooms_reaction_screen_check;
alter table public.rooms add constraint rooms_reaction_screen_check
  check (reaction_screen in ('animees', 'discretes', 'masquees'));

-- Pas deux fois la même réaction (vérifié aussi à la création de la salle).
-- (security definer : elle lit le schéma private, fermé aux utilisateurs)
create or replace function private.check_reaction_choices()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if not private.valid_reaction_choices(new.reaction_choices) then
    raise exception 'Choisissez de 1 à 5 réactions dans la liste proposée.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists rooms_reaction_choices on public.rooms;
create trigger rooms_reaction_choices before insert or update of reaction_choices on public.rooms
  for each row execute function private.check_reaction_choices();

-- Création de la salle : le style choisi part avec le nom (vérifié par les contraintes).
-- Modification : jamais en direct (update reste limité au titre), seulement par la fonction.
grant insert (reaction_choices, reaction_labels, reaction_screen) on public.rooms to authenticated;


-- =====================================================================
-- 3. CHANGER LES RÉGLAGES (prof de la salle, salle active)
-- =====================================================================
create or replace function public.set_room_reactions(
  p_room_id uuid, p_choices text[], p_labels text, p_screen text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v public.rooms;
begin
  if not public.is_room_prof(p_room_id) then
    raise exception 'Seul le prof de la salle peut changer les réactions.' using errcode = 'P0001';
  end if;
  if private.room_trial_expired(p_room_id) then
    raise exception 'Votre essai est terminé : cette salle est en lecture seule. Enregistrez-vous avec Google (gratuit) pour la réactiver et la garder.'
      using errcode = 'P0001';
  end if;
  if not private.valid_reaction_choices(p_choices) then
    raise exception 'Choisissez de 1 à 5 réactions dans la liste proposée.' using errcode = 'P0001';
  end if;
  if p_labels is null or p_labels not in ('emoji', 'mot') then
    raise exception 'Affichage des réactions inconnu.' using errcode = 'P0001';
  end if;
  if p_screen is null or p_screen not in ('animees', 'discretes', 'masquees') then
    raise exception 'Affichage sur l''écran projeté inconnu.' using errcode = 'P0001';
  end if;

  update public.rooms
  set reaction_choices = p_choices, reaction_labels = p_labels, reaction_screen = p_screen
  where id = p_room_id
  returning * into v;

  return jsonb_build_object(
    'reaction_choices', to_jsonb(v.reaction_choices),
    'reaction_labels', v.reaction_labels,
    'reaction_screen', v.reaction_screen);
end;
$$;


-- =====================================================================
-- 4. RÉAGIR : seulement avec une réaction proposée dans la salle
--    (reprend set_reaction de migration-insultes-1.sql, plus la liste de la salle)
-- =====================================================================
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
  v_choices text[];
begin
  if p_emoji is null or not (p_emoji = any (private.reaction_catalog())) then
    raise exception 'Réaction inconnue : %', p_emoji using errcode = 'P0001';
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
-- 5. DROITS
-- =====================================================================
revoke execute on function private.reaction_catalog()                          from public, anon, authenticated;
revoke execute on function private.valid_reaction_choices(text[])              from public, anon, authenticated;
revoke execute on function private.check_reaction_choices()                    from public, anon, authenticated;
revoke execute on function public.set_room_reactions(uuid, text[], text, text) from public, anon;
revoke execute on function public.set_reaction(uuid, text)                     from public, anon;
grant  execute on function public.set_room_reactions(uuid, text[], text, text) to authenticated;
grant  execute on function public.set_reaction(uuid, text)                     to authenticated;

notify pgrst, 'reload schema';


-- =====================================================================
-- 6. VÉRIFICATION (résultat attendu au 1er passage : true, true, 0, 0 ;
--    ensuite, la 3e ligne compte les salles dont le prof a changé le style)
-- =====================================================================
select 'réglages des salles' as verification,
       (select count(*) = 3 from information_schema.columns
        where table_schema = 'public' and table_name = 'rooms'
          and column_name in ('reaction_choices', 'reaction_labels', 'reaction_screen'))::text as resultat
union all
select 'fonction set_room_reactions',
       (to_regprocedure('public.set_room_reactions(uuid, text[], text, text)') is not null)::text
union all
select 'salles pas en « Classique »',
       (select count(*) from public.rooms
        where reaction_choices <> array['👍', '🤯', '🔥', '💡']::text[]
           or reaction_labels <> 'emoji' or reaction_screen <> 'discretes')::text
union all
select 'réactions inconnues',
       (select count(*) from public.reactions where not (emoji = any (private.reaction_catalog())))::text;

-- =====================================================================
--  CLARIO AI — Migration « sans Presque » : la réaction 💡 « Presque » est retirée
--  À coller dans : Supabase > SQL Editor > New query > Run
--  À exécuter APRÈS migration-reactions.sql. Peut être relancé sans casse.
--  Aucune Edge Function à redéployer.
--
--  - Réactions possibles : 👍 🤯 🔥 🙋 🔁 (5). Classique, Sobre et Animé : 👍 🤯 🔥 🙋.
--  - Chaque salle : 💡 remplacée par 🙋 (ou simplement retirée si 🙋 y est déjà), dans
--    l'ordre du tableau ; une liste qui ne contenait que 💡 devient 🙋 (jamais vide).
--  - Les 💡 déjà envoyées restent en base et comptent dans l'historique ; on ne peut plus
--    en ajouter (set_reaction vérifie la liste des réactions possibles, puis celle de la salle).
-- =====================================================================


-- =====================================================================
-- 1. LES 5 RÉACTIONS POSSIBLES (lues par set_reaction et valid_reaction_choices)
-- =====================================================================
create or replace function private.reaction_catalog()
returns text[]
language sql immutable
as $$
  select array['👍', '🤯', '🔥', '🙋', '🔁']::text[];
$$;
revoke execute on function private.reaction_catalog() from public, anon, authenticated;

-- Les réactions déjà enregistrées : 💡 reste valable (historique), comme avant
alter table public.reactions drop constraint if exists reactions_emoji_check;
alter table public.reactions add constraint reactions_emoji_check
  check (emoji in ('👍', '🤯', '🔥', '💡', '🙋', '🔁'));


-- =====================================================================
-- 2. SALLES : 💡 → 🙋 dans la liste proposée, sans doublon, dans l'ordre du tableau
-- =====================================================================
alter table public.rooms alter column reaction_choices set default array['👍', '🤯', '🔥', '🙋']::text[];

update public.rooms r
set reaction_choices = (
  select array_agg(c order by array_position(private.reaction_catalog(), c))
  from (select distinct case when x = '💡' then '🙋' else x end as c
        from unnest(r.reaction_choices) as x) as t
  where c = any (private.reaction_catalog())
)
where '💡' = any (r.reaction_choices);

-- Liste des salles : 1 à 5 réactions parmi les 5 possibles
alter table public.rooms drop constraint if exists rooms_reaction_choices_check;
alter table public.rooms add constraint rooms_reaction_choices_check
  check (cardinality(reaction_choices) between 1 and 5
         and array_position(reaction_choices, null) is null
         and reaction_choices <@ array['👍', '🤯', '🔥', '🙋', '🔁']::text[]);

notify pgrst, 'reload schema';


-- =====================================================================
-- 3. VÉRIFICATION (attendu : 0, 0, 0, false, true)
-- =====================================================================
select 'salles qui proposent encore 💡' as verification,
       (select count(*) from public.rooms where '💡' = any (reaction_choices))::text as resultat
union all
select 'salles sans aucune réaction',
       (select count(*) from public.rooms where coalesce(cardinality(reaction_choices), 0) = 0)::text
union all
select 'salles avec une réaction en double',
       (select count(*) from public.rooms
        where cardinality(reaction_choices) <> (select count(distinct c) from unnest(reaction_choices) c))::text
union all
select '💡 encore envoyable',
       ('💡' = any (private.reaction_catalog()))::text
union all
select '💡 déjà envoyées gardées (' || (select count(*) from public.reactions where emoji = '💡') || ')',
       'true';

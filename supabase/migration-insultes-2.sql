-- =====================================================================
--  CLARIO AI — Migration « insultes » (2/2) : post_question devient le SEUL moyen
--  d'ajouter une question.
--  À coller dans : Supabase > SQL Editor > New query > Run
--  UNIQUEMENT APRÈS migration-insultes-1.sql ET après le déploiement du front sur
--  Vercel (sinon les téléphones ne peuvent plus envoyer de question).
--  Peut être relancé sans casse.
-- =====================================================================

-- Plus d'insertion directe dans questions (ni règle, ni droit)
drop policy if exists questions_insert_member on public.questions;
revoke insert (room_id, texte) on public.questions from authenticated;
revoke insert on public.questions from anon, authenticated;

notify pgrst, 'reload schema';


-- =====================================================================
-- VÉRIFICATION (attendu : false, false, 0, true, 1)
-- =====================================================================
select 'insertion directe possible' as verification,
       has_table_privilege('authenticated', 'public.questions', 'INSERT')::text as resultat
union all
select 'insertion directe possible (colonne texte)',
       has_column_privilege('authenticated', 'public.questions', 'texte', 'INSERT')::text
union all
select 'règles d''insertion restantes', count(*)::text
from pg_policies where schemaname = 'public' and tablename = 'questions' and cmd = 'INSERT'
union all
select 'post_question appelable',
       has_function_privilege('authenticated', 'public.post_question(uuid, text)', 'EXECUTE')::text
union all
select 'trigger de modération', count(*)::text from pg_trigger where tgname = 'questions_moderate';

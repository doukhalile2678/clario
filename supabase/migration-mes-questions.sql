-- =====================================================================
--  Clario AI — « Mes questions » (côté étudiant)
--  À coller dans Supabase > SQL Editor APRÈS migration-moderation.sql.
--  Peut être relancé sans risque.
-- =====================================================================

-- Renvoie UNIQUEMENT les questions de l'utilisateur connecté dans cette salle.
-- user_id sert au filtre mais n'est jamais renvoyé. Questions masquées exclues.
-- reactions = { "👍": 3, "💡": 1 } (total par emoji)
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
             group by r.emoji
           ) x
         ), '{}'::jsonb)
  from public.questions q
  join public.sessions s on s.id = q.session_id
  where q.room_id = p_room_id
    and auth.uid() is not null
    and q.user_id = auth.uid()
    and q.hidden_at is null
  order by q.created_at desc
  limit 500;
$$;

revoke execute on function public.get_my_questions(uuid) from public, anon;
grant  execute on function public.get_my_questions(uuid) to authenticated;

notify pgrst, 'reload schema';

-- Vérification : la fonction existe et ne renvoie pas de colonne user_id (attendu : true, false)
select exists (select 1 from pg_proc where proname = 'get_my_questions') as fonction_creee,
       exists (
         select 1 from pg_proc p
         where p.proname = 'get_my_questions' and 'user_id' = any (p.proargnames)
       ) as expose_user_id;

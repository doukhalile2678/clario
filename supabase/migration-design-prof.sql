-- =====================================================================
--  Clario AI — design prof : « pic de X % de perdus » par séance
--  À coller dans Supabase > SQL Editor APRÈS migration-mes-questions.sql.
--  Peut être relancé sans risque.
-- =====================================================================

-- Pic du pourcentage d'étudiants perdus pendant la séance (0 à 100)
alter table public.sessions
  add column if not exists peak_lost_pct smallint not null default 0
  check (peak_lost_pct between 0 and 100);

-- L'écran prof l'enregistre quand le pourcentage dépasse la valeur déjà enregistrée.
-- Seul le prof de la salle, et seulement pendant la séance. Ne fait jamais baisser le pic.
create or replace function public.record_peak_lost(p_session_id uuid, p_pct integer)
returns smallint
language plpgsql security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_peak    smallint;
begin
  select room_id into v_room_id from public.sessions where id = p_session_id;
  if v_room_id is null or not public.is_room_prof(v_room_id) then
    raise exception 'Seul le prof de la salle peut enregistrer le pic.';
  end if;

  update public.sessions
     set peak_lost_pct = greatest(peak_lost_pct, least(100, greatest(0, p_pct)))
   where id = p_session_id
     and ended_at is null
  returning peak_lost_pct into v_peak;

  return v_peak;
end;
$$;

revoke execute on function public.record_peak_lost(uuid, integer) from public, anon;
grant  execute on function public.record_peak_lost(uuid, integer) to authenticated;

notify pgrst, 'reload schema';

-- Vérification (attendu : true, true)
select exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'sessions' and column_name = 'peak_lost_pct'
       ) as colonne_peak,
       exists (select 1 from pg_proc where proname = 'record_peak_lost') as fonction_peak;

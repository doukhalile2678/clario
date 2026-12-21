import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { logStatus } from './realtime.js'

/**
 * Séances d'une salle (la plus récente d'abord) et séance en cours (ouverte, en direct ou en pause :
 * paused_at rempli = en pause, voir migration-pause.sql ; auto_end_at = fin automatique prévue,
 * voir migration-duree-seance.sql).
 * Realtime sur sessions = simple signal de relecture ; relecture de secours régulière.
 */
export default function useRoomSessions(roomId, pollMs = 20000) {
  const [sessions, setSessions] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    const query = (columns) => supabase
      .from('sessions')
      .select(columns)
      .eq('room_id', roomId)
      .order('started_at', { ascending: false })
    let { data, error } = await query('id, room_id, started_at, ended_at, peak_lost_pct, subject, paused_at, resumed_at, auto_end_at')
    // migration-duree-seance.sql pas encore collée : on relit sans la fin prévue
    if (error && /auto_end_at/.test(error.message)) {
      ({ data, error } = await query('id, room_id, started_at, ended_at, peak_lost_pct, subject, paused_at, resumed_at'))
    }
    // migration-pause.sql pas encore collée : on relit sans la pause
    if (error && /paused_at|resumed_at/.test(error.message)) {
      ({ data, error } = await query('id, room_id, started_at, ended_at, peak_lost_pct, subject'))
    }
    // migration-sujet.sql pas encore collée : on relit sans le sujet du jour
    if (error && /subject/.test(error.message)) {
      ({ data, error } = await query('id, room_id, started_at, ended_at, peak_lost_pct'))
    }
    // migration-design-prof.sql pas encore collée : on relit sans le pic
    if (error && /peak_lost_pct/.test(error.message)) {
      ({ data, error } = await query('id, room_id, started_at, ended_at'))
    }
    if (error) {
      setError(`Impossible de lire les séances : ${error.message}`)
      return
    }
    setSessions(data ?? [])
    setError('')
    setLoaded(true)
  }, [roomId])

  useEffect(() => {
    reload()
    const channel = supabase
      .channel(`sessions-${roomId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `room_id=eq.${roomId}` },
        () => reload())
      .subscribe(logStatus(`séances (${roomId.slice(0, 8)})`))
    const timer = pollMs ? setInterval(reload, pollMs) : null
    return () => {
      if (timer) clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [roomId, pollMs, reload])

  const current = sessions.find((s) => !s.ended_at) ?? null
  return { sessions, current, loaded, error, reload }
}

/** « Mardi 9 décembre 2026 · 14:05 » */
export function formatSessionDate(iso) {
  const d = new Date(iso)
  const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`
}

/** « 9 déc. 2026 » */
export function formatShortDate(iso) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

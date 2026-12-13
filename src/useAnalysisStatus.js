import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'

/** Heure locale, remise à jour toutes les `ms` millisecondes. */
export function useNow(ms) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}

/** « 2 h 05 », « 40 min », « moins d'une minute ». */
export function formatLeft(ms) {
  const min = Math.ceil(ms / 60000)
  if (min <= 1) return 'moins d’une minute'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const rest = min % 60
  return rest ? `${h} h ${String(rest).padStart(2, '0')}` : `${h} h`
}

/** Salle d'essai dont la durée est écoulée (colonnes is_trial, trial_expires_at de rooms). */
export const trialExpired = (room, now = Date.now()) =>
  !!room?.is_trial && !!room.trial_expires_at && new Date(room.trial_expires_at).getTime() <= now

/**
 * Analyses IA d'une salle, d'après le serveur (get_analysis_status) : délai avant la prochaine
 * analyse, analyses restantes (aujourd'hui, ou de l'essai), fin de l'essai.
 * L'heure du serveur sert de référence : une horloge locale fausse ne change pas le compte à rebours.
 */
export default function useAnalysisStatus(roomId) {
  const [status, setStatus] = useState(null)
  const offset = useRef(0) // heure du serveur - heure locale (ms)
  const [waitUntil, setWaitUntil] = useState(0) // heure locale de la prochaine analyse possible
  const [now, setNow] = useState(() => Date.now())

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_analysis_status', { p_room_id: roomId })
    if (error || !data) return
    offset.current = new Date(data.now).getTime() - Date.now()
    setStatus(data)
    if (data.next_at) {
      const next = new Date(data.next_at).getTime() - offset.current
      setWaitUntil((w) => Math.max(w, next))
    }
  }, [roomId])

  useEffect(() => { refresh() }, [refresh])

  /** Délai imposé par une réponse du serveur (en secondes) : remplace le délai en cours. */
  const delay = useCallback((seconds) => {
    setWaitUntil(Date.now() + Math.max(0, seconds) * 1000)
  }, [])

  // Une seconde pendant un compte à rebours, sinon toutes les 30 s (fin de l'essai)
  const waiting = waitUntil > now
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), waiting ? 1000 : 30000)
    return () => clearInterval(timer)
  }, [waiting])

  const expiresAt = status?.trial_expires_at ? new Date(status.trial_expires_at).getTime() - offset.current : null
  return {
    status,
    refresh,
    delay,
    waitSeconds: waiting ? Math.ceil((waitUntil - now) / 1000) : 0,
    trialLeftMs: expiresAt === null ? null : Math.max(0, expiresAt - now),
    expired: !!status?.trial_expired || (expiresAt !== null && expiresAt <= now),
  }
}

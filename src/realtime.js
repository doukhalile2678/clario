// =====================================================================
//  Outils Realtime partagés
// =====================================================================
import { useCallback, useEffect, useRef } from 'react'
import { supabase } from './supabase.js'

/**
 * Callback de .subscribe() qui affiche l'état du canal dans la console, en développement uniquement.
 * onStatus (facultatif) reçoit aussi l'état.
 */
export function logStatus(label, onStatus) {
  return (status, err) => {
    if (import.meta.env.DEV) {
      const log = status === 'SUBSCRIBED' ? console.info : console.warn
      log(`[Realtime] ${label} → ${status}`, err ?? '')
    }
    onStatus?.(status, err)
  }
}

/**
 * Signal « relis les données » diffusé à toute la salle (Realtime Broadcast).
 * Le prof l'envoie juste après une action (masquer, ✓, démarrer/terminer la séance,
 * réactions de la salle) :
 * les étudiants relisent tout de suite, même quand la ligne modifiée ne leur est plus
 * visible (question masquée) et donc qu'aucun événement de la base ne leur parvient.
 * Le message ne contient aucune donnée : seulement ce qu'il faut relire.
 */
export function useRoomNudges(roomId, onNudge) {
  const channelRef = useRef(null)
  const callback = useRef(onNudge)
  callback.current = onNudge

  useEffect(() => {
    const channel = supabase
      .channel(`room-nudge-${roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'refresh' }, ({ payload }) => callback.current?.(payload?.what ?? 'all'))
      .subscribe(logStatus(`signaux de relecture (${roomId.slice(0, 8)})`))
    channelRef.current = channel
    return () => {
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [roomId])

  // what : 'questions' | 'sessions' | 'room' (réglages des réactions) | 'all'
  return useCallback((what = 'all') => {
    channelRef.current?.send({ type: 'broadcast', event: 'refresh', payload: { what } })
  }, [])
}

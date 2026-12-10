// =====================================================================
//  Présence réelle (Supabase Realtime Presence) : un canal par salle
//  Un étudiant est « présent » tant que la page de la salle est ouverte pendant une séance.
// =====================================================================
import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { logStatus } from './realtime.js'

const topic = (roomId) => `presence-room-${roomId}`

/** Étudiant : se signale présent tant que `active` est vrai (séance en cours, page ouverte). */
export function useStudentPresence(roomId, active) {
  useEffect(() => {
    if (!active) return
    let channel = null
    let cancelled = false
    let subscribed = false
    const track = () => channel?.track({ role: 'student', since: new Date().toISOString() })
    const untrack = () => channel?.untrack()

    // Page fermée, quittée ou mise en arrière-plan : on disparaît tout de suite du compteur
    const onPageHide = () => untrack()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') untrack()
      else if (subscribed) track()
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)

    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      // Clé = identifiant anonyme : plusieurs onglets du même étudiant comptent pour un
      const key = data.session?.user?.id ?? `anon-${Math.random().toString(36).slice(2)}`
      channel = supabase.channel(topic(roomId), { config: { presence: { key } } })
      channel.subscribe(logStatus('présence étudiant', (status) => {
        subscribed = status === 'SUBSCRIBED'
        if (subscribed && document.visibilityState !== 'hidden') track()
      }))
    })

    return () => {
      cancelled = true
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
      if (channel) {
        channel.untrack()
        supabase.removeChannel(channel)
      }
    }
  }, [roomId, active])
}

/**
 * Prof : nombre d'étudiants présents.
 * available = false tant que la présence n'a pas répondu, ou si elle est indisponible.
 */
export function useRoomPresence(roomId) {
  const [count, setCount] = useState(0)
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    const channel = supabase.channel(topic(roomId), {
      config: { presence: { key: `prof-${Math.random().toString(36).slice(2)}` } },
    })
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState()
        const students = Object.values(state).filter((metas) => metas.some((m) => m.role === 'student'))
        setCount(students.length)
        setAvailable(true)
      })
      .subscribe(logStatus('présence (écran prof)', (status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setAvailable(false)
      }))
    return () => { supabase.removeChannel(channel) }
  }, [roomId])

  return { count, available }
}

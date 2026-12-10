import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { logStatus } from './realtime.js'

export const EMOJIS = ['👍', '🤯', '🔥', '💡']

// [{question_id, emoji, total, is_mine}] -> { [question_id]: { [emoji]: { total, mine } } }
function toReactionMap(rows) {
  const map = {}
  for (const r of rows ?? []) {
    if (!map[r.question_id]) map[r.question_id] = {}
    map[r.question_id][r.emoji] = { total: Number(r.total), mine: !!r.is_mine }
  }
  return map
}

/**
 * Lit les questions et les réactions d'une salle.
 * Realtime sert UNIQUEMENT de signal « quelque chose a changé » : on relit
 * alors la base, sans jamais utiliser le contenu des messages.
 */
export default function useRoomQuestions(roomId, pollMs) {
  const [questions, setQuestions] = useState([])
  const [reactions, setReactions] = useState({})
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false) // première lecture réussie
  const running = useRef(false)
  const queued = useRef(false)
  const pending = useRef(0) // réactions en cours d'envoi : ne pas écraser l'affichage optimiste

  const reload = useCallback(async () => {
    if (running.current) { queued.current = true; return }
    running.current = true
    try {
      const [q, r] = await Promise.all([
        supabase
          .from('questions')
          .select('id, room_id, session_id, texte, created_at, answered_at, hidden_at')
          .eq('room_id', roomId)
          .order('created_at', { ascending: true }),
        supabase.rpc('get_room_reactions', { p_room_id: roomId }),
      ])
      if (q.error) throw q.error
      if (r.error) throw r.error
      setQuestions(q.data ?? [])
      if (pending.current === 0) setReactions(toReactionMap(r.data))
      setError('')
      setLoaded(true)
    } catch (err) {
      setError(`Impossible de lire les questions : ${err?.message || 'problème de connexion'}`)
    } finally {
      running.current = false
      if (queued.current) { queued.current = false; reload() }
    }
  }, [roomId])

  useEffect(() => {
    reload()
    const channel = supabase
      .channel(`questions-${roomId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',
        // INSERT, UPDATE (answered_at, hidden_at) et DELETE, filtrés sur la salle
        { event: '*', schema: 'public', table: 'questions', filter: `room_id=eq.${roomId}` },
        () => reload())
      .on('postgres_changes',
        // reactions n'a pas de colonne room_id : pas de filtre possible, on relit à chaque événement
        { event: '*', schema: 'public', table: 'reactions' },
        () => reload())
      .subscribe(logStatus(`questions + réactions (${roomId.slice(0, 8)})`))
    const timer = pollMs ? setInterval(reload, pollMs) : null
    return () => {
      if (timer) clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [roomId, pollMs, reload])

  return { questions, reactions, setReactions, loaded, error, reload, pending }
}

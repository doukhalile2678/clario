import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'

/**
 * Mes questions dans cette salle (fonction SQL get_my_questions : jamais de user_id).
 * signature : change quand les questions de la salle changent (nouvelle question, ✓…) → relecture.
 * onAnswered(question) : appelé quand le prof vient de marquer une de MES questions comme traitée.
 */
export default function useMyQuestions(roomId, signature, onAnswered) {
  const [mine, setMine] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const known = useRef(null) // { [id]: traitée ? } ; null = premier chargement
  const callback = useRef(onAnswered)
  callback.current = onAnswered

  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_my_questions', { p_room_id: roomId })
    if (error) {
      setError(`Impossible de charger tes questions : ${error.message}`)
      return
    }
    setError('')
    const list = data ?? []
    if (known.current) {
      const fresh = list.find((q) => q.answered_at && known.current[q.id] === false)
      if (fresh) callback.current?.(fresh)
    }
    known.current = Object.fromEntries(list.map((q) => [q.id, !!q.answered_at]))
    setMine(list)
    setLoaded(true)
  }, [roomId])

  useEffect(() => { reload() }, [reload, signature])

  return { mine, loaded, error, reload }
}

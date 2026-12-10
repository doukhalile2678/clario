import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { EMOJIS } from './useRoomQuestions.js'

const LONG_PRESS_MS = 500

// data = résultat de useRoomQuestions(roomId), partagé avec l'onglet Historique
export default function StudentQuestions({ roomId, sessionId, data }) {
  const { questions: roomQuestions, reactions, setReactions, error, reload, pending } = data
  // Onglet « Aujourd'hui » : uniquement les questions de la séance en cours
  const questions = useMemo(
    () => roomQuestions.filter((q) => q.session_id === sessionId),
    [roomQuestions, sessionId])
  const [texte, setTexte] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [openId, setOpenId] = useState(null)

  // Fermer la barre d'emojis en touchant ailleurs
  useEffect(() => {
    if (!openId) return
    function onDown(e) {
      if (!e.target.closest('.emoji-bar, .react-btn')) setOpenId(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [openId])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(t)
  }, [notice])

  async function send(e) {
    e.preventDefault()
    const clean = texte.trim()
    if (!clean) return
    setSending(true)
    const { error } = await supabase.from('questions').insert({ room_id: roomId, texte: clean })
    setSending(false)
    if (error) return setNotice(`Question non envoyée : ${error.message}`)
    setTexte('')
    reload()
  }

  // Uniquement via set_reaction ; affichage optimiste annulé en cas de refus
  async function react(questionId, emoji) {
    setOpenId(null)
    navigator.vibrate?.(12) // petite vibration, pas de son côté étudiant
    const before = reactions[questionId] ?? {}
    const next = {}
    for (const [k, v] of Object.entries(before)) next[k] = { ...v }
    const mine = Object.keys(before).find((k) => before[k].mine)
    if (mine) {
      next[mine] = { total: next[mine].total - 1, mine: false }
      if (next[mine].total <= 0) delete next[mine]
    }
    if (mine !== emoji) next[emoji] = { total: (next[emoji]?.total ?? 0) + 1, mine: true }

    pending.current += 1
    setReactions((m) => ({ ...m, [questionId]: next }))
    const { error } = await supabase.rpc('set_reaction', { p_question_id: questionId, p_emoji: emoji })
    pending.current -= 1
    if (error) {
      setReactions((m) => ({ ...m, [questionId]: before }))
      setNotice(`Réaction refusée : ${error.message}`)
    }
    reload()
  }

  return (
    <section className="student-questions">
      <form className="ask-form" onSubmit={send}>
        <input
          value={texte}
          maxLength={500}
          placeholder="Pose ta question (anonyme)"
          onChange={(e) => setTexte(e.target.value)}
        />
        <button type="submit" disabled={sending || !texte.trim()}>Envoyer</button>
      </form>

      {notice && <p className="toast">{notice}</p>}
      {error && <p className="error-banner">{error}</p>}

      {questions.length === 0 ? (
        <p className="discreet">Aucune question pour l'instant.</p>
      ) : (
        <ul className="q-list">
          {[...questions].reverse().map((q) => (
            <QuestionItem
              key={q.id}
              question={q}
              counts={reactions[q.id]}
              open={openId === q.id}
              onOpen={() => setOpenId(q.id)}
              onToggle={() => setOpenId((id) => (id === q.id ? null : q.id))}
              onPick={(emoji) => react(q.id, emoji)}
            />
          ))}
        </ul>
      )}
      <p className="discreet">Astuce : appui long (ou clic droit) sur une question pour réagir.</p>
    </section>
  )
}

function QuestionItem({ question, counts, open, onOpen, onToggle, onPick }) {
  const timer = useRef(null)
  const start = useRef(null)

  function cancel() {
    clearTimeout(timer.current)
    timer.current = null
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.target.closest('.emoji-bar, .react-btn, .chip')) return
    start.current = { x: e.clientX, y: e.clientY }
    cancel()
    timer.current = setTimeout(() => {
      timer.current = null
      navigator.vibrate?.(15)
      onOpen()
    }, LONG_PRESS_MS)
  }

  function onPointerMove(e) {
    if (!timer.current || !start.current) return
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel()
  }

  const chips = EMOJIS.filter((e) => counts?.[e]?.total > 0)

  return (
    <li
      className={`q-item${open ? ' pressed' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => { e.preventDefault(); onOpen() }}
    >
      {open && (
        <div className="emoji-bar" role="menu">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              draggable={false}
              className={counts?.[e]?.mine ? 'mine' : ''}
              onClick={() => onPick(e)}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      {question.answered_at && <span className="badge done">✓ Traitée</span>}
      <p className="q-text">{question.texte}</p>
      <div className="q-footer">
        <div className="chips">
          {chips.map((e) => (
            <button
              key={e}
              type="button"
              draggable={false}
              className={`chip${counts[e].mine ? ' mine' : ''}`}
              onClick={() => onPick(e)}
            >
              {e} <span key={counts[e].total} className="pop">{counts[e].total}</span>
            </button>
          ))}
        </div>
        <button type="button" className="react-btn" draggable={false} onClick={onToggle} aria-label="Réagir">😊+</button>
      </div>
    </li>
  )
}

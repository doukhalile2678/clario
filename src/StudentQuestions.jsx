import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase.js'
import { EMOJIS } from './useRoomQuestions.js'
import { haptic, playSound } from './studentFeedback.js'

const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 10      // px : au-delà, ce n'est plus un appui long
const CLOSE_MS = 200           // fermeture douce de la barre et du voile
const FLY_MS = 560             // saut + vol de l'emoji jusqu'au compteur
const BAR_W = 280              // largeur de la barre d'emojis
const BAR_H = 92               // hauteur approximative (pour choisir au-dessus / en dessous)
const LABELS = { '👍': 'Moi aussi', '🤯': 'Perdu', '🔥': 'Exam', '💡': 'Presque' }

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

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
  // Barre de réactions ouverte : { id, x, y, rect, dragging } ; closing = fermeture en cours
  const [menu, setMenu] = useState(null)
  const [closing, setClosing] = useState(false)
  const [hover, setHover] = useState(null)
  const [fly, setFly] = useState(null) // { emoji, from, to, removing, stamp }
  const closeTimer = useRef(null)
  const itemRefs = useRef(new Map())

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  async function send(e) {
    e.preventDefault()
    const clean = texte.trim()
    if (!clean) return
    // Synchrone, avant tout await : vibration + petit « envol »
    haptic('send')
    playSound('send')
    setSending(true)
    const { error } = await supabase.from('questions').insert({ room_id: roomId, texte: clean })
    setSending(false)
    if (error) return setNotice(`Question non envoyée : ${error.message}`)
    setTexte('')
    reload()
  }

  // Uniquement via set_reaction ; affichage optimiste annulé en cas de refus
  async function react(questionId, emoji) {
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

  // Vibration + « tic » : posée (hauteur selon l'emoji) ou retirée (plus grave)
  function reactFeedback(questionId, emoji) {
    const removing = !!reactions[questionId]?.[emoji]?.mine
    if (!removing) haptic('react')
    playSound(removing ? 'unreact' : 'react', emoji)
  }

  // ---------- Ouverture / fermeture de la barre ----------
  function openMenu(id, x, y, dragging) {
    const el = itemRefs.current.get(id)
    if (!el) return
    clearTimeout(closeTimer.current)
    setClosing(false)
    setHover(null)
    setMenu({ id, x, y, rect: el.getBoundingClientRect(), dragging })
  }

  function closeMenu() {
    if (!menu || closing) return
    setHover(null)
    if (reducedMotion()) {
      setMenu(null)
      return
    }
    setClosing(true)
    closeTimer.current = setTimeout(() => {
      setMenu(null)
      setClosing(false)
    }, CLOSE_MS)
  }

  // Choix d'un emoji : saut + vol jusqu'au compteur (ou rétrécissement si c'est un retrait)
  function pick(emoji, sourceEl) {
    if (!menu) return
    const questionId = menu.id
    const counts = reactions[questionId] ?? {}
    const removing = !!counts[emoji]?.mine
    reactFeedback(questionId, emoji) // synchrone : dans le clic / le lever du doigt
    closeMenu()

    const from = sourceEl?.getBoundingClientRect()
    const item = itemRefs.current.get(questionId)
    const target = item?.querySelector(`[data-chip="${emoji}"]`) ?? item?.querySelector('.chips')
    const to = target?.getBoundingClientRect()
    if (!from || !to || reducedMotion()) {
      react(questionId, emoji)
      return
    }
    const stamp = Date.now()
    setFly({ emoji, from, to, removing, stamp })
    // Le compteur change (et fait « pop ») à l'arrivée de l'emoji
    setTimeout(() => {
      react(questionId, emoji)
      setFly((f) => (f?.stamp === stamp ? null : f))
    }, removing ? 260 : FLY_MS)
  }

  // Glisser le doigt sur la barre sans le lever, puis lever sur un emoji (comme WhatsApp)
  useEffect(() => {
    if (!menu?.dragging || closing) return
    const emojiAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-emoji]')
    function onMove(e) {
      const btn = emojiAt(e)
      setHover(btn ? btn.dataset.emoji : null)
    }
    function onUp(e) {
      const btn = emojiAt(e)
      setMenu((m) => (m ? { ...m, dragging: false } : m))
      if (btn) pick(btn.dataset.emoji, btn)
      else setHover(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  })

  const menuQuestion = menu ? questions.find((q) => q.id === menu.id) : null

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

      {/* Messages en position fixe : aucun décalage de la page */}
      {(notice || error) && createPortal(
        <div className="st-toasts" role="status" aria-live="polite">
          {notice && <p className="st-toast">{notice}</p>}
          {error && <p className="st-toast is-error">{error}</p>}
        </div>,
        document.body,
      )}

      {questions.length === 0 ? (
        <p className="discreet">Aucune question pour l'instant.</p>
      ) : (
        <ul className="q-list">
          {[...questions].reverse().map((q) => (
            <QuestionItem
              key={q.id}
              question={q}
              counts={reactions[q.id]}
              lifted={menu?.id === q.id && !closing}
              menuOpen={!!menu}
              itemRef={(el) => {
                if (el) itemRefs.current.set(q.id, el)
                else itemRefs.current.delete(q.id)
              }}
              onLongPress={(x, y, dragging) => openMenu(q.id, x, y, dragging)}
              onToggle={(x, y) => (menu?.id === q.id ? closeMenu() : openMenu(q.id, x, y, false))}
              onChip={(emoji) => { reactFeedback(q.id, emoji); react(q.id, emoji) }}
            />
          ))}
        </ul>
      )}
      <p className="discreet">Astuce : appui long (ou clic droit) sur une question pour réagir.</p>

      {menu && menuQuestion && createPortal(
        <ReactionLayer
          menu={menu}
          closing={closing}
          hover={hover}
          counts={reactions[menu.id]}
          onHover={setHover}
          onPick={pick}
          onClose={closeMenu}
        />,
        document.body,
      )}
      {fly && createPortal(<FlyingEmoji key={fly.stamp} fly={fly} />, document.body)}
    </section>
  )
}

// ---------- Voile + barre d'emojis (au-dessus de tout, sauf la bulle soulevée) ----------
function ReactionLayer({ menu, closing, hover, counts, onHover, onPick, onClose }) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const { rect, x } = menu
  const above = rect.top - BAR_H - 12 >= 8
  const top = above ? rect.top - BAR_H - 10 : Math.min(rect.bottom + 10, vh - BAR_H - 8)
  const left = Math.min(Math.max(x - BAR_W / 2, 8), Math.max(8, vw - BAR_W - 8))
  const originX = Math.min(Math.max(x - left, 24), BAR_W - 24)

  return (
    <>
      <div
        className={`react-veil${closing ? ' closing' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`react-bar${above ? ' above' : ' below'}${closing ? ' closing' : ''}`}
        role="menu"
        aria-label="Réagir à la question"
        style={{ top, left, width: BAR_W, transformOrigin: `${originX}px ${above ? '100%' : '0%'}` }}
        onPointerLeave={() => !menu.dragging && onHover(null)}
      >
        {EMOJIS.map((e, i) => (
          <button
            key={e}
            type="button"
            role="menuitem"
            data-emoji={e}
            draggable={false}
            className={`react-opt${counts?.[e]?.mine ? ' mine' : ''}${hover === e ? ' hover' : ''}`}
            style={{ '--i': i }}
            onPointerEnter={() => onHover(e)}
            onClick={(ev) => onPick(e, ev.currentTarget)}
          >
            <span className="react-glyph">{e}</span>
            <span className="react-label">{LABELS[e]}</span>
          </button>
        ))}
      </div>
    </>
  )
}

// ---------- L'emoji choisi : petit saut puis vol jusqu'au compteur ----------
function FlyingEmoji({ fly }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el?.animate) return
    const { from, to, removing } = fly
    if (removing) {
      el.animate(
        [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.3 }, { transform: 'scale(0)', opacity: 0 }],
        { duration: 260, easing: 'ease-in', fill: 'forwards' })
      return
    }
    const dx = to.left + 14 - (from.left + from.width / 2)
    const dy = to.top + to.height / 2 - (from.top + from.height / 2)
    el.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: 'translate(0, -22px) scale(1.25)', opacity: 1, offset: 0.25 },
        { transform: `translate(${dx}px, ${dy}px) scale(.55)`, opacity: 0.9, offset: 0.92 },
        { transform: `translate(${dx}px, ${dy}px) scale(.5)`, opacity: 0 },
      ],
      { duration: FLY_MS, easing: 'cubic-bezier(.45, 0, .25, 1)', fill: 'forwards' })
  }, [fly])

  const { from } = fly
  return (
    <span
      ref={ref}
      className="emoji-fly"
      aria-hidden="true"
      style={{ left: from.left + from.width / 2, top: from.top + from.height / 2 }}
    >
      {fly.emoji}
    </span>
  )
}

// ---------- Une bulle de question ----------
function QuestionItem({ question, counts, lifted, menuOpen, itemRef, onLongPress, onToggle, onChip }) {
  const timer = useRef(null)
  const start = useRef(null)
  const elRef = useRef(null)
  const openRef = useRef(false)
  openRef.current = lifted
  const [pressing, setPressing] = useState(false)

  function cancel() {
    clearTimeout(timer.current)
    timer.current = null
    setPressing(false)
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.target.closest('.react-btn, .chip')) return
    if (menuOpen) return
    start.current = { x: e.clientX, y: e.clientY }
    cancel()
    setPressing(true) // la bulle se comprime progressivement
    timer.current = setTimeout(() => {
      timer.current = null
      setPressing(false)
      haptic('longpress')
      onLongPress(start.current.x, start.current.y, true)
    }, LONG_PRESS_MS)
  }

  function onPointerMove(e) {
    if (!timer.current || !start.current) return
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_TOLERANCE) cancel()
  }

  // Barre ouverte : le doigt qui glisse ne doit pas faire défiler la page
  useEffect(() => {
    const el = elRef.current
    if (!el) return
    const block = (e) => { if (openRef.current && e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', block, { passive: false })
    return () => el.removeEventListener('touchmove', block)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  const chips = EMOJIS.filter((e) => counts?.[e]?.total > 0)

  return (
    <li
      ref={(el) => { elRef.current = el; itemRef(el) }}
      className={`q-item${pressing ? ' pressing' : ''}${lifted ? ' lifted' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => { if (timer.current) cancel() }}
      onPointerLeave={() => { if (timer.current) cancel() }}
      onPointerCancel={() => { if (timer.current) cancel() }}
      onContextMenu={(e) => { e.preventDefault(); if (!menuOpen) onLongPress(e.clientX, e.clientY, false) }}
    >
      {question.answered_at && <span className="badge done">✓ Traitée</span>}
      <p className="q-text">{question.texte}</p>
      <div className="q-footer">
        <div className="chips">
          {chips.map((e) => (
            <button
              key={e}
              type="button"
              draggable={false}
              data-chip={e}
              className={`chip${counts[e].mine ? ' mine' : ''}`}
              aria-label={`${e} ${counts[e].total} : ${counts[e].mine ? 'retirer ma réaction' : 'réagir aussi'}`}
              onClick={() => onChip(e)}
            >
              {e} <span key={counts[e].total} className="pop">{counts[e].total}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="react-btn"
          draggable={false}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            onToggle(r.left + r.width / 2, r.top)
          }}
          aria-label="Réagir"
        >
          😊+
        </button>
      </div>
    </li>
  )
}

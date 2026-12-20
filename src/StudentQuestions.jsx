import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { supabase } from './supabase.js'
import { DEFAULT_SETTINGS, presentIds, reactionText, wordOf } from './reactions.js'
import { haptic } from './studentFeedback.js'

const LONG_PRESS_MS = 400
const MOVE_TOLERANCE = 10      // px : au-delà, ce n'est plus un appui long
const CLOSE_MS = 200           // fermeture douce de la barre et du voile
const FLY_MS = 560             // saut + vol de l'emoji jusqu'au compteur
const OPT_W = 64               // largeur d'une réaction (emoji + mot) dans la barre
const BAR_H = 92               // hauteur de la barre d'emojis (pour choisir au-dessus / en dessous)
const MAX_CHARS = 500          // même limite que la base (questions.texte)
const COUNT_FROM = 400         // compteur affiché seulement près de la limite
const MAX_LINES = 5            // le champ grandit jusqu'à 5 lignes, puis défile
const WORD_ROW_H = 54          // une ligne de la barre en mots (2 mots par ligne)
const REJECTED_NOTICE = 'Ta question n’a pas été publiée : reformule-la sans propos blessants.'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
// Téléphones peu puissants : voile sombre seul, sans flou
const LITE = typeof navigator !== 'undefined'
  && ((navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2))

/** Taille de la barre : n réactions en emojis (une ligne) ou en mots (2 par ligne). */
function barSize(n, words, vw) {
  if (words) {
    const cols = n > 2 ? 2 : n
    return { width: Math.min(vw - 16, cols === 1 ? 180 : 300), height: Math.ceil(n / cols) * WORD_ROW_H + 18, cols }
  }
  return { width: Math.min(vw - 16, n * OPT_W + 16), height: BAR_H, cols: n }
}

// data = résultat de useRoomQuestions(roomId), partagé avec l'onglet Historique.
// settings = réglages de la salle (réactions proposées, emojis ou mots) ; onRefused : le
// serveur a refusé une réaction plus proposée (les réglages sont alors relus).
// onTyping(true | false) : champ de question actif sur téléphone (le clavier est ouvert).
// hideErrors : hors ligne, la carte « Connexion perdue » suffit (pas de message d'erreur en plus).
export default function StudentQuestions({ roomId, sessionId, data, settings = DEFAULT_SETTINGS, onRefused, paused = false, onTyping, hideErrors = false }) {
  const words = settings.labels === 'mot'
  const { questions: roomQuestions, reactions, setReactions, error, reload, pending } = data
  // Onglet « Aujourd'hui » : uniquement les questions de la séance en cours
  const questions = useMemo(
    () => roomQuestions.filter((q) => q.session_id === sessionId),
    [roomQuestions, sessionId])
  const [texte, setTexte] = useState('')
  const fieldRef = useRef(null)
  const placeholder = usePlaceholder()
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  // Barre de réactions ouverte : { id, x, y, rect, dragging } ; closing = fermeture en cours
  const [menu, setMenu] = useState(null)
  const [closing, setClosing] = useState(false)
  // Position de la barre, calculée dès le début de l'appui (la barre reste montée, cachée)
  const [place, setPlace] = useState(null) // { id, x, rect }
  const placeRef = useRef(null)
  const [armed, setArmed] = useState(false) // appui en cours : calque du voile préparé
  const [hover, setHover] = useState(null)
  const [fly, setFly] = useState(null) // { emoji, from, to, removing, stamp }
  const closeTimer = useRef(null)
  const itemRefs = useRef(new Map())
  const layer = useRef({ bar: null, veil: null }) // barre + voile, toujours montés

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // Le champ grandit avec le texte (1 à MAX_LINES lignes), puis défile ; il reste en vue
  useLayoutEffect(() => {
    const el = fieldRef.current
    if (!el) return
    const css = getComputedStyle(el)
    const line = parseFloat(css.lineHeight) || 22
    const frame = parseFloat(css.paddingTop) + parseFloat(css.paddingBottom) + parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth)
    const max = Math.ceil(line * MAX_LINES + frame)
    const before = el.offsetHeight
    el.style.height = 'auto'
    const next = Math.min(el.scrollHeight + parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth), max)
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight + parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth) > max ? 'auto' : 'hidden'
    el.classList.toggle('is-multiline', next > line + frame + 2)
    if (next !== before && document.activeElement === el) el.scrollIntoView({ block: 'nearest' })
  }, [texte])

  async function send(e) {
    e?.preventDefault()
    const clean = texte.trim()
    if (!clean) return
    // Synchrone, avant tout await : vibration + petit « envol »
    haptic('send')
    setSending(true)
    // Seul moyen d'envoyer : la base vérifie la question avant qu'elle soit visible
    const { data: status, error } = await supabase.rpc('post_question', { p_room_id: roomId, p_texte: clean })
    setSending(false)
    if (error) return setNotice(`Question non envoyée : ${error.message}`)
    // Refusée par le filtre : le texte reste dans le champ pour être reformulé
    if (status === 'rejected') return setNotice(REJECTED_NOTICE)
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
      if (/pas proposée/.test(error.message)) {
        // Le prof vient de changer la liste : on relit les réactions proposées
        setNotice('Le prof vient de changer les réactions : choisis-en une autre.')
        onRefused?.()
      } else {
        setNotice(`Réaction refusée : ${error.message}`)
      }
    }
    reload()
  }

  // Vibration quand une réaction est posée (rien au retrait)
  function reactFeedback(questionId, emoji) {
    const removing = !!reactions[questionId]?.[emoji]?.mine
    if (!removing) haptic('react')
  }

  // ---------- Ouverture / fermeture de la barre ----------
  // Début de l'appui : on place la barre (toujours cachée) pour n'avoir plus qu'à l'afficher
  function prepareMenu(id, x) {
    const el = itemRefs.current.get(id)
    if (!el || menu) return
    const p = { id, x, rect: el.getBoundingClientRect() }
    placeRef.current = p // lu par le minuteur de l'appui long (closure plus ancienne)
    setPlace(p)
    setArmed(true)
  }

  function unprepareMenu() {
    if (!menu) setArmed(false)
  }

  // instant = appui long reconnu : la barre, déjà montée et placée, est affichée
  // directement (sans attendre le rendu React, qui suit en arrière-plan)
  function openMenu(id, x, y, dragging, instant = false) {
    const el = itemRefs.current.get(id)
    if (!el) return
    clearTimeout(closeTimer.current)
    const prepared = instant && placeRef.current?.id === id
    const show = () => {
      setClosing(false)
      setHover(null)
      setArmed(false)
      if (!prepared) {
        placeRef.current = { id, x, rect: el.getBoundingClientRect() }
        setPlace(placeRef.current)
      }
      setMenu({ id, x, y, dragging })
    }
    if (!instant) return show()
    const { bar, veil } = layer.current
    if (prepared && bar && veil) {
      // Mêmes valeurs que celles que React écrira ensuite : aucun conflit
      veil.dataset.state = 'open'
      bar.dataset.state = 'open'
      bar.inert = false
      bar.setAttribute('aria-hidden', 'false')
      el.classList.remove('pressing')
      el.classList.add('lifted')
      haptic('longpress') // vibration / « tic » au moment exact où la barre apparaît
      startTransition(show)
    } else {
      flushSync(show)
      haptic('longpress')
    }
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
    // Pas encore de réaction : le bouton « 😊 + » est à droite du texte, l'emoji y atterrit
    const target = item?.querySelector(`[data-chip="${emoji}"]`) ?? item?.querySelector('.chips:not(:empty), .react-btn')
    const to = target?.getBoundingClientRect()
    // En mots : pas de vol (le compteur change directement)
    if (!from || !to || reducedMotion() || words) {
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
      {!paused && <form className="ask-form" onSubmit={send}>
        <textarea
          ref={fieldRef}
          rows={1}
          value={texte}
          maxLength={MAX_CHARS}
          enterKeyHint="send"
          aria-label="Ta question"
          aria-describedby={texte.length >= COUNT_FROM ? 'ask-count' : undefined}
          placeholder={placeholder}
          // Une question tient sur une « ligne » : les retours à la ligne collés deviennent des espaces
          onChange={(e) => setTexte(e.target.value.replace(/\r?\n/g, ' '))}
          // Entrée envoie (jamais de retour à la ligne) ; pas pendant la saisie d'un accent ou d'un caractère composé
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (!sending && texte.trim()) send()
          }}
          onFocus={(e) => {
            if (!window.matchMedia('(max-width: 760px)').matches) return
            onTyping?.(true)
            // Clavier en train de s'ouvrir : le champ reste en vue
            const el = e.currentTarget
            setTimeout(() => el.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }), 250)
          }}
          onBlur={(e) => {
            // Après le toucher (« Envoyer » ne doit pas bouger sous le doigt), sauf si le champ a repris le focus
            const el = e.currentTarget
            setTimeout(() => { if (document.activeElement !== el) onTyping?.(false) }, 300)
          }}
        />
        <button type="submit" disabled={sending || !texte.trim()}>Envoyer</button>
        {texte.length >= COUNT_FROM && (
          <p id="ask-count" className={`ask-count${texte.length >= MAX_CHARS ? ' is-max' : ''}`} aria-live="polite">
            {texte.length} / {MAX_CHARS}
          </p>
        )}
      </form>}

      {/* Messages en position fixe : aucun décalage de la page */}
      {(notice || (error && !hideErrors)) && createPortal(
        <div className="st-toasts" role="status" aria-live="polite">
          {notice && <p className="st-toast">{notice}</p>}
          {error && !hideErrors && <p className="st-toast is-error">{error}</p>}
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
              onPrepare={(x) => prepareMenu(q.id, x)}
              onUnprepare={unprepareMenu}
              onLongPress={(x, y, dragging, instant) => openMenu(q.id, x, y, dragging, instant)}
              onToggle={(x, y) => (menu?.id === q.id ? closeMenu() : openMenu(q.id, x, y, false))}
              onChip={(emoji) => { reactFeedback(q.id, emoji); react(q.id, emoji) }}
              choices={settings.choices}
              labels={settings.labels}
              readOnly={paused}
            />
          ))}
        </ul>
      )}

      {questions.length > 0 && createPortal(
        <ReactionLayer
          menu={menu && menuQuestion ? menu : null}
          place={place}
          armed={armed}
          layerRef={layer}
          closing={closing}
          hover={hover}
          counts={place ? reactions[place.id] : undefined}
          choices={settings.choices}
          words={words}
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
// Toujours montés (cachés : opacity 0 + pointer-events none). data-state :
// idle → ready (appui en cours, calque préparé) → open → closing
function ReactionLayer({ menu, place, armed, layerRef, closing, hover, counts, choices, words, onHover, onPick, onClose }) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const { width, height, cols } = barSize(choices.length, words, vw)
  let style = { top: 0, left: 0, width, '--cols': cols }
  let above = true
  if (place) {
    const { rect, x } = place
    above = rect.top - height - 12 >= 8
    const top = above ? rect.top - height - 10 : Math.min(rect.bottom + 10, vh - height - 8)
    const left = Math.min(Math.max(x - width / 2, 8), Math.max(8, vw - width - 8))
    const originX = Math.min(Math.max(x - left, 24), width - 24)
    style = { top, left, width, '--cols': cols, transformOrigin: `${originX}px ${above ? '100%' : '0%'}` }
  }
  const state = menu ? (closing ? 'closing' : 'open') : armed ? 'ready' : 'idle'
  const shown = state === 'open'

  return (
    <>
      <div
        ref={(el) => { layerRef.current.veil = el }}
        className={`react-veil${LITE ? ' lite' : ''}`}
        data-state={state}
        onClick={shown ? onClose : undefined}
        aria-hidden="true"
      />
      <div
        ref={(el) => { layerRef.current.bar = el }}
        className={`react-bar${above ? ' above' : ' below'}${words ? ' is-words' : ''}`}
        data-state={state}
        role="menu"
        aria-label="Réagir à la question"
        aria-hidden={!shown}
        inert={!shown}
        style={style}
        onPointerLeave={() => menu && !menu.dragging && onHover(null)}
      >
        {choices.map((e) => (
          <button
            key={e}
            type="button"
            role="menuitem"
            data-emoji={e}
            draggable={false}
            aria-label={wordOf(e)}
            className={`react-opt${counts?.[e]?.mine ? ' mine' : ''}${hover === e ? ' hover' : ''}`}
            onPointerEnter={() => onHover(e)}
            onClick={(ev) => onPick(e, ev.currentTarget)}
          >
            {!words && <span className="react-glyph" aria-hidden="true">{e}</span>}
            <span className="react-label">{wordOf(e)}</span>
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
// readOnly : séance en pause, la base refuse les réactions ; on garde les compteurs, sans pouvoir réagir
function QuestionItem({ question, counts, lifted, menuOpen, itemRef, onPrepare, onUnprepare, onLongPress, onToggle, onChip, choices, labels, readOnly = false }) {
  const timer = useRef(null)
  const start = useRef(null)
  const elRef = useRef(null)
  const openRef = useRef(false)
  openRef.current = lifted
  const [pressing, setPressing] = useState(false)

  function cancel() {
    if (timer.current) onUnprepare()
    clearTimeout(timer.current)
    timer.current = null
    setPressing(false)
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.target.closest('.react-btn, .chip')) return
    if (menuOpen || readOnly) return
    start.current = { x: e.clientX, y: e.clientY }
    cancel()
    setPressing(true) // la bulle se comprime progressivement
    onPrepare(e.clientX) // la barre (cachée) se place déjà au bon endroit
    timer.current = setTimeout(() => {
      timer.current = null
      onLongPress(start.current.x, start.current.y, true, true)
      startTransition(() => setPressing(false))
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

  // Toutes les réactions reçues restent affichées (elles comptent) ; une réaction que le prof
  // ne propose plus ne peut pas être ajoutée, seulement retirée par son auteur
  const chips = presentIds(counts)
  // Aucune réaction : « 😊 + » sur la même ligne que le texte (liste plus compacte)
  const compact = chips.length === 0 && !readOnly

  return (
    <li
      ref={(el) => { elRef.current = el; itemRef(el) }}
      className={`q-item${compact ? ' is-compact' : ''}${pressing ? ' pressing' : ''}${lifted ? ' lifted' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => { if (timer.current) cancel() }}
      onPointerLeave={() => { if (timer.current) cancel() }}
      onPointerCancel={() => { if (timer.current) cancel() }}
      onContextMenu={(e) => { if (readOnly) return; e.preventDefault(); if (!menuOpen) onLongPress(e.clientX, e.clientY, false) }}
    >
      {question.answered_at && <span className="badge done">✓ Répondue</span>}
      <p className="q-text">{question.texte}</p>
      {(chips.length > 0 || !readOnly) && <div className="q-footer">
        <div className={`chips${labels === 'mot' ? ' is-words' : ''}`}>
          {chips.map((e) => (
            <button
              key={e}
              type="button"
              draggable={false}
              data-chip={e}
              className={`chip${counts[e].mine ? ' mine' : ''}`}
              aria-label={`${wordOf(e)} ${counts[e].total} : ${counts[e].mine ? 'retirer ma réaction' : choices.includes(e) ? 'réagir aussi' : 'réaction plus proposée'}`}
              disabled={readOnly || (!counts[e].mine && !choices.includes(e))}
              onClick={() => onChip(e)}
            >
              {reactionText(e, labels)} <span key={counts[e].total} className="pop">{counts[e].total}</span>
            </button>
          ))}
        </div>
        {!readOnly && <button
          type="button"
          className="react-btn"
          draggable={false}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            onToggle(r.left + r.width / 2, r.top)
          }}
          aria-label="Réagir à cette question"
        >
          {labels === 'mot' ? 'Réagir' : '😊 +'}
        </button>}
      </div>}
    </li>
  )
}

/** Texte d'aide du champ : la version la plus longue qui tient (« Pose ta question (anonyme) »…). */
function usePlaceholder() {
  const pick = () => {
    const w = typeof window === 'undefined' ? 400 : window.innerWidth
    return w >= 375 ? 'Pose ta question (anonyme)' : w >= 340 ? 'Ta question (anonyme)' : 'Question anonyme'
  }
  const [text, setText] = useState(pick)
  useEffect(() => {
    const onResize = () => setText(pick())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return text
}

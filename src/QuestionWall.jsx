import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from 'framer-motion'
import { presentIds, reactionText, scoreOf } from './reactions.js'
import { MAX_REVEAL_STAGGER } from './analysisTiming.js'
import { canLead, leadIdOf, wallGroupOf } from './themeUtils.js'

const STEP_MS = 250          // une marche (échange avec la question juste au-dessus)
const MAX_CLIMB_MS = 2500    // une montée complète dure au plus 2,5 s
const LAYOUT_SPRING = { type: 'spring', stiffness: 400, damping: 35 }
const LIFT = 1.03            // la carte qui monte est légèrement soulevée
const FLASH_MS = 1200        // flash de lueur vert citron
const DOWN_MS = 1500         // « ↓ » sur la question dépassée
const RISE_MS = 3000         // badge « ↑ Monte au rang X »
const LONG_PRESS_MS = 550     // appui long (téléphone) : ouvre le petit menu de la carte
const BURST_MS = 900         // couronne + particules quand une question devient première
const PARTICLES = Array.from({ length: 12 }, (_, i) => ({
  angle: Math.round((360 / 12) * i + (i % 2 ? 9 : -6)),
  dist: 46 + ((i * 17) % 30),
}))

const sameOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

/**
 * De l'ordre affiché vers l'ordre réel : les questions retirées disparaissent, les nouvelles
 * sont placées directement (base) ; puis la suite d'échanges entre voisins (tri par insertion)
 * qui fait monter chaque question marche par marche jusqu'à son rang.
 */
function planClimb(display, target) {
  const keep = new Set(target)
  const base = display.filter((id) => keep.has(id))
  for (const id of target) {
    if (!base.includes(id)) base.splice(Math.min(target.indexOf(id), base.length), 0, id)
  }
  const work = [...base]
  const steps = []
  for (let i = 0; i < target.length; i++) {
    let j = work.indexOf(target[i])
    while (j > i) {
      ;[work[j - 1], work[j]] = [work[j], work[j - 1]]
      steps.push({ order: [...work], climber: work[j - 1], passed: work[j] })
      j--
    }
  }
  return { base, steps }
}

/**
 * offTopicIds : questions classées « Hors sujet » : elles quittent le mur (elles vivent dans la
 * ligne « Hors sujet » des thèmes) ; le titre garde le total réel (« 24 questions · 1 hors sujet »).
 * filterIds : seules ces questions sont affichées (filtre du bloc Thèmes),
 * avec la pastille « Filtre : filterLabel × » (onClearFilter).
 * screen (réglage de la salle) : 'animees' (compteurs qui sautent, couronne et gerbe de la
 * 1re question), 'discretes' (compteurs fixes, « 1 » et « Priorité »), 'masquees' (aucune
 * réaction ni marque de la 1re question). labels : réactions en 'emoji' ou en 'mot'.
 * Le classement (score des réactions) est le même dans tous les cas.
 */
export default function QuestionWall({
  questions, reactions, action, scanning = false, revealing = false, tags, onRankChange, onToggleAnswered, onHide,
  offTopicIds = null, filterIds = null, filterLabel = '', onClearFilter,
  screen = 'animees', labels = 'emoji',
}) {
  const reduce = useReducedMotion()

  // Tri réel par groupe (wallGroupOf : dans le sujet ou pas encore analysées, Organisation,
  // Hors sujet, répondues), puis score décroissant, la plus ancienne devant à égalité.
  // Masquées et hors sujet restent hors du mur (elles vivent dans le bloc Thèmes).
  const isOff = (q) => !!offTopicIds?.has(q.id) || tags?.[q.id]?.kind === 'hors_sujet'
  const visible = questions.filter((q) => !q.hidden_at)
  const offCount = visible.filter(isOff).length
  const all = useMemo(() =>
    questions
      .filter((q) => !q.hidden_at && !offTopicIds?.has(q.id) && tags?.[q.id]?.kind !== 'hors_sujet')
      .map((q) => ({ ...q, counts: reactions[q.id] ?? {}, score: scoreOf(reactions[q.id]) }))
      .sort((a, b) => wallGroupOf(a, tags) - wallGroupOf(b, tags)
        || b.score - a.score || new Date(a.created_at) - new Date(b.created_at)),
  [questions, reactions, offTopicIds, tags])
  const ranked = useMemo(() => (filterIds ? all.filter((q) => filterIds.has(q.id)) : all), [all, filterIds])
  const byId = useMemo(() => new Map(ranked.map((q) => [q.id, q])), [ranked])

  // Ordre AFFICHÉ, distinct de l'ordre réel : il le rejoint marche par marche
  const [order, setOrder] = useState(() => ranked.map((q) => q.id))
  const [settled, setSettled] = useState(0) // fin d'une montée : relance la comparaison
  const climbingRef = useRef(false)
  const shownScore = useRef(new Map(ranked.map((q) => [q.id, q.score])))

  const [climber, setClimber] = useState(null)   // id de la carte qui monte (soulevée)
  const [flash, setFlash] = useState(null)       // { id, stamp } : lueur vert citron 1,2 s
  const [passed, setPassed] = useState({})       // id -> stamp : carte dépassée (fléchit, « ↓ »)
  const [rising, setRising] = useState({})       // id -> { rank, stamp } : badge « ↑ Monte au rang X »
  const [burst, setBurst] = useState(null)       // { id, stamp } : vient de devenir première
  const timers = useRef([])
  const rankCallback = useRef(onRankChange)
  rankCallback.current = onRankChange

  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))

  function markPassed(id) {
    const stamp = Date.now() + Math.random()
    setPassed((p) => ({ ...p, [id]: stamp }))
    later(() => setPassed((p) => {
      if (p[id] !== stamp) return p
      const copy = { ...p }
      delete copy[id]
      return copy
    }), DOWN_MS)
  }

  function arrive(climbs, finalOrder) {
    if (!climbs.size) return
    const stamp = Date.now()
    const ups = {}
    for (const id of climbs.keys()) ups[id] = { rank: finalOrder.indexOf(id) + 1, stamp }
    setRising((r) => ({ ...r, ...ups }))
    later(() => setRising((r) => {
      const copy = { ...r }
      for (const id of Object.keys(ups)) if (copy[id]?.stamp === stamp) delete copy[id]
      return copy
    }), RISE_MS)
    // Devient première : couronne qui tombe, particules, double pulsation, accord
    const leader = finalOrder.find((id) => canLead(byId.get(id), tags))
    if (leader && ups[leader]) {
      setBurst({ id: leader, stamp })
      rankCallback.current?.('first')
      later(() => setBurst((b) => (b?.stamp === stamp ? null : b)), BURST_MS)
    }
  }

  // Quand l'ordre réel change : montée en cascade (les changements suivants attendent la fin)
  useEffect(() => {
    if (climbingRef.current) return
    const target = ranked.map((q) => q.id)
    if (sameOrder(order, target)) {
      shownScore.current = new Map(ranked.map((q) => [q.id, q.score]))
      return
    }
    const { base, steps } = planClimb(order, target)
    // Ne « grimpent » que les questions qui ont gagné des points (nouvelles réactions)
    const earned = new Set(steps
      .map((st) => st.climber)
      .filter((id) => !byId.get(id)?.answered_at && (byId.get(id)?.score ?? 0) > (shownScore.current.get(id) ?? 0)))
    const climbs = new Map() // id -> nombre de marches
    for (const st of steps) if (earned.has(st.climber)) climbs.set(st.climber, (climbs.get(st.climber) ?? 0) + 1)
    shownScore.current = new Map(ranked.map((q) => [q.id, q.score]))

    if (reduce || earned.size === 0) {
      // Pas de montée à jouer (ou mouvements réduits) : nouvel ordre direct, badges seulement
      setOrder(target)
      if (earned.size && reduce) rankCallback.current?.('rise')
      arrive(climbs, target)
      return
    }

    climbingRef.current = true
    if (!sameOrder(base, order)) setOrder(base)
    const per = Math.min(STEP_MS, MAX_CLIMB_MS / steps.length)
    const climbed = new Map()
    steps.forEach((st, k) => {
      later(() => {
        const lifted = earned.has(st.climber)
        const count = climbed.get(st.climber) ?? 0
        climbed.set(st.climber, count + 1)
        if (lifted) {
          setClimber(st.climber)
          if (count === 0) {
            const stamp = Date.now()
            setFlash({ id: st.climber, stamp })
            later(() => setFlash((f) => (f?.stamp === stamp ? null : f)), FLASH_MS)
          }
          markPassed(st.passed)
          rankCallback.current?.('step', count)
        }
        setOrder(st.order) // framer-motion fait glisser chaque marche
      }, k * per)
    })
    later(() => {
      setClimber(null)
      climbingRef.current = false
      arrive(climbs, steps[steps.length - 1].order)
      setSettled((x) => x + 1)
    }, steps.length * per + 80)
  }, [ranked, order, settled, reduce])

  const shown = order.map((id) => byId.get(id)).filter(Boolean)
  // Mise en avant (« Priorité », couronne) : 1re question dans le sujet ou pas encore analysée
  const leadId = leadIdOf(shown, tags)
  const n = visible.length // total réel, hors sujet compris

  return (
    <section className={`wall${scanning ? ' is-scanning' : ''}`}>
      <div className="wall-head">
        <h3 className="wall-title">
          {n} question{n > 1 ? 's' : ''}
          {offCount > 0 && <span className="wall-title-off"> · {offCount} hors sujet</span>}
        </h3>
        {filterIds && (
          <button
            type="button"
            className="filter-chip"
            onClick={onClearFilter}
            title="Afficher toutes les questions"
            aria-label={`Filtre : ${filterLabel}. Retirer le filtre`}
          >
            Filtre : <bdi>{filterLabel}</bdi> <span aria-hidden="true">×</span>
          </button>
        )}
        {action}
      </div>
      {n === 0 ? (
        <p className="wall-empty">Les questions des étudiants apparaîtront ici.</p>
      ) : ranked.length === 0 ? (
        <p className="wall-empty">{filterIds ? 'Aucune question dans ce filtre pour l’instant.' : 'Toutes les questions sont hors sujet.'}</p>
      ) : (
        <ol className={`wall-list${revealing ? ' revealing' : ''}`}>
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((q, i) => (
              <WallCard
                key={q.id}
                q={q}
                index={i}
                lead={q.id === leadId}
                reduce={reduce}
                tag={tags?.[q.id]}
                lifted={climber === q.id}
                flashing={flash?.id === q.id}
                passedStamp={passed[q.id]}
                rise={rising[q.id]}
                burst={burst?.id === q.id ? burst : null}
                onToggleAnswered={onToggleAnswered}
                onHide={onHide}
                screen={screen}
                labels={labels}
              />
            ))}
          </AnimatePresence>
        </ol>
      )}
      {scanning && (
        <div className="scan-overlay">
          <div className="scan-beam" />
          <div className="scan-pill">✦ L'IA lit les {n} question{n > 1 ? 's' : ''}…</div>
        </div>
      )}
    </section>
  )
}

// ---------- Une carte du mur (motion : glisse vers sa place, jamais de saut) ----------
function WallCard({ q, index, lead, reduce, tag, lifted, flashing: flashIn, passedStamp: passedIn, rise: riseIn, burst, onToggleAnswered, onHide, screen, labels, ref }) {
  // Masquées : la carte change de place sans signal (ni « Monte au rang », ni ↓, ni éclair)
  const calm = screen === 'masquees'
  const rise = calm ? null : riseIn
  const passedStamp = calm ? null : passedIn
  const flashing = calm ? false : flashIn
  const scale = useMotionValue(1)
  const answered = !!q.answered_at
  const animated = screen === 'animees'
  const marked = lead && screen !== 'masquees' // « Priorité » (et couronne si animées)
  const bursting = lead && animated && !!burst

  // Petit menu de la carte (« Masquer aux étudiants ») : bouton ⋯, clic droit ou appui long
  const menu = useCardMenu(!!onHide)

  // Soulevée pendant toute la montée
  useEffect(() => {
    if (reduce) { scale.set(1); return undefined }
    const ctrl = animate(scale, lifted ? LIFT : 1, { type: 'spring', stiffness: 500, damping: 30 })
    return () => ctrl.stop()
  }, [lifted, reduce, scale])

  // Dépassée : léger fléchissement (0,98 puis retour)
  useEffect(() => {
    if (!passedStamp || reduce || lifted) return undefined
    const ctrl = animate(scale, [1, 0.98, 1], { duration: 0.4, ease: 'easeInOut' })
    return () => ctrl.stop()
  }, [passedStamp, reduce, lifted, scale])

  const className = [
    'wall-item',
    marked && 'first',
    rise && 'rising',
    answered && 'answered',
    lifted && 'climbing',
    flashing && 'flash',
    passedStamp && 'overtaken',
  ].filter(Boolean).join(' ')

  return (
    <motion.li
      ref={ref}
      layout={reduce ? false : 'position'}
      initial={reduce ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.25 } }}
      transition={{ layout: LAYOUT_SPRING, opacity: { duration: 0.3 }, y: { duration: 0.35, ease: 'easeOut' } }}
      style={{ scale, zIndex: lifted ? 5 : passedStamp ? 1 : 2, '--i': Math.min(index, MAX_REVEAL_STAGGER) }}
      className={className}
      {...menu.triggers}
    >
      <div className="wall-rank">
        {answered ? null : lead && animated ? (
          <span key={bursting ? burst.stamp : 'crown'} className={`crown${bursting ? ' crown-drop' : ''}`}>👑</span>
        ) : (
          <span className="rank-clip"><span key={index + 1} className="rank-roll">{index + 1}</span></span>
        )}
        <span className="wall-down" aria-hidden="true">↓</span>
      </div>
      {bursting && (
        <span key={burst.stamp} className="lead-fx" aria-hidden="true">
          <span className="lead-pulse" />
          <span className="lead-burst">
            {PARTICLES.map((p, k) => (
              <i key={k} style={{ '--a': `${p.angle}deg`, '--d': `${p.dist}px` }} />
            ))}
          </span>
        </span>
      )}
      <div className="wall-body">
        <div className="wall-badges">
          {marked && <span className="badge prio">Priorité</span>}
          {answered && <span className="badge done">✓ Répondue</span>}
          {rise && <span key={rise.stamp} className="badge up">↑ Monte au rang {rise.rank}</span>}
        </div>
        <p className="wall-text">{q.texte}</p>
        <div className="wall-foot">
          <div className={`chips${labels === 'mot' ? ' is-words' : ''}`}>
            {screen !== 'masquees' && presentIds(q.counts).map((e) => (
              <span key={e} className="chip">
                {reactionText(e, labels)}{' '}
                {animated
                  ? <span key={q.counts[e].total} className="pop">{q.counts[e].total}</span>
                  : <span className="count">{q.counts[e].total}</span>}
              </span>
            ))}
          </div>
          {tag && <span className="wall-theme"><bdi>{tag.label}</bdi></span>}
        </div>
      </div>
      {(onHide || onToggleAnswered) && (
        <div className="wall-acts">
          {onToggleAnswered && (
            <button
              type="button"
              className={`answer-btn${answered ? ' on' : ''}${lead ? ' is-lead' : ''}`}
              onClick={() => onToggleAnswered(q)}
              title={answered ? 'Retirer « Répondue »' : 'Marquer comme répondue'}
              aria-pressed={answered}
            >
              {answered ? '✓ Répondue' : 'Répondu'}
            </button>
          )}
          {onHide && (
            <span className="card-menu-anchor" ref={menu.anchorRef}>
              <button
                type="button"
                className="card-more"
                onClick={menu.toggle}
                aria-label="Plus d’actions sur cette question"
                title="Plus d’actions"
                aria-expanded={menu.open}
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
              </button>
              {menu.open && (
                <span className="card-menu" role="menu">
                  <button type="button" role="menuitem" className="menu-item" onClick={() => { menu.close(); onHide(q) }}>
                    Masquer aux étudiants
                    <small>À retrouver dans Actions de séance</small>
                  </button>
                </span>
              )}
            </span>
          )}
        </div>
      )}
    </motion.li>
  )
}

/**
 * Petit menu d'une carte : bouton ⋯, clic droit (ordinateur) ou appui long (téléphone).
 * Se ferme au clic à l'extérieur ou avec Échap (le focus revient au bouton ⋯).
 */
function useCardMenu(enabled) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef(null)
  const press = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!anchorRef.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      anchorRef.current?.querySelector('.card-more')?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    anchorRef.current?.querySelector('.card-menu button')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  useEffect(() => () => clearTimeout(press.current), [])

  const cancel = () => clearTimeout(press.current)
  const isControl = (e) => !!e.target.closest?.('button, a, input')
  const triggers = enabled
    ? {
        onContextMenu: (e) => {
          if (isControl(e)) return
          e.preventDefault()
          setOpen(true)
        },
        onPointerDown: (e) => {
          if (e.pointerType !== 'touch' || isControl(e)) return
          cancel()
          press.current = setTimeout(() => setOpen(true), LONG_PRESS_MS)
        },
        onPointerUp: cancel,
        onPointerCancel: cancel,
        onPointerLeave: cancel,
        onPointerMove: (e) => { if (e.pointerType === 'touch' && (Math.abs(e.movementX) > 6 || Math.abs(e.movementY) > 6)) cancel() },
      }
    : {}
  return { open, anchorRef, triggers, toggle: () => setOpen((o) => !o), close: () => setOpen(false) }
}

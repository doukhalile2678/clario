import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EMOJIS } from './useRoomQuestions.js'
import { MAX_REVEAL_STAGGER } from './analysisTiming.js'

const STEP_MS = 250          // un échange entre voisins
const MAX_CLIMB_MS = 2500    // une montée complète dure au plus 2,5 s
const BASE_MS = 450          // déplacements simples (nouvelle question, question traitée…)
const STEP_EASE = 'cubic-bezier(.3, 1.15, .5, 1)' // léger rebond à chaque marche
const LIFT = 1.04            // la question qui grimpe reste soulevée
const DOWN_MS = 1500         // « ↓ » sur la question dépassée
const RISE_MS = 3000         // badge « ↑ Dépasse X questions »
const BURST_MS = 900         // couronne + particules quand une question passe première
const PARTICLES = Array.from({ length: 12 }, (_, i) => ({
  angle: Math.round((360 / 12) * i + (i % 2 ? 9 : -6)),
  dist: 46 + ((i * 17) % 30),
}))

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const sameOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

function scoreOf(counts) {
  let score = 0
  for (const [emoji, v] of Object.entries(counts ?? {})) score += v.total * (emoji === '🤯' ? 2 : 1)
  return score
}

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

export default function QuestionWall({ questions, reactions, action, scanning, revealing, tags, onRankChange, onToggleAnswered, onHide }) {
  const ranked = useMemo(() =>
    questions
      .map((q) => ({ ...q, counts: reactions[q.id] ?? {}, score: scoreOf(reactions[q.id]) }))
      // Les questions traitées descendent en bas du mur
      .sort((a, b) => (a.answered_at ? 1 : 0) - (b.answered_at ? 1 : 0)
        || b.score - a.score || new Date(a.created_at) - new Date(b.created_at)),
  [questions, reactions])
  const byId = useMemo(() => new Map(ranked.map((q) => [q.id, q])), [ranked])

  // Ordre AFFICHÉ, distinct de l'ordre réel : il le rejoint marche par marche
  const [order, setOrder] = useState(() => ranked.map((q) => q.id))
  const [settled, setSettled] = useState(0) // fin d'une montée : relance la comparaison
  const climbing = useRef(false)
  const shownScore = useRef(new Map(ranked.map((q) => [q.id, q.score])))
  const stepInfo = useRef(null) // { climber, passed, lifted, firstStep, dur } pendant un échange

  const nodes = useRef(new Map())
  const tops = useRef(new Map())
  const [rising, setRising] = useState({}) // id -> { passed, stamp }
  const [burst, setBurst] = useState(null) // { id, stamp } : question qui vient de passer première
  const moveTimers = useRef(new Map())
  const timers = useRef([])
  const rankCallback = useRef(onRankChange)
  rankCallback.current = onRankChange

  useEffect(() => () => {
    timers.current.forEach(clearTimeout)
    moveTimers.current.forEach(clearTimeout)
  }, [])

  // Marque une carte (data-move="up" | "down"), sans re-rendu React
  function markMove(id, move, ms) {
    const el = nodes.current.get(id)
    if (!el) return
    clearTimeout(moveTimers.current.get(id))
    el.dataset.move = move
    if (ms) moveTimers.current.set(id, setTimeout(() => { if (el.dataset.move === move) delete el.dataset.move }, ms))
  }
  function unmark(id) {
    const el = nodes.current.get(id)
    clearTimeout(moveTimers.current.get(id))
    if (el) delete el.dataset.move
  }

  function arrive(climbs, finalOrder) {
    const stamp = Date.now()
    const ups = {}
    for (const [id, passed] of climbs) ups[id] = { passed, stamp }
    if (!Object.keys(ups).length) return
    setRising((r) => ({ ...r, ...ups }))
    timers.current.push(setTimeout(() => {
      setRising((r) => {
        const copy = { ...r }
        for (const id of Object.keys(ups)) if (copy[id]?.stamp === stamp) delete copy[id]
        return copy
      })
    }, RISE_MS))
    // Arrivée en tête : couronne qui tombe, particules, bordure qui pulse
    const leader = finalOrder.find((id) => !byId.get(id)?.answered_at)
    if (leader && ups[leader]) {
      setBurst({ id: leader, stamp })
      rankCallback.current?.('first')
      timers.current.push(setTimeout(() => setBurst((b) => (b?.stamp === stamp ? null : b)), BURST_MS))
    }
  }

  // Quand l'ordre réel change : montée en cascade (les changements suivants attendent la fin)
  useEffect(() => {
    if (climbing.current) return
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
    const climbs = new Map() // id -> nombre de questions dépassées
    for (const st of steps) if (earned.has(st.climber)) climbs.set(st.climber, (climbs.get(st.climber) ?? 0) + 1)
    shownScore.current = new Map(ranked.map((q) => [q.id, q.score]))

    if (reducedMotion() || earned.size === 0) {
      // Pas de montée à jouer (ou mouvements réduits) : nouvel ordre direct, badges seulement
      stepInfo.current = { dur: BASE_MS }
      setOrder(target)
      if (earned.size && reducedMotion()) rankCallback.current?.('rise')
      arrive(climbs, target)
      return
    }

    climbing.current = true
    stepInfo.current = { dur: BASE_MS }
    if (!sameOrder(base, order)) setOrder(base)
    const per = Math.min(STEP_MS, MAX_CLIMB_MS / steps.length)
    const climbed = new Map()
    steps.forEach((st, k) => {
      timers.current.push(setTimeout(() => {
        const lifted = earned.has(st.climber)
        const count = climbed.get(st.climber) ?? 0
        climbed.set(st.climber, count + 1)
        stepInfo.current = { ...st, lifted, firstStep: count === 0, dur: per }
        setOrder(st.order)
        if (lifted) rankCallback.current?.('step', count)
      }, k * per))
    })
    timers.current.push(setTimeout(() => {
      for (const id of earned) unmark(id)
      stepInfo.current = null
      climbing.current = false
      arrive(climbs, steps[steps.length - 1].order)
      setSettled((x) => x + 1)
    }, steps.length * per + 60))
  }, [ranked, order, settled])

  // FLIP (Web Animations, uniquement transform) à chaque changement de l'ordre affiché
  useLayoutEffect(() => {
    const info = stepInfo.current
    const reduce = reducedMotion()
    for (const [id, el] of nodes.current) {
      const newTop = el.offsetTop
      const oldTop = tops.current.get(id)
      tops.current.set(id, newTop)
      const isClimber = info?.climber === id && info.lifted
      const isPassed = info?.passed === id && info.lifted
      if (isClimber) markMove(id, 'up') // reste soulevée jusqu'à l'arrivée
      if (isPassed) markMove(id, 'down', DOWN_MS)
      if (reduce || oldTop === undefined || oldTop === newTop || !el.animate) continue
      const dy = oldTop - newTop
      const frames = isClimber
        ? [
            { transform: `translateY(${dy}px) scale(${info.firstStep ? 1 : LIFT})` },
            { transform: `translateY(0) scale(${LIFT})` },
          ]
        : isPassed
          ? [
              { transform: `translateY(${dy}px) scale(1)` },
              { transform: `translateY(${Math.round(dy * 0.4)}px) scale(.98)`, offset: 0.5 },
              { transform: 'translateY(0) scale(1)' },
            ]
          : [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }]
      el.getAnimations?.().forEach((a) => { if (a.id === 'flip') a.cancel() })
      const anim = el.animate(frames, { duration: info?.dur ?? BASE_MS, easing: STEP_EASE })
      anim.id = 'flip'
    }
  }, [order])

  const shown = order.map((id) => byId.get(id)).filter(Boolean)
  const n = questions.length

  return (
    <section className={`wall${scanning ? ' is-scanning' : ''}`}>
      <div className="wall-head">
        <h3 className="wall-title">{n} question{n > 1 ? 's' : ''} reçue{n > 1 ? 's' : ''}</h3>
        {action}
      </div>
      {n === 0 ? (
        <p className="wall-empty">Les questions des étudiants apparaîtront ici.</p>
      ) : (
        <ol className={`wall-list${revealing ? ' revealing' : ''}`}>
          {shown.map((q, i) => {
            const rise = rising[q.id]
            const tag = tags?.[q.id]
            const answered = !!q.answered_at
            const lead = i === 0 && !answered
            const bursting = lead && burst?.id === q.id
            return (
              <li
                key={q.id}
                ref={(el) => {
                  if (el) nodes.current.set(q.id, el)
                  else { nodes.current.delete(q.id); tops.current.delete(q.id) }
                }}
                style={{ '--i': Math.min(i, MAX_REVEAL_STAGGER) }}
                className={`wall-item${lead ? ' first' : ''}${rise ? ' rising' : ''}${tag?.offTopic ? ' off-topic' : ''}${answered ? ' answered' : ''}`}
              >
                <div className="wall-rank">
                  {answered ? '✓' : lead ? (
                    <span key={bursting ? burst.stamp : 'crown'} className={`crown${bursting ? ' crown-drop' : ''}`}>👑</span>
                  ) : (
                    <span className="rank-clip"><span key={i + 1} className="rank-roll">{i + 1}</span></span>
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
                    {lead && <span className="badge prio">Priorité</span>}
                    {answered && <span className="badge done">✓ Traitée</span>}
                    {rise && (
                      <span key={rise.stamp} className="badge up">
                        ↑ Dépasse {rise.passed} question{rise.passed > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <p className="wall-text">{q.texte}</p>
                  <div className="wall-foot">
                    <div className="chips">
                      {EMOJIS.filter((e) => q.counts[e]?.total > 0).map((e) => (
                        <span key={e} className="chip">
                          {e} <span key={q.counts[e].total} className="pop">{q.counts[e].total}</span>
                        </span>
                      ))}
                    </div>
                    {tag && (
                      <span className="theme-tag" style={{ background: tag.color.bg, color: tag.color.fg }}>
                        ✓ {tag.label}
                      </span>
                    )}
                  </div>
                </div>
                {(onHide || onToggleAnswered) && (
                <div className="wall-acts">
                {onToggleAnswered && (
                  <button
                    type="button"
                    className={`answer-btn${answered ? ' on' : ''}`}
                    onClick={() => onToggleAnswered(q)}
                    title={answered ? 'Marquer comme non traitée' : 'Marquer comme traitée'}
                    aria-label={answered ? 'Marquer comme non traitée' : 'Marquer comme traitée'}
                    aria-pressed={answered}
                  >
                    ✓
                  </button>
                )}
                {onHide && (
                  <button
                    type="button"
                    className="hide-btn"
                    onClick={() => onHide(q)}
                    title="Masquer cette question aux étudiants"
                    aria-label="Masquer la question"
                  >
                    ⊘
                  </button>
                )}
                </div>
                )}
              </li>
            )
          })}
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

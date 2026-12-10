import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EMOJIS } from './useRoomQuestions.js'
import { MAX_REVEAL_STAGGER } from './analysisTiming.js'

const MOVE_MS = 800          // déplacement lors d'un dépassement
const MOVE_EASE = 'cubic-bezier(.34, 1.32, .5, 1)' // léger rebond
const DOWN_MS = 1500         // « ↓ » sur la question dépassée
const RISE_MS = 3000         // badge « ↑ Dépasse X questions »
const BURST_MS = 900         // couronne + particules quand une question passe première
const PARTICLES = Array.from({ length: 12 }, (_, i) => ({
  angle: Math.round((360 / 12) * i + (i % 2 ? 9 : -6)),
  dist: 46 + ((i * 17) % 30),
}))

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function scoreOf(counts) {
  let score = 0
  for (const [emoji, v] of Object.entries(counts ?? {})) score += v.total * (emoji === '🤯' ? 2 : 1)
  return score
}

export default function QuestionWall({ questions, reactions, action, scanning, revealing, tags, onRankChange, onToggleAnswered, onHide }) {
  const ranked = useMemo(() =>
    questions
      .map((q) => ({ ...q, counts: reactions[q.id] ?? {}, score: scoreOf(reactions[q.id]) }))
      // Les questions traitées descendent en bas du mur
      .sort((a, b) => (a.answered_at ? 1 : 0) - (b.answered_at ? 1 : 0)
        || b.score - a.score || new Date(a.created_at) - new Date(b.created_at)),
  [questions, reactions])

  const nodes = useRef(new Map())
  const tops = useRef(new Map())
  const prevRank = useRef(new Map())
  const prevScore = useRef(new Map())
  const [rising, setRising] = useState({}) // id -> { rank, passed, stamp }
  const [burst, setBurst] = useState(null) // { id, stamp } : question qui vient de passer première
  const layoutIdx = useRef(new Map())
  const layoutScore = useRef(new Map())
  const moveTimers = useRef(new Map())
  const timers = useRef([])
  const rankCallback = useRef(onRankChange)
  rankCallback.current = onRankChange

  useEffect(() => () => {
    timers.current.forEach(clearTimeout)
    moveTimers.current.forEach(clearTimeout)
  }, [])

  // Marque une carte pendant un temps donné (data-move="up" | "down"), sans re-rendu React
  function markMove(id, el, move, ms) {
    clearTimeout(moveTimers.current.get(id))
    el.dataset.move = move
    moveTimers.current.set(id, setTimeout(() => { delete el.dataset.move }, ms))
  }

  // FLIP (Web Animations, uniquement transform) : First → Last → Invert → Play.
  // Une question qui en dépasse d'autres se soulève et passe PAR-DESSUS ;
  // les questions dépassées reculent et s'assombrissent brièvement.
  useLayoutEffect(() => {
    const reduce = reducedMotion()
    const oldIdx = layoutIdx.current
    const oldScore = layoutScore.current
    const newIdx = new Map(ranked.map((q, i) => [q.id, i]))

    // Questions qui montent grâce à de nouvelles réactions
    const lifted = []
    for (const q of ranked) {
      const o = oldIdx.get(q.id)
      const n = newIdx.get(q.id)
      if (o !== undefined && n < o && !q.answered_at && q.score > (oldScore.get(q.id) ?? 0)) lifted.push({ id: q.id, o, n })
    }

    for (const [id, el] of nodes.current) {
      const newTop = el.offsetTop
      const oldTop = tops.current.get(id)
      const o = oldIdx.get(id)
      const n = newIdx.get(id)
      const q = ranked[n]
      let move = null
      if (lifted.some((l) => l.id === id)) move = 'up'
      else if (o !== undefined && n > o && !q?.answered_at && lifted.some((l) => l.o > o && l.n <= n)) move = 'down'

      if (!reduce && oldTop !== undefined && oldTop !== newTop && el.animate) {
        const dy = oldTop - newTop
        const frames = move === 'up'
          ? [
              { transform: `translateY(${dy}px) scale(1)` },
              { transform: `translateY(${Math.round(dy * 0.45)}px) scale(1.04)`, offset: 0.45 },
              { transform: 'translateY(0) scale(1)' },
            ]
          : move === 'down'
            ? [
                { transform: `translateY(${dy}px) scale(1)` },
                { transform: `translateY(${Math.round(dy * 0.5)}px) scale(.98)`, offset: 0.5 },
                { transform: 'translateY(0) scale(1)' },
              ]
            : [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }]
        el.getAnimations?.().forEach((a) => { if (a.id === 'flip') a.cancel() })
        const anim = el.animate(frames, { duration: MOVE_MS, easing: MOVE_EASE })
        anim.id = 'flip'
      }
      if (move === 'up') markMove(id, el, 'up', MOVE_MS)
      if (move === 'down') markMove(id, el, 'down', DOWN_MS)
      tops.current.set(id, newTop)
    }

    layoutIdx.current = newIdx
    layoutScore.current = new Map(ranked.map((q) => [q.id, q.score]))
  }, [ranked])

  // Détecter les questions qui montent grâce à de nouvelles réactions
  useEffect(() => {
    const ups = {}
    ranked.forEach((q, i) => {
      const before = prevRank.current.get(q.id)
      if (before !== undefined && i < before && q.score > (prevScore.current.get(q.id) ?? 0)) {
        ups[q.id] = { rank: i + 1, passed: before - i, stamp: Date.now() }
      }
    })
    prevRank.current = new Map(ranked.map((q, i) => [q.id, i]))
    prevScore.current = new Map(ranked.map((q) => [q.id, q.score]))
    const list = Object.values(ups)
    if (list.length === 0) return
    rankCallback.current?.(list.some((u) => u.rank === 1) ? 'first' : 'rise')
    setRising((r) => ({ ...r, ...ups }))
    // Nouvelle question en tête : couronne qui tombe, particules, bordure qui pulse
    const newFirst = Object.keys(ups).find((id) => ups[id].rank === 1)
    if (newFirst) {
      const stamp = ups[newFirst].stamp
      setBurst({ id: newFirst, stamp })
      timers.current.push(setTimeout(() => setBurst((b) => (b?.stamp === stamp ? null : b)), BURST_MS))
    }
    timers.current.push(setTimeout(() => {
      setRising((r) => {
        const copy = { ...r }
        for (const id of Object.keys(ups)) if (copy[id]?.stamp === ups[id].stamp) delete copy[id]
        return copy
      })
    }, RISE_MS))
  }, [ranked])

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
          {ranked.map((q, i) => {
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

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EMOJIS } from './useRoomQuestions.js'
import { MAX_REVEAL_STAGGER } from './analysisTiming.js'

const FLIP_MS = 600
const RISE_MS = 3000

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
  const [rising, setRising] = useState({}) // id -> { rank, stamp }
  const timers = useRef([])
  const rankCallback = useRef(onRankChange)
  rankCallback.current = onRankChange

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // FLIP : First (position mémorisée) → Last (nouvelle) → Invert → Play
  useLayoutEffect(() => {
    for (const [id, el] of nodes.current) {
      const newTop = el.offsetTop
      const oldTop = tops.current.get(id)
      if (oldTop !== undefined && oldTop !== newTop) {
        el.style.transition = 'none'
        el.style.transform = `translateY(${oldTop - newTop}px)`
        el.getBoundingClientRect() // force le recalcul avant de lancer la transition
        el.style.transition = `transform ${FLIP_MS}ms cubic-bezier(.2,.8,.2,1)`
        el.style.transform = ''
      }
      tops.current.set(id, newTop)
    }
  }, [ranked])

  // Détecter les questions qui montent grâce à de nouvelles réactions
  useEffect(() => {
    const ups = {}
    ranked.forEach((q, i) => {
      const before = prevRank.current.get(q.id)
      if (before !== undefined && i < before && q.score > (prevScore.current.get(q.id) ?? 0)) {
        ups[q.id] = { rank: i + 1, stamp: Date.now() }
      }
    })
    prevRank.current = new Map(ranked.map((q, i) => [q.id, i]))
    prevScore.current = new Map(ranked.map((q) => [q.id, q.score]))
    const list = Object.values(ups)
    if (list.length === 0) return
    rankCallback.current?.(list.some((u) => u.rank === 1) ? 'first' : 'rise')
    setRising((r) => ({ ...r, ...ups }))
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
                <div className="wall-rank">{answered ? '✓' : lead ? '👑' : i + 1}</div>
                <div className="wall-body">
                  <div className="wall-badges">
                    {lead && <span className="badge prio">Priorité</span>}
                    {answered && <span className="badge done">✓ Traitée</span>}
                    {rise && <span key={rise.stamp} className="badge up">↑ Monte au rang {rise.rank}</span>}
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

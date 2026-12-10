import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EMOJIS } from './useRoomQuestions.js'

const FLIP_MS = 600
const RISE_MS = 3000

function scoreOf(counts) {
  let score = 0
  for (const [emoji, v] of Object.entries(counts ?? {})) score += v.total * (emoji === '🤯' ? 2 : 1)
  return score
}

export default function QuestionWall({ questions, reactions, action }) {
  const ranked = useMemo(() =>
    questions
      .map((q) => ({ ...q, counts: reactions[q.id] ?? {}, score: scoreOf(reactions[q.id]) }))
      .sort((a, b) => b.score - a.score || new Date(a.created_at) - new Date(b.created_at)),
  [questions, reactions])

  const nodes = useRef(new Map())
  const tops = useRef(new Map())
  const prevRank = useRef(new Map())
  const prevScore = useRef(new Map())
  const [rising, setRising] = useState({}) // id -> { rank, stamp }
  const timers = useRef([])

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
    if (Object.keys(ups).length === 0) return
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
    <section className="wall">
      <div className="wall-head">
        <h3 className="wall-title">{n} question{n > 1 ? 's' : ''} reçue{n > 1 ? 's' : ''}</h3>
        {action}
      </div>
      {n === 0 ? (
        <p className="wall-empty">Les questions des étudiants apparaîtront ici.</p>
      ) : (
        <ol className="wall-list">
          {ranked.map((q, i) => {
            const rise = rising[q.id]
            return (
              <li
                key={q.id}
                ref={(el) => {
                  if (el) nodes.current.set(q.id, el)
                  else { nodes.current.delete(q.id); tops.current.delete(q.id) }
                }}
                className={`wall-item${i === 0 ? ' first' : ''}${rise ? ' rising' : ''}`}
              >
                <div className="wall-rank">{i === 0 ? '👑' : i + 1}</div>
                <div className="wall-body">
                  <div className="wall-badges">
                    {i === 0 && <span className="badge prio">Priorité</span>}
                    {rise && <span key={rise.stamp} className="badge up">↑ Monte au rang {rise.rank}</span>}
                  </div>
                  <p className="wall-text">{q.texte}</p>
                  <div className="chips">
                    {EMOJIS.filter((e) => q.counts[e]?.total > 0).map((e) => (
                      <span key={e} className="chip">
                        {e} <span key={q.counts[e].total} className="pop">{q.counts[e].total}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

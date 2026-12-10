import { useMemo } from 'react'
import { EMOJIS } from './useRoomQuestions.js'

const points = (emoji) => (emoji === '🤯' ? 2 : 1)

export default function ThemesPanel({ themes, reactions, analysing, onAnalyse }) {
  const ranked = useMemo(() =>
    themes
      .map((t) => {
        const totals = {}
        let reactionPoints = 0
        for (const qid of t.question_ids ?? []) {
          for (const [emoji, v] of Object.entries(reactions[qid] ?? {})) {
            totals[emoji] = (totals[emoji] ?? 0) + v.total
            reactionPoints += v.total * points(emoji)
          }
        }
        const count = t.question_ids?.length ?? 0
        return { ...t, count, totals, priority: count + reactionPoints }
      })
      .sort((a, b) => b.priority - a.priority),
  [themes, reactions])

  return (
    <aside className="themes">
      <div className="themes-head">
        <h3>Thèmes</h3>
        <button className="secondary small" onClick={onAnalyse} disabled={analysing}>
          {analysing ? 'Analyse…' : 'Relancer l’analyse'}
        </button>
      </div>
      <ol className="themes-list">
        {ranked.map((t, i) => {
          const detail = [
            `${t.count} question${t.count > 1 ? 's' : ''}`,
            ...EMOJIS.filter((e) => t.totals[e]).map((e) => `${t.totals[e]} ${e}`),
          ].join(' · ')
          return (
            <li key={t.id} className={`theme-card${i < 3 ? ` p${i + 1}` : ''}`}>
              <div className="theme-top">
                <strong>{t.titre}</strong>
                {i < 3 && <span className={`badge theme-prio p${i + 1}`}>Priorité {i + 1}</span>}
              </div>
              <p className="theme-detail">{detail}</p>
              {t.resume && <p className="theme-resume">{t.resume}</p>}
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

import { presentIds, reactionText } from './reactions.js'
import { rankThemes } from './themeUtils.js'
import { formatSessionDate } from './useRoomSessions.js'

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/**
 * Séances terminées, chacune dépliable : ses questions (avec « ✓ Répondue ») et, si fournis, ses thèmes.
 * openAll : toutes les séances dépliées ; openFirst : seulement la plus récente (vue étudiant).
 */
export default function SessionHistory({ sessions, questions, reactions, themes = null, openAll = false, openFirst = false, emptyText, labels = 'emoji' }) {
  // Une séance terminée sans aucune question n'est pas listée
  const past = sessions.filter((s) => s.ended_at && questions.some((q) => q.session_id === s.id))
  if (past.length === 0) return <p className="discreet">{emptyText}</p>

  return (
    <div className="history">
      {past.map((s, index) => {
        const qs = questions.filter((q) => q.session_id === s.id)
        const done = qs.filter((q) => q.answered_at).length
        const sessionThemes = themes ? rankThemes(themes.filter((t) => t.session_id === s.id), reactions) : []
        return (
          <details key={s.id} className="history-session" open={openAll || (openFirst && index === 0)}>
            <summary>
              <span className="history-date">
                {formatSessionDate(s.started_at)}
                {s.subject && <span className="history-subject" dir="auto">{s.subject}</span>}
              </span>
              <span className="history-meta">
                {plural(qs.length, 'question')} · {plural(done, 'répondue')}
              </span>
            </summary>

            {sessionThemes.length > 0 && (
              <div className="history-block">
                <h4>Thèmes</h4>
                <ul className="history-themes">
                  {sessionThemes.map((t) => (
                    <li key={t.id}>
                      <span className="theme-swatch" style={{ background: t.color.bg }} />
                      <div>
                        <strong>{t.titre}</strong>
                        <span className="history-meta"> · {plural(t.count, 'question')}</span>
                        {t.resume && <p>{t.resume}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {qs.length === 0 ? (
              <p className="discreet">Aucune question pendant cette séance.</p>
            ) : (
              <div className="history-block">
                {themes && <h4>Questions</h4>}
                <ul className="history-questions">
                  {qs.map((q) => {
                    const counts = reactions[q.id] ?? {}
                    return (
                      <li key={q.id} className={`${q.answered_at ? 'answered' : ''}${q.hidden_at ? ' hidden-q' : ''}`}>
                        <p>{q.texte}</p>
                        <div className="history-foot">
                          <div className="chips">
                            {presentIds(counts).map((e) => (
                              <span key={e} className={`chip${counts[e].mine ? ' mine' : ''}`}>{reactionText(e, labels)} {counts[e].total}</span>
                            ))}
                          </div>
                          {q.hidden_at && <span className="badge masked">Masquée</span>}
                          {q.answered_at && <span className="badge done">✓ Répondue</span>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </details>
        )
      })}
    </div>
  )
}

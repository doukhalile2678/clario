import { useState } from 'react'

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`
const priorityOf = (i) => (i === 0 ? 'Priorité haute' : i < 3 ? 'Priorité moyenne' : 'Priorité basse')
const Chevron = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>

/**
 * Thèmes de la séance (écran du prof), après « Analyser avec l'IA » :
 * - les thèmes du cours, numérotés par priorité ; chacun se déplie sur ses questions
 *   (« Voir dans les questions » filtre la liste des questions) ;
 * - en dessous, repliés : « Organisation » et « Hors sujet » (« Remettre dans les questions »).
 * questionsById : Map des questions visibles ; enterKey change à chaque nouvelle analyse (entrée animée).
 */
export default function SessionThemes({
  ranked, orgQuestions = [], offQuestions = [], questionsById, onFilter, onRestore, enterKey = 0,
}) {
  const [openId, setOpenId] = useState(null)
  const empty = ranked.length === 0 && orgQuestions.length === 0 && offQuestions.length === 0
  if (empty) {
    return <p className="pv-empty">Les thèmes apparaîtront ici après une analyse avec l’IA.</p>
  }
  const orgLeft = orgQuestions.filter((q) => !q.answered_at).length

  return (
    <div className="pv-themes">
      <ol key={enterKey} className="pv-theme-list pv-enter">
        {ranked.map((t, i) => {
          const open = openId === t.id
          const reactions = Object.values(t.totals ?? {}).reduce((sum, n) => sum + n, 0)
          const qs = (t.question_ids ?? []).map((id) => questionsById.get(id)).filter(Boolean)
          return (
            <li key={t.id} className={`pv-theme${i === 0 ? ' first' : ''}`} style={{ '--i': Math.min(i, 4) }}>
              <button
                type="button"
                className="pv-theme-row"
                aria-expanded={open}
                aria-controls={`pv-theme-${t.id}`}
                onClick={() => setOpenId(open ? null : t.id)}
              >
                <span className="pv-theme-rank" aria-hidden="true">{i + 1}</span>
                <span className="pv-theme-txt">
                  {i === 0 && <span className="pv-theme-kicker">À traiter en premier</span>}
                  <b><bdi>{t.titre}</bdi></b>
                  {t.resume && <small dir="auto">{t.resume}</small>}
                  <em><i>{priorityOf(i)}</i>{plural(t.count, 'question')}{reactions > 0 && ` · ${plural(reactions, 'réaction')}`}</em>
                </span>
                <Chevron />
              </button>
              {open && (
                <div className="pv-theme-body" id={`pv-theme-${t.id}`}>
                  {qs.length > 0 ? (
                    <ul>
                      {qs.map((q) => (
                        <li key={q.id} className={q.answered_at ? 'is-done' : ''}>
                          <span dir="auto">{q.texte}</span>
                          {q.answered_at && <span className="pv-done">✓ Répondue</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="pv-muted">Ces questions ont été masquées.</p>
                  )}
                  {onFilter && qs.length > 0 && (
                    <button type="button" className="pv-link" onClick={() => onFilter({ type: 'theme', id: t.id })}>
                      Voir dans les questions
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>

      {orgQuestions.length > 0 && (
        <details className="pv-theme-block">
          <summary>
            <span>Organisation · {orgQuestions.length}<small>{orgLeft ? `${orgLeft} à répondre` : 'tout est répondu'}</small></span>
            <Chevron />
          </summary>
          <ul>
            {orgQuestions.map((q) => (
              <li key={q.id} className={q.answered_at ? 'is-done' : ''}>
                <span dir="auto">{q.texte}</span>
                {q.answered_at && <span className="pv-done">✓ Répondue</span>}
              </li>
            ))}
          </ul>
          {onFilter && (
            <button type="button" className="pv-link" onClick={() => onFilter({ type: 'organisation' })}>Voir dans les questions</button>
          )}
        </details>
      )}

      {offQuestions.length > 0 && (
        <details className="pv-theme-block">
          <summary>
            <span>Hors sujet · {offQuestions.length}<small>Retirées de la liste des questions</small></span>
            <Chevron />
          </summary>
          <ul>
            {offQuestions.map((q) => (
              <li key={q.id}>
                <span dir="auto">{q.texte}</span>
                {onRestore && (
                  <button type="button" className="btn pv-restore" onClick={() => onRestore(q)}>Remettre dans les questions</button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

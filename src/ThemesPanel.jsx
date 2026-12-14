import { REACTION_IDS, reactionText } from './reactions.js'
import { ORG_COLOR, OTHER_COLOR } from './themeUtils.js'

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/**
 * Bloc Thèmes de l'écran prof.
 * - ranked : thèmes du cours, venus de rankThemes() (triés par priorité, avec leur couleur) ;
 * - orgQuestions : questions « Organisation », toujours dépliées, avec ✓ (traitées en gris, à la fin) ;
 * - offQuestions : questions « Hors sujet », repliées tout en bas, avec « Remettre dans les questions ».
 * Un clic sur un thème ou un bloc filtre le mur (filter : { type: 'theme', id } | { type: 'organisation' }
 * | { type: 'hors_sujet' } | null) ; un second clic retire le filtre.
 * screen / labels : réglages de la salle (réactions masquées sur l'écran projeté, ou en mots).
 */
export default function ThemesPanel({
  ranked, orgQuestions = [], offQuestions = [], analysing, waitSeconds = 0, blocked = false, onAnalyse,
  filter = null, onFilter, onToggleAnswered, onRestore, screen = 'animees', labels = 'emoji',
}) {
  const isActive = (f) => !!filter && filter.type === f.type && (f.type !== 'theme' || filter.id === f.id)
  const toggle = (f) => onFilter?.(isActive(f) ? null : f)
  const filterProps = (f, label) => (onFilter
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-pressed': isActive(f),
        title: isActive(f) ? 'Afficher toutes les questions' : `N’afficher que : ${label}`,
        onClick: () => toggle(f),
        onKeyDown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(f) }
        },
      }
    : {})

  const orgLeft = orgQuestions.filter((q) => !q.answered_at).length
  const orgSorted = [...orgQuestions].sort((a, b) => (a.answered_at ? 1 : 0) - (b.answered_at ? 1 : 0)
    || new Date(a.created_at) - new Date(b.created_at))

  return (
    <aside className="themes">
      <div className="themes-head">
        <h3>Thèmes</h3>
        <button className="secondary small" onClick={onAnalyse} disabled={analysing || waitSeconds > 0 || blocked}>
          {analysing ? 'Analyse…' : waitSeconds > 0 ? `Relancer dans ${waitSeconds} s` : 'Relancer l’analyse'}
        </button>
      </div>
      <ol className="themes-list">
        {ranked.map((t, i) => {
          const detail = [
            plural(t.count, 'question'),
            ...(screen === 'masquees' ? [] : REACTION_IDS.filter((e) => t.totals[e]).map((e) => `${t.totals[e]} ${reactionText(e, labels)}`)),
          ].join(' · ')
          const f = { type: 'theme', id: t.id }
          return (
            <li
              key={t.id}
              className={`theme-card${onFilter ? ' is-filter' : ''}${isActive(f) ? ' is-active' : ''}`}
              style={{ '--i': i, '--theme': t.color.bg }}
              {...filterProps(f, t.titre)}
            >
              <div className="theme-top">
                <span className="theme-swatch" style={{ background: t.color.bg }} />
                <strong>{t.titre}</strong>
                {i < 3 && <span className={`badge theme-prio p${i + 1}`}>Priorité {i + 1}</span>}
              </div>
              <p className="theme-detail">{detail}</p>
              {t.resume && <p className="theme-resume">{t.resume}</p>}
            </li>
          )
        })}

        {orgQuestions.length > 0 && (
          <li className={`theme-card org-block${isActive({ type: 'organisation' }) ? ' is-active' : ''}`} style={{ '--i': ranked.length, '--theme': ORG_COLOR.bg }}>
            <div className={`theme-top${onFilter ? ' is-filter' : ''}`} {...filterProps({ type: 'organisation' }, 'Organisation')}>
              <span className="theme-swatch" style={{ background: ORG_COLOR.bg }} />
              <strong>Organisation</strong>
              <span className="org-left">{orgLeft ? `${orgLeft} à répondre` : 'Tout est répondu'}</span>
            </div>
            <ul className="org-list">
              {orgSorted.map((q) => {
                const done = !!q.answered_at
                return (
                  <li key={q.id} className={done ? 'done' : undefined}>
                    <p dir="auto">{q.texte}</p>
                    {onToggleAnswered && (
                      <button
                        type="button"
                        className={`answer-btn${done ? ' on' : ''}`}
                        onClick={() => onToggleAnswered(q)}
                        title={done ? 'Marquer comme non traitée' : 'Marquer comme traitée'}
                        aria-label={done ? 'Marquer comme non traitée' : 'Marquer comme traitée'}
                        aria-pressed={done}
                      >
                        ✓
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </li>
        )}
      </ol>

      {offQuestions.length > 0 && (
        <details className={`off-block${isActive({ type: 'hors_sujet' }) ? ' is-active' : ''}`}>
          <summary>
            <span className="theme-swatch" style={{ background: OTHER_COLOR.bg }} />
            Hors sujet · {offQuestions.length}
          </summary>
          <ul className="off-list">
            {offQuestions.map((q) => (
              <li key={q.id}>
                <p dir="auto">{q.texte}</p>
                {onRestore && (
                  <button type="button" className="restore-btn" onClick={() => onRestore(q)}>
                    Remettre dans les questions
                  </button>
                )}
              </li>
            ))}
          </ul>
          {onFilter && (
            <button type="button" className="off-filter" onClick={() => toggle({ type: 'hors_sujet' })}>
              {isActive({ type: 'hors_sujet' }) ? 'Afficher toutes les questions' : 'Voir seulement ces questions sur le mur'}
            </button>
          )}
        </details>
      )}
    </aside>
  )
}

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/**
 * Colonne de droite de la séance (et démo de la landing) :
 * - action : le bouton « Analyser avec l'IA » et son compteur (en haut, un seul endroit) ;
 * - ranked : thèmes du cours venus de rankThemes(), le premier mis en avant (« À traiter en premier ») ;
 * - en bas, deux lignes : « Organisation » (un clic filtre le mur, où l'on répond) et
 *   « Hors sujet » (se déplie ; ces questions ne sont plus sur le mur : « Remettre dans les questions »).
 * Un clic sur un thème filtre le mur (filter : { type: 'theme', id } | { type: 'organisation' } | null) ;
 * un second clic retire le filtre. pending : regroupement en cours (les thèmes attendent).
 */
export default function ThemesPanel({
  ranked, orgQuestions = [], offQuestions = [], action = null, pending = false,
  filter = null, onFilter, onRestore,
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
  const empty = ranked.length === 0 && orgQuestions.length === 0 && offQuestions.length === 0

  return (
    <aside className="themes" aria-label="Thèmes">
      {action}
      {pending ? (
        <p className="themes-empty" role="status">Clario analyse les questions…</p>
      ) : empty ? (
        <p className="themes-empty">Les thèmes apparaîtront ici après une analyse avec l’IA.</p>
      ) : (
        <ol className="themes-list">
          {ranked.map((t, i) => {
            const f = { type: 'theme', id: t.id }
            const top = i === 0
            return (
              <li
                key={t.id}
                className={`theme-card${top ? ' is-top' : ''}${onFilter ? ' is-filter' : ''}${isActive(f) ? ' is-active' : ''}`}
                style={{ '--i': i }}
                {...filterProps(f, t.titre)}
              >
                {top && <p className="theme-kicker">À traiter en premier</p>}
                <p className="theme-name"><bdi>{t.titre}</bdi></p>
                {top && t.resume && <p className="theme-resume">{t.resume}</p>}
                <p className="theme-detail">{plural(t.count, 'question')}</p>
              </li>
            )
          })}
        </ol>
      )}

      {!pending && (orgQuestions.length > 0 || offQuestions.length > 0) && (
        <div className="themes-foot">
          {orgQuestions.length > 0 && (
            <div
              className={`theme-line${onFilter ? ' is-filter' : ''}${isActive({ type: 'organisation' }) ? ' is-active' : ''}`}
              {...filterProps({ type: 'organisation' }, 'Organisation')}
            >
              <b>Organisation · {orgQuestions.length}</b>
              <span>{orgLeft ? `${orgLeft} à répondre` : 'tout est répondu'}</span>
            </div>
          )}
          {offQuestions.length > 0 && (
            <details className="theme-line off-block">
              <summary>Hors sujet · {offQuestions.length}</summary>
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
            </details>
          )}
        </div>
      )}
    </aside>
  )
}

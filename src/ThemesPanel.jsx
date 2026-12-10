import { EMOJIS } from './useRoomQuestions.js'

// `ranked` vient de rankThemes() : déjà trié par priorité, avec sa couleur
export default function ThemesPanel({ ranked, analysing, onAnalyse }) {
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
            <li key={t.id} className="theme-card" style={{ '--i': i, '--theme': t.color.bg }}>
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
      </ol>
    </aside>
  )
}

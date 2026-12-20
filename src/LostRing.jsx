const R = 90
const STROKE = 18
const C = 2 * Math.PI * R

// Couleurs de la jauge : variables de index.html (claires ou sombres selon le thème)
const LEVELS = [
  { max: 25, color: 'var(--green)', label: 'Moins de 25 %' },
  { max: 50, color: 'var(--amber)', label: '25 à 50 %' },
  { max: Infinity, color: 'var(--red)', label: 'Plus de 50 %' },
]

export function levelFor(pct) {
  return LEVELS.find((l) => pct < l.max) ?? LEVELS[LEVELS.length - 1]
}

/** Même calcul que l'anneau : pourcentage d'étudiants perdus (0 à 100). */
export function lostPercent(lost, total) {
  return total > 0 ? Math.min(100, Math.round((lost / total) * 100)) : 0
}

/** Jauge en barre (prof sur téléphone) : mêmes couleurs et même calcul que l'anneau. */
export function LostBar({ lost, total }) {
  const pct = lostPercent(lost, total)
  const shownLost = Math.min(lost, total)
  return (
    <div className="lost-bar">
      <p className="lost-bar-top">
        <span className="lost-bar-label">Perdus</span>
        <span className="lost-bar-value">{pct} % <small>· {shownLost} sur {total}</small></span>
      </p>
      <div className="lost-bar-track" role="img" aria-label={`Jauge : ${pct} % d'étudiants perdus`}>
        <i style={{ width: `${pct}%`, background: levelFor(pct).color }} />
      </div>
    </div>
  )
}

export default function LostRing({ lost, total }) {
  const pct = lostPercent(lost, total)
  const color = levelFor(pct).color
  const offset = C * (1 - pct / 100)
  const shownLost = Math.min(lost, total)

  return (
    <div className="ring-wrap">
      <svg className="ring" viewBox="0 0 220 220" role="img"
        aria-label={`${pct} % d'étudiants perdus`}>
        <circle cx="110" cy="110" r={R} fill="none" style={{ stroke: 'var(--track)' }} strokeWidth={STROKE} />
        <circle
          className="ring-value"
          cx="110" cy="110" r={R}
          fill="none"
          style={{ stroke: color }}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={offset}
          opacity={pct === 0 ? 0 : 1}
          transform="rotate(-90 110 110)"
        />
        <text x="110" y="112" textAnchor="middle" dominantBaseline="middle"
          className="ring-pct" style={{ fill: 'var(--text)' }}>{pct} %</text>
        <text x="110" y="150" textAnchor="middle" className="ring-sub">perdus</text>
      </svg>
      <p className="ring-caption">
        {shownLost} étudiant{shownLost > 1 ? 's' : ''} sur {total}
      </p>
      <ul className="legend">
        {LEVELS.map((l) => (
          <li key={l.label}><i style={{ background: l.color }} />{l.label}</li>
        ))}
      </ul>
    </div>
  )
}

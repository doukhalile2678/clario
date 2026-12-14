const R = 90
const STROKE = 18
const C = 2 * Math.PI * R

const LEVELS = [
  { max: 25, color: '#16A34A', dark: '#4ADE80', label: 'Moins de 25 %' },
  { max: 50, color: '#D97706', dark: '#FBBF24', label: '25 à 50 %' },
  { max: Infinity, color: '#DC2626', dark: '#F87171', label: 'Plus de 50 %' },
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
        <i style={{ width: `${pct}%`, background: levelFor(pct).dark }} />
      </div>
    </div>
  )
}

// palette 'dark' : écrans prof sombres (couleurs lisibles sur fond noir)
export default function LostRing({ lost, total, palette = 'light' }) {
  const dark = palette === 'dark'
  const pct = lostPercent(lost, total)
  const level = levelFor(pct)
  const color = dark ? level.dark : level.color
  const offset = C * (1 - pct / 100)
  const shownLost = Math.min(lost, total)

  return (
    <div className="ring-wrap">
      <svg className="ring" viewBox="0 0 220 220" role="img"
        aria-label={`${pct} % d'étudiants perdus`}>
        <circle cx="110" cy="110" r={R} fill="none" stroke={dark ? '#1F2024' : '#E5E7E0'} strokeWidth={STROKE} />
        <circle
          className="ring-value"
          cx="110" cy="110" r={R}
          fill="none"
          stroke={color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={offset}
          opacity={pct === 0 ? 0 : 1}
          transform="rotate(-90 110 110)"
        />
        <text x="110" y="112" textAnchor="middle" dominantBaseline="middle"
          className="ring-pct" fill={dark ? '#F4F4F1' : color}>{pct} %</text>
        <text x="110" y="150" textAnchor="middle" className="ring-sub">perdus</text>
      </svg>
      <p className="ring-caption">
        {shownLost} étudiant{shownLost > 1 ? 's' : ''} sur {total}
      </p>
      <ul className="legend">
        {LEVELS.map((l) => (
          <li key={l.label}><i style={{ background: dark ? l.dark : l.color }} />{l.label}</li>
        ))}
      </ul>
    </div>
  )
}

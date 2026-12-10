const R = 90
const STROKE = 18
const C = 2 * Math.PI * R

const LEVELS = [
  { max: 25, color: '#22a559', label: 'Moins de 25 %' },
  { max: 50, color: '#f08c00', label: '25 à 50 %' },
  { max: Infinity, color: '#e5484d', label: 'Plus de 50 %' },
]

function levelFor(pct) {
  return LEVELS.find((l) => pct < l.max) ?? LEVELS[LEVELS.length - 1]
}

export default function LostRing({ lost, total }) {
  const pct = total > 0 ? Math.min(100, Math.round((lost / total) * 100)) : 0
  const { color } = levelFor(pct)
  const offset = C * (1 - pct / 100)
  const shownLost = Math.min(lost, total)

  return (
    <div className="ring-wrap">
      <svg className="ring" viewBox="0 0 220 220" role="img"
        aria-label={`${pct} % d'étudiants perdus`}>
        <circle cx="110" cy="110" r={R} fill="none" stroke="#e7e8f2" strokeWidth={STROKE} />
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
          className="ring-pct" fill={color}>{pct} %</text>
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

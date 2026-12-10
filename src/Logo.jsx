export const SLOGAN = 'L’assistant IA qui dit au prof ce que la salle n’a pas compris.'

export default function Logo({ size = 'md', slogan = false }) {
  return (
    <div className={`brand brand-${size}`}>
      <div className="logo" aria-label="Clario AI">
        Clario<span className="ai-badge">AI</span>
      </div>
      {slogan && <p className="slogan">{SLOGAN}</p>}
    </div>
  )
}

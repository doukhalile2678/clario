import { Link } from 'react-router-dom'
import { useProf } from './auth.jsx'

export const SLOGAN = 'L’assistant IA qui dit au prof ce que la salle n’a pas compris.'

/** Logo Clario : lien vers « Mes salles » pour le prof connecté, vers l'accueil sinon. */
export default function Logo({ size = 'md', slogan = false }) {
  const { prof } = useProf()
  return (
    <div className={`brand brand-${size}`}>
      <Link
        to={prof ? '/prof' : '/'}
        className="logo logo-link"
        aria-label={prof ? 'Clario AI, retour à Mes salles' : 'Clario AI, accueil'}
      >
        Clario<span className="ai-badge">AI</span>
      </Link>
      {slogan && <p className="slogan">{SLOGAN}</p>}
    </div>
  )
}

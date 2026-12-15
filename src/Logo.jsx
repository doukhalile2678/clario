import { Link } from 'react-router-dom'
import ClarioLogo from './ClarioLogo.jsx'
import { useProf } from './auth.jsx'

export const SLOGAN = 'L’assistant IA qui dit au prof ce que la salle n’a pas compris.'

// Taille du nom (px) ; le repère est 1,7 fois plus grand (sm : barre du haut de la maquette)
const SIZES = { sm: 21, md: 24, lg: 40 }

/**
 * Logo Clario : lien vers « Mes salles » pour le prof connecté, vers l'accueil sinon.
 * animated : les ondes se dessinent une fois. replay : changer cette valeur rejoue l'animation.
 * Les couleurs suivent le thème (variables CSS) : aucun réglage clair / sombre ici.
 */
export default function Logo({ size = 'md', slogan = false, animated = false, replay = 0 }) {
  const { prof } = useProf()
  return (
    <div className={`brand brand-${size}`}>
      <Link
        to={prof ? '/prof' : '/'}
        className="logo-link"
        aria-label={prof ? 'Clario AI, retour à Mes salles' : 'Clario AI, accueil'}
      >
        <ClarioLogo key={replay} size={SIZES[size] ?? SIZES.md} animated={animated || replay > 0} />
      </Link>
      {slogan && <p className="slogan">{SLOGAN}</p>}
    </div>
  )
}

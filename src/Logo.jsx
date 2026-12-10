import { useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import ClarioLogo from './ClarioLogo.jsx'
import { useProf } from './auth.jsx'

export const SLOGAN = 'L’assistant IA qui dit au prof ce que la salle n’a pas compris.'

// Taille du nom (px) ; le symbole est un peu plus grand
const SIZES = { sm: 22, md: 24, lg: 44 }

// Fonds sombres : écrans prof, mode sombre étudiant, landing ; sinon fond clair
const DARK_CLASSES = ['prof', 'student-dark', 'landing-body']
const isDarkBody = () => DARK_CLASSES.some((c) => document.body.classList.contains(c))
function subscribe(onChange) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

/** Thème du logo d'après le fond de la page (suit le mode clair / sombre en direct). */
export function useLogoTheme() {
  const dark = useSyncExternalStore(subscribe, isDarkBody, () => true)
  return dark ? 'dark' : 'light'
}

/**
 * Logo Clario « Le déclic » : lien vers « Mes salles » pour le prof connecté, vers l'accueil sinon.
 * animated : le symbole se dessine une fois. replay : changer cette valeur rejoue l'animation.
 */
export default function Logo({ size = 'md', slogan = false, animated = false, replay = 0, theme }) {
  const { prof } = useProf()
  const auto = useLogoTheme()
  return (
    <div className={`brand brand-${size}`}>
      <Link
        to={prof ? '/prof' : '/'}
        className="logo-link"
        aria-label={prof ? 'Clario AI, retour à Mes salles' : 'Clario AI, accueil'}
      >
        <ClarioLogo key={replay} size={SIZES[size] ?? SIZES.md} theme={theme ?? auto} animated={animated || replay > 0} />
      </Link>
      {slogan && <p className="slogan">{SLOGAN}</p>}
    </div>
  )
}

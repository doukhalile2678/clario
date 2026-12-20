// =====================================================================
//  Logo Clario : le « C » (docs/maquettes-v3/logo-clario.html)
//  Deux ondes d'écoute en forme de C et le point vert citron du déclic.
//  Le C est recentré dans son carré : viewBox="-11.4 0 100 100" (à garder partout).
//
//  <ClarioLogo />                 repère + « clario AI »
//  <ClarioLogo animated />        les ondes se dessinent, puis le point apparaît (ouverture de la landing)
//  <ClarioMark size={36} />       repère seul (carré)
//  <ClarioLoader />               dessin de chargement (écran de démarrage, analyse IA)
//  Couleurs : variables de index.html (--mark, --white, --lime, --text, --green, --accent).
// =====================================================================

export const VIEWBOX = '-11.4 0 100 100'
const OUTER = 'M58 15a36 36 0 1 0 0 70'
const INNER = 'M50 34a17 17 0 1 0 0 32'

/** Repère carré. animated : les ondes se dessinent une fois (respecte « réduire les animations »). */
export function ClarioMark({ size = 36, animated = false, title }) {
  return (
    <span
      className={`cl-mark${animated ? ' cl-anim' : ''}`}
      style={{ '--z': `${size}px` }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <svg viewBox={VIEWBOX} aria-hidden="true">
        <path className="cl-arc" pathLength="1" d={OUTER} />
        <path className="cl-arc cl-arc2" pathLength="1" d={INNER} />
        <circle cx="61" cy="50" r="7" />
      </svg>
    </span>
  )
}

/**
 * Repère + nom « clario » et « AI ».
 * size : taille du nom en px (le repère est 1,7 fois plus grand, comme dans la barre du haut de la maquette).
 */
export default function ClarioLogo({ size = 21, animated = false, showAI = true, symbolOnly = false }) {
  const mark = Math.round(size * 1.7)
  if (symbolOnly) return <ClarioMark size={mark} animated={animated} title="Clario AI" />
  return (
    <span className="cl-logo" style={{ fontSize: size }} role="img" aria-label="Clario AI">
      <ClarioMark size={mark} animated={animated} />
      <span className="cl-name" aria-hidden="true">clario{showAI && <sup>AI</sup>}</span>
    </span>
  )
}

/** Dessin de chargement : les ondes se tracent, puis le point bat (styles .ia-mark dans index.html). */
export function ClarioLoader({ size = 84, label }) {
  return (
    <svg
      className="ia-mark"
      viewBox={VIEWBOX}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={OUTER} />
      <path d={INNER} />
      <circle cx="61" cy="50" r="6" />
    </svg>
  )
}

/** Écran de chargement (même dessin que celui de index.html, remplacé dès que la page est prête). */
export function BootScreen() {
  return (
    <div className="boot" role="status" aria-label="Chargement de Clario" aria-busy="true">
      <ClarioLoader />
    </div>
  )
}

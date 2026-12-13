import { Link } from 'react-router-dom'
import Logo from './Logo.jsx'

/**
 * Fil d'Ariane des écrans prof : « Mes salles / Nom de la salle / Séance ».
 * crumbs = [{ label, to }] ; le dernier élément (sans `to`) est la page actuelle.
 */
export function Crumbs({ crumbs, className = '' }) {
  if (!crumbs?.length) return null
  return (
    <nav className={`pf-crumbs ${className}`} aria-label="Fil d'Ariane">
      {crumbs.map((c, i) => (
        <span key={i} className="pf-crumb">
          <span aria-hidden="true">/</span>
          {c.to
            ? <Link className="pf-crumb-link" to={c.to}>{c.label}</Link>
            : <span className="pf-crumb-current" aria-current="page">{c.label}</span>}
        </span>
      ))}
    </nav>
  )
}

/**
 * Barre du haut des écrans prof hors séance : logo, fil d'Ariane, « Bonjour », avatar, déconnexion.
 * trial (prof sans compte) : pastille « Mode essai » ; « Quitter l'essai » demande confirmation
 * (le bandeau de la page porte le bouton « Enregistrer avec Google »).
 */
export default function ProfHeader({ displayName, trial = false, crumbs, onLogout }) {
  const initial = (displayName?.trim()?.[0] ?? 'P').toUpperCase()
  return (
    <header className="pf-header">
      <div className="pf-header-in">
        <Logo size="sm" />
        <Crumbs crumbs={crumbs} />
        {trial ? (
          <span className="pf-hello"><span className="pf-trial-pill">Mode essai</span></span>
        ) : (
          <>
            <span className="pf-hello">Bonjour, {displayName}</span>
            <span className="pf-avatar" aria-hidden="true">{initial}</span>
          </>
        )}
        <button type="button" className="pf-btn-ghost" onClick={onLogout}>
          {trial ? 'Quitter l’essai' : 'Déconnexion'}
        </button>
      </div>
    </header>
  )
}

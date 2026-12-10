import Logo from './Logo.jsx'

/** Barre du haut des écrans prof hors séance : logo, fil d'Ariane, « Bonjour », avatar, déconnexion. */
export default function ProfHeader({ displayName, crumb, onBack, onLogout }) {
  const initial = (displayName?.trim()?.[0] ?? 'P').toUpperCase()
  return (
    <header className="pf-header">
      <div className="pf-header-in">
        <Logo size="sm" />
        {crumb && (
          <nav className="pf-crumbs" aria-label="Fil d'Ariane">
            <span aria-hidden="true">/</span>
            <button type="button" className="pf-crumb-link" onClick={onBack}>Mes salles</button>
            <span aria-hidden="true">/</span>
            <span className="pf-crumb-current">{crumb}</span>
          </nav>
        )}
        <span className="pf-hello">Bonjour, {displayName}</span>
        <span className="pf-avatar" aria-hidden="true">{initial}</span>
        <button type="button" className="pf-btn-ghost" onClick={onLogout}>Déconnexion</button>
      </div>
    </header>
  )
}

import { Link } from 'react-router-dom'
import Logo from './Logo.jsx'
import Menu, { MenuItem, MenuLabel, MenuNote, MenuSeparator } from './Menu.jsx'
import { ThemeChoice } from './ui.jsx'

/**
 * Fil d'Ariane des écrans de séance : « Mes salles / Nom de la salle / Séance ».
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
 * Barre du haut des écrans prof hors séance.
 * À gauche : le retour (« ← Mes salles ») s'il y en a un, sinon le logo. À droite : menu ⋯
 * (compte, déconnexion ; en essai : « Quitter l'essai », qui demande confirmation).
 * Le bandeau d'essai de la page porte le seul bouton « Enregistrer avec Google ».
 */
export default function ProfHeader({ displayName, trial = false, back, onLogout }) {
  return (
    <header className="pf-header">
      <div className="pf-header-in">
        {back
          ? <Link className="pf-back" to={back.to}>← {back.label}</Link>
          : <Logo size="sm" />}
        <Menu label="Compte et déconnexion" className="pf-header-menu">
          {(close) => (
            <>
              <MenuNote>{trial ? 'Mode essai, sans compte' : `Connecté : ${displayName}`}</MenuNote>
              <MenuLabel>Apparence</MenuLabel>
              <ThemeChoice space="prof" />
              <MenuSeparator />
              <MenuItem close={close} onClick={onLogout}>{trial ? 'Quitter l’essai' : 'Se déconnecter'}</MenuItem>
            </>
          )}
        </Menu>
      </div>
    </header>
  )
}

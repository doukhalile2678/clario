import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClarioMark } from './ClarioLogo.jsx'
import Menu, { MenuItem, MenuLabel, MenuSeparator } from './Menu.jsx'
import { ThemeChoice } from './ui.jsx'
import AccountBanner from './AccountBanner.jsx'
import AccountDialog from './AccountDialog.jsx'
import { signOutProf, useProf } from './auth.jsx'
import { minutesSince } from './profRooms.js'
import { useNow } from './useAnalysisStatus.js'

export const Icon = {
  back: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>,
  user: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></svg>,
  out: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9" /></svg>,
  chevron: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>,
  down: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>,
}

/** Initiales du nom affiché (« Prof. Test » → « PT ») ; essai : « E ». */
export function initialsOf(name) {
  const words = String(name ?? '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2)).toUpperCase()
}

/**
 * Pastille d'une séance ouverte : « En direct · 12 min » (vert) ou « En pause · 3 min » (ambre).
 * session : { started_at, paused_at } ; to : lien vers la séance (sinon simple texte).
 */
export function LivePill({ session, to, className = '' }) {
  const now = useNow(30000)
  if (!session) return null
  const paused = !!session.paused_at
  const text = paused
    ? `En pause · ${minutesSince(session.paused_at, now)}`
    : `En direct · ${minutesSince(session.started_at, now)}`
  const cls = `pv-pill${paused ? ' is-paused' : ''} ${className}`
  const body = <><i className="pv-dot" aria-hidden="true" />{text}</>
  return to ? <Link className={cls} to={to}>{body}</Link> : <span className={cls} role="status">{body}</span>
}

/**
 * Cadre de tous les écrans prof connectés : barre du haut (logo, fil d'Ariane, pastille de la
 * séance ouverte, menu du compte), puis un seul bandeau (essai, enregistrement avec Google).
 * crumbs : [{ label, to }] (le dernier sans `to` = la page actuelle).
 * live : séance ouverte à montrer au centre ({ session, to }) ; onNavigate(to) : remplace la
 * navigation des liens de la barre (écran de séance : « Quitter la séance ? »).
 */
export default function ProfShell({ crumbs = [], live = null, onNavigate = null, trialExpired = false, page = '', children }) {
  const { displayName, email, trial } = useProf()
  const navigate = useNavigate()
  const [account, setAccount] = useState(false)
  const name = trial ? 'Mode essai' : displayName

  const go = (to) => (e) => {
    if (!onNavigate) return
    e.preventDefault()
    onNavigate(to)
  }

  async function logout() {
    if (await signOutProf()) navigate('/', { replace: true })
  }

  return (
    <div className={`pv${page ? ` pv-page-${page}` : ''}`}>
      <header className="pv-top">
        <Link className="pv-brand" to="/prof" onClick={go('/prof')} aria-label="Clario, retour à mes salles">
          <ClarioMark size={36} />
          <span className="cl-name pv-brand-name" aria-hidden="true">clario<sup>AI</sup></span>
        </Link>
        {crumbs.length > 0 && (
          <nav className="pv-crumbs" aria-label="Fil d’Ariane">
            {crumbs.map((c, i) => (
              <span key={i} className="pv-crumb">
                {i > 0 && <span className="pv-crumb-sep" aria-hidden="true">›</span>}
                {c.to
                  ? <Link to={c.to} onClick={go(c.to)} title={c.label}>{c.label}</Link>
                  : <b aria-current="page" title={c.label}>{c.label}</b>}
              </span>
            ))}
          </nav>
        )}
        {live?.session && <LivePill session={live.session} to={live.to} className="pv-top-live" />}
        <div className="pv-top-actions">
          <Menu
            label={trial ? 'Essai : apparence et sortie' : 'Mon compte'}
            className="pv-account"
            buttonClassName="pv-avatar"
            trigger={<span aria-hidden="true">{trial ? 'E' : initialsOf(displayName)}</span>}
          >
            {(close) => (
              <>
                <div className="pv-who">
                  <span className="pv-who-pic" aria-hidden="true">{trial ? 'E' : initialsOf(displayName)}</span>
                  <span>
                    <b>{name}</b>
                    <small>{trial ? 'Sans compte, sur cet appareil' : email}</small>
                  </span>
                </div>
                <MenuLabel>Apparence</MenuLabel>
                <ThemeChoice space="prof" />
                {!trial && (
                  <MenuItem close={close} onClick={() => setAccount(true)}>{Icon.user}Mon compte</MenuItem>
                )}
                <MenuSeparator />
                <MenuItem close={close} onClick={logout}>{Icon.out}{trial ? 'Quitter l’essai' : 'Se déconnecter'}</MenuItem>
              </>
            )}
          </Menu>
        </div>
      </header>
      <AccountBanner trial={trial} expired={trialExpired} />
      {children}
      {!trial && <AccountDialog open={account} onClose={() => setAccount(false)} />}
    </div>
  )
}

/** Bouton rond « retour » (salle → Mes salles ; séance → Quitter la séance ?). */
export function BackButton({ to, onClick, label }) {
  if (onClick) {
    return <button type="button" className="pv-back" onClick={onClick} aria-label={label}>{Icon.back}</button>
  }
  return <Link className="pv-back" to={to} aria-label={label}>{Icon.back}</Link>
}

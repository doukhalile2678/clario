import { useEffect, useId, useRef, useState } from 'react'

const Dots = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
  </svg>
)
const Half = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none" opacity=".55" />
  </svg>
)
const Burger = () => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
)

/**
 * Menu des actions rares : bouton ⋯ (prof) ou ☰ (étudiant), liste qui s'ouvre en dessous.
 * Se ferme au clic à l'extérieur, avec Échap (le focus revient au bouton) ou après un choix.
 * children(close) : les éléments du menu (MenuItem, MenuNote, ou tout autre contenu).
 * trigger : contenu du bouton à la place de l'icône (ex. les initiales du prof).
 */
export default function Menu({ label, icon = 'dots', className = '', trigger = null, buttonClassName = '', children }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const id = useId()

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    // Premier élément sélectionné au clavier
    rootRef.current?.querySelector('.menu-list button, .menu-list a, .menu-list input')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const close = () => setOpen(false)
  return (
    <div className={`menu ${className}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`menu-button${buttonClassName ? ` ${buttonClassName}` : ''}${open ? ' is-open' : ''}`}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger ?? (icon === 'burger' ? <Burger /> : icon === 'theme' ? <Half /> : <Dots />)}
      </button>
      {open && (
        <div id={id} className="menu-list">
          {children(close)}
        </div>
      )}
    </div>
  )
}

/** Un choix du menu (bouton pleine largeur). danger : action destructrice (en rouge). */
export function MenuItem({ onClick, children, danger = false, disabled = false, close }) {
  return (
    <button
      type="button"
      className={`menu-item${danger ? ' is-danger' : ''}`}
      disabled={disabled}
      onClick={() => {
        close?.()
        onClick?.()
      }}
    >
      {children}
    </button>
  )
}

/** Texte d'information dans le menu (non cliquable). */
export function MenuNote({ children }) {
  return <p className="menu-note">{children}</p>
}

/** Petit titre d'un groupe du menu (ex. « Apparence »). */
export function MenuLabel({ children }) {
  return <p className="menu-label">{children}</p>
}

/** Trait de séparation entre deux groupes. */
export function MenuSeparator() {
  return <div className="menu-sep" role="separator" />
}

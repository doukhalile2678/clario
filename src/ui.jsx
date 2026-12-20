import { useCallback, useEffect, useRef, useState } from 'react'
import { CHOICES, useThemeChoice } from './theme.js'

/*
 * Composants communs (maquette docs/maquettes-v3/index-menu-linear.html).
 * Boutons et cartes : classes CSS .btn (.primary, .danger, .stop, .flat, .wide, .icon), .surface, .tile.
 * Menus : Menu.jsx. Ici : fenêtre, message en bas d'écran, choix d'apparence.
 */

/**
 * Fenêtre (<dialog> natif : focus gardé dedans, Échap ferme). Sur téléphone, feuille qui monte du bas.
 * open / onClose : ouverte par le parent. Un clic sur le fond la ferme.
 */
export function Dialog({ open, onClose, title, labelId, children, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className={`dlg ${className}`}
      aria-labelledby={labelId}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose?.() }}
      onClick={(e) => { if (e.target === ref.current) onClose?.() }}
    >
      {open && (
        <div className="dlg-body">
          <button type="button" className="dlg-x" aria-label="Fermer" onClick={onClose}>×</button>
          {title && <h2 id={labelId}>{title}</h2>}
          {children}
        </div>
      )}
    </dialog>
  )
}

/** Message court en bas de l'écran (≈ 2 s). const [toast, show] = useToast() ; {toast} dans la page. */
export function useToast(duration = 1900) {
  const [msg, setMsg] = useState('')
  const [on, setOn] = useState(false)
  const timer = useRef(0)
  const show = useCallback((text) => {
    setMsg(text)
    setOn(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOn(false), duration)
  }, [duration])
  useEffect(() => () => clearTimeout(timer.current), [])
  const node = <div className={`ui-toast${on ? ' show' : ''}`} role="status" aria-live="polite">{msg}</div>
  return [node, show]
}

/** Choix Clair / Sombre / Auto (gardé sur l'appareil). space : 'prof' ou 'etudiant'. */
export function ThemeChoice({ space, label = 'Apparence' }) {
  const [choice, setChoice] = useThemeChoice(space)
  return (
    <div className="look" role="group" aria-label={label}>
      {CHOICES.map((c) => (
        <button key={c.value} type="button" aria-pressed={choice === c.value} onClick={() => setChoice(c.value)}>
          {c.label}
        </button>
      ))}
    </div>
  )
}

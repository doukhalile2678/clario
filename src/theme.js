import { useCallback, useSyncExternalStore } from 'react'

/*
 * Thème Clair / Sombre / Auto, gardé sur l'appareil, séparément pour le prof et l'étudiant.
 * Clair par défaut. Le premier affichage est réglé par public/theme-init.js (même logique,
 * garder les deux en phase) ; ici, on suit les changements de page et de choix.
 * Les couleurs elles-mêmes sont dans index.html (<style id="clario-couleurs">).
 */

const KEY = { prof: 'clario-theme-prof', etudiant: 'clario-theme-etudiant' }
const OLD_STUDENT_KEY = 'clario_student_theme' // ancien réglage étudiant : 'dark' | 'light'
const LAST_SPACE_KEY = 'clario-espace' // dernier espace ouvert (page / : thème avant la redirection)
export const CHOICES = [
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
  { value: 'auto', label: 'Auto' },
]

const media = () => (typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : null)
const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }

/** Espace de l'adresse : 'prof', 'etudiant', ou null (pages toujours claires). */
export function spaceOfPath(pathname, search = '') {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/prof' || path.startsWith('/prof/salles')) return 'prof'
  if (path === '/cours' || path.startsWith('/s/')) return 'etudiant'
  if (path === '/' && new URLSearchParams(search).has('code')) return 'etudiant'
  return null
}

export function getChoice(space) {
  if (!KEY[space]) return 'light'
  const v = read(KEY[space]) ?? (space === 'etudiant' ? read(OLD_STUDENT_KEY) : null)
  return v === 'dark' || v === 'auto' ? v : 'light'
}

const isDark = (choice) => choice === 'dark' || (choice === 'auto' && !!media()?.matches)

// Espace de la page affichée (posé par applyTheme), pour réagir au changement de réglage du téléphone
let currentSpace = null
const listeners = new Set()
const notify = () => listeners.forEach((fn) => fn())

/** Pose le thème de la page (attribut data-theme de <html> et couleur de la barre du navigateur). */
export function applyTheme(space) {
  currentSpace = space
  if (space) { try { localStorage.setItem(LAST_SPACE_KEY, space) } catch { /* ignoré */ } }
  const root = document.documentElement
  const theme = space && isDark(getChoice(space)) ? 'dark' : 'light'
  const changed = root.dataset.theme !== theme
  if (changed) root.dataset.theme = theme
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
  if (bg) document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
  if (changed) notify()
}

export function setChoice(space, value) {
  try { localStorage.setItem(KEY[space], value) } catch { /* stockage bloqué : le choix vaut pour cette page */ }
  if (space === 'etudiant') { try { localStorage.removeItem(OLD_STUDENT_KEY) } catch { /* ignoré */ } }
  if (space === currentSpace) applyTheme(space)
  notify()
}

if (typeof window !== 'undefined') {
  media()?.addEventListener?.('change', () => { if (currentSpace) applyTheme(currentSpace); notify() })
  // Choix changé dans un autre onglet
  window.addEventListener('storage', (e) => {
    if (e.key && Object.values(KEY).includes(e.key)) { if (currentSpace) applyTheme(currentSpace); notify() }
  })
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }

/** Choix de l'espace ('light' | 'dark' | 'auto') et sa modification. */
export function useThemeChoice(space) {
  const choice = useSyncExternalStore(subscribe, () => getChoice(space), () => 'light')
  const set = useCallback((v) => setChoice(space, v), [space])
  return [choice, set]
}

/** Thème réellement affiché ('light' | 'dark'), pour les rares dessins qui en dépendent. */
export function useResolvedTheme() {
  const get = () => (typeof document !== 'undefined' ? document.documentElement.dataset.theme : 'light') || 'light'
  return useSyncExternalStore(subscribe, get, () => 'light')
}

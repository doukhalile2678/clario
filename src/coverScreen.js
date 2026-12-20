import { useSyncExternalStore } from 'react'
import { applyTheme, spaceOfPath } from './theme.js'

/*
 * Écran de transition (fond uni de l'appli + « C » animé) pendant « Créer ma salle », « Démarrer »
 * et « Créer une salle » : il recouvre tout dès le début (rien de la page précédente ne se voit), reste
 * pendant l'essai, la salle, la séance et le changement de page, et ne s'efface qu'une fois l'écran
 * d'arrivée rendu dessous (le QR plein écran, ou la salle). Affiché par <CoverScreen /> (App.jsx).
 */

const FADE_MS = 200          // l'écran s'efface par-dessus l'écran d'arrivée (opaque)
const SAFETY_MS = 25000      // filet : jamais bloqué derrière cet écran

let snapshot = { shown: false, leaving: false }
let showTimer = null
let hideTimer = null
let safetyTimer = null
const subscribers = new Set()

function set(next) {
  snapshot = next
  subscribers.forEach((fn) => fn())
}

/**
 * Recouvre l'écran. `delay` : le bouton montre d'abord « Création… » ; `space` : thème de la page
 * d'arrivée posé tout de suite, pour que le fond ne change pas de couleur en cours de route.
 */
export function cover({ delay = 0, space } = {}) {
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
  clearTimeout(safetyTimer)
  const show = () => {
    if (space !== undefined) applyTheme(space)
    set({ shown: true, leaving: false })
  }
  if (delay > 0 && !snapshot.shown) showTimer = setTimeout(show, delay)
  else show()
  safetyTimer = setTimeout(() => uncover(), SAFETY_MS)
}

/**
 * L'écran d'arrivée est prêt (ou une étape a échoué : `cancelled`, on reste sur la page, avec son thème).
 * Sans écran de transition affiché : rien.
 */
export function uncover({ cancelled = false } = {}) {
  clearTimeout(showTimer)
  clearTimeout(safetyTimer)
  if (cancelled) applyTheme(spaceOfPath(window.location.pathname, window.location.search))
  if (!snapshot.shown || snapshot.leaving) return
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (calm) return set({ shown: false, leaving: false })
  set({ shown: true, leaving: true })
  hideTimer = setTimeout(() => set({ shown: false, leaving: false }), FADE_MS)
}

/**
 * Appelé par l'écran d'arrivée une fois rendu : on attend qu'il soit peint et que le fondu d'entrée de
 * la page (App.jsx) soit fini (opacité 1), puis l'écran de transition s'efface. Renvoie l'annulation.
 */
export function uncoverWhenPainted(el) {
  let frame = 0
  let count = 0
  const page = el ? el.closest?.('.route-page') : document.querySelector('.route-page')
  const tick = () => {
    count += 1
    const settled = !page || getComputedStyle(page).opacity === '1'
    if ((settled && count >= 2) || count > 60) return uncover()
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}

function subscribe(fn) {
  subscribers.add(fn)
  return () => subscribers.delete(fn)
}

export function useCover() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot)
}

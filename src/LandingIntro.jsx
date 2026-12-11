import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// =====================================================================
//  Séquence d'ouverture de la landing : « de flou à net » (≈ 1,4 s, une fois par visite)
//  La clarté se répand depuis le centre de l'écran : la page apparaît dans un cercle
//  qui s'ouvre, le fond et les cartes passent du flou au net, « Clario » est balayé
//  par un faisceau et « AI » s'allume.
//  Tout est en place dès le départ : seuls transform, opacity, filter et clip-path bougent.
//  Sûreté : le calque ne reçoit jamais de clic (pointer-events: none) et il est démonté
//  à la fin ; une minuterie de secours termine l'intro dans tous les cas.
// =====================================================================

const SEEN_KEY = 'clario-intro-vue'
const SKIP_MS = 200
const SCROLL_LOCK_MS = 1400
const FALLBACK_MS = 2400 // fin forcée, même si les animations ne se terminent jamais
const START_CHECK_MS = 300 // au-delà, des animations qui n'ont pas avancé = pas lancées
const SCROLL_KEYS = new Set([' ', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

const SPREAD = 'cubic-bezier(.65, 0, .35, 1)'
const SETTLE = 'cubic-bezier(.16, 1, .3, 1)'

function markIntroSeen() {
  try { window.sessionStorage.setItem(SEEN_KEY, '1') } catch { /* navigation privée */ }
}

/** À lire une seule fois, au premier rendu de la landing. */
export function shouldPlayIntro() {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  if (typeof document !== 'undefined' && document.hidden) return false
  try {
    return !window.sessionStorage.getItem(SEEN_KEY)
  } catch {
    return false
  }
}

/** `rootRef` : la racine `.ld` de la landing (révélée par le cercle). */
export default function LandingIntro({ rootRef }) {
  const [done, setDone] = useState(false)

  useLayoutEffect(() => {
    // Marquée vue dès le début : l'intro ne peut jamais se rejouer (ni bloquer) deux fois
    markIntroSeen()

    // La ref du parent n'est pas encore attachée quand l'effet d'un enfant s'exécute
    // (React attache les refs dans la même phase que les layout effects, enfants d'abord) :
    // le DOM, lui, est déjà en place.
    const root = rootRef.current ?? document.querySelector('.ld')
    const anims = []
    const timers = []
    const listeners = []
    let finished = false
    let cleaned = false

    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts)
      listeners.push(() => target.removeEventListener(type, fn, opts))
    }
    // Nettoyage complet, appelable plusieurs fois : écouteurs (donc défilement réactivé),
    // minuteries, classe intro-on et animations (les styles normaux reprennent la main)
    const cleanup = () => {
      if (cleaned) return
      cleaned = true
      listeners.splice(0).forEach((off) => off())
      timers.splice(0).forEach((t) => clearTimeout(t))
      root?.classList.remove('intro-on')
      anims.forEach((a) => { try { a.cancel() } catch { /* déjà terminée */ } })
    }
    // Démontage (ou double exécution de StrictMode) : plus aucun setDone tardif
    const teardown = () => {
      finished = true
      cleanup()
    }
    const finish = () => {
      if (finished) return
      finished = true
      cleanup()
      setDone(true) // démonte le calque
    }

    try {
      if (!root || typeof root.animate !== 'function' || document.hidden) {
        finish()
        return teardown
      }
      // Fond #0B0B0C dès la première image (Landing l'ajoute aussi, mais après l'affichage)
      document.body.classList.add('landing-body')

      const phone = window.matchMedia?.('(max-width: 639.98px)').matches
      const blurBg = phone ? 6 : 14
      const blurCard = phone ? 6 : 12

      const q = (sel) => root.querySelector(sel)
      const navName = q('.ld-logo .cl-name')
      const navAI = q('.ld-logo .cl-ai')
      const mosaic = q('.ld-mosaic')
      const lightCard = q('.ld-hero-card')
      const darkCard = q('.ld-start-card')
      const navLinks = [q('.ld-links'), q('.ld-nav-actions')].filter(Boolean)

      // Centre du cercle : le milieu de l'écran, dans le repère de .ld
      const rootBox = root.getBoundingClientRect()
      const ox = window.innerWidth / 2 - rootBox.left
      const oy = window.innerHeight / 2 - rootBox.top
      const radius = 1.5 * Math.hypot(window.innerWidth, window.innerHeight) / Math.SQRT2

      // Minuterie de secours posée avant tout le reste : l'intro finit quoi qu'il arrive
      timers.push(setTimeout(finish, FALLBACK_MS))
      // Onglet passé en arrière-plan : on termine tout de suite
      on(document, 'visibilitychange', () => { if (document.hidden) finish() })

      root.classList.add('intro-on')

      const play = (el, keyframes, options) => {
        if (!el) return
        anims.push(el.animate(keyframes, { fill: 'both', ...options }))
      }

      // 1. 0,1 → 0,8 s : la clarté se répand depuis le centre
      play(root, [
        { clipPath: `circle(0px at ${ox}px ${oy}px)` },
        { clipPath: `circle(${radius}px at ${ox}px ${oy}px)` },
      ], { delay: 100, duration: 700, easing: SPREAD })
      play(mosaic, [
        { filter: `blur(${blurBg}px) grayscale(1) brightness(.6)` },
        { filter: 'blur(0px) grayscale(0) brightness(1)' },
      ], { delay: 100, duration: 700, easing: SPREAD })
      // 2. 0,4 → 0,9 s : « Clario » balayé par un faisceau, puis « AI » s'allume
      play(navName, [{ maskPosition: '100% 0' }, { maskPosition: '0% 0' }], { delay: 400, duration: 500, easing: 'linear' })
      play(navAI, [
        { opacity: 0, filter: 'drop-shadow(0 0 0 rgba(198, 244, 50, 0))' },
        { opacity: 1, filter: 'drop-shadow(0 0 8px rgba(198, 244, 50, .9))', offset: 0.45 },
        { opacity: 1, filter: 'drop-shadow(0 0 0 rgba(198, 244, 50, 0))' },
      ], { delay: 900, duration: 450, easing: 'ease-out' })
      // 3. 0,5 → 1,2 s : les cartes du hero passent du flou au net, puis la navigation
      const sharpen = [
        { filter: `blur(${blurCard}px)`, opacity: 0, transform: 'scale(.96)' },
        { filter: 'blur(0px)', opacity: 1, transform: 'scale(1)' },
      ]
      play(lightCard, sharpen, { delay: 500, duration: 700, easing: SETTLE })
      play(darkCard, sharpen, { delay: 650, duration: 700, easing: SETTLE })
      navLinks.forEach((el) => play(el, [{ opacity: 0 }, { opacity: 1 }], { delay: 800, duration: 400, easing: 'ease-out' }))

      if (anims.length === 0) {
        finish()
        return teardown
      }
      // Fin normale : toutes les animations terminées (ou annulées)
      Promise.all(anims.map((a) => a.finished)).then(finish, finish)
      // Animations qui ne se lancent pas (horloge figée, navigateur qui les ignore) : on termine
      timers.push(setTimeout(() => {
        if (anims.every((a) => !a.currentTime)) finish()
      }, START_CHECK_MS))

      // Un clic, une touche ou un défilement : tout rejoint l'état final en 200 ms
      let skipped = false
      const skip = () => {
        if (skipped || finished) return
        skipped = true
        anims.forEach((a) => {
          const end = a.effect.getComputedTiming().endTime
          const left = end - (a.currentTime ?? 0)
          if (left > SKIP_MS) a.playbackRate = left / SKIP_MS
        })
      }
      // Défilement bloqué pendant l'intro (1,4 s au plus), sans masquer la barre de défilement.
      // Les écouteurs sont retirés par cleanup() : le défilement revient toujours.
      let locked = true
      timers.push(setTimeout(() => { locked = false }, SCROLL_LOCK_MS))
      const onScrollIntent = (e) => {
        if (locked && e.cancelable) e.preventDefault()
        skip()
      }
      const onKey = (e) => {
        if (locked && SCROLL_KEYS.has(e.key)) e.preventDefault()
        skip()
      }
      const opts = { passive: false, capture: true }
      on(window, 'wheel', onScrollIntent, opts)
      on(window, 'touchmove', onScrollIntent, opts)
      on(window, 'keydown', onKey, opts)
      on(window, 'pointerdown', skip, true)
    } catch {
      // Quoi qu'il arrive pendant la mise en place : page normale, défilement libre
      finish()
    }

    return teardown
  }, [rootRef])

  if (done) return null
  return createPortal(
    // Calque purement visuel : ne reçoit aucun clic (pointer-events: none), démonté à la fin
    <div className="ld-intro" aria-hidden="true" />,
    document.body,
  )
}

import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// =====================================================================
//  Séquence d'ouverture de la landing : « de flou à net » (≈ 1,4 s, une fois par visite)
//  La clarté se répand depuis le centre de l'écran : la page apparaît dans un cercle
//  qui s'ouvre, le fond et les cartes passent du flou au net, « Clario » est balayé
//  par un faisceau et « AI » s'allume.
//  Tout est en place dès le départ : seuls transform, opacity, filter et clip-path bougent.
// =====================================================================

const SEEN_KEY = 'clario-intro-vue'
const SKIP_MS = 200
const SCROLL_LOCK_MS = 1400
const SCROLL_KEYS = new Set([' ', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

const SPREAD = 'cubic-bezier(.65, 0, .35, 1)'
const SETTLE = 'cubic-bezier(.16, 1, .3, 1)'

/** À lire une seule fois, au premier rendu de la landing. */
export function shouldPlayIntro() {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  try {
    return !window.sessionStorage.getItem(SEEN_KEY)
  } catch {
    return false
  }
}

/** `rootRef` : la racine `.ld` de la landing (révélée par le cercle). */
export default function LandingIntro({ rootRef }) {
  const layerRef = useRef(null)
  const [done, setDone] = useState(false)

  useLayoutEffect(() => {
    const root = rootRef.current
    const layer = layerRef.current
    if (!root || !layer) return undefined
    try { window.sessionStorage.setItem(SEEN_KEY, '1') } catch { /* navigation privée */ }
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

    root.classList.add('intro-on')

    const anims = []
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

    // Fin : on rend la page telle quelle (états finaux = styles normaux)
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      unlisten()
      root.classList.remove('intro-on')
      anims.forEach((a) => a.cancel())
      setDone(true)
    }
    Promise.all(anims.map((a) => a.finished)).then(finish, () => {})

    // Un clic, une touche ou un défilement : tout rejoint l'état final en 200 ms
    let skipped = false
    const skip = () => {
      if (skipped || finished) return
      skipped = true
      layer.style.pointerEvents = 'none'
      anims.forEach((a) => {
        const end = a.effect.getComputedTiming().endTime
        const left = end - (a.currentTime ?? 0)
        if (left > SKIP_MS) a.playbackRate = left / SKIP_MS
      })
    }
    // Défilement bloqué pendant l'intro (2 s au plus), sans masquer la barre de défilement
    let locked = true
    const unlockTimer = setTimeout(() => { locked = false }, SCROLL_LOCK_MS)
    const onScrollIntent = (e) => {
      if (locked && e.cancelable) e.preventDefault()
      skip()
    }
    const onKey = (e) => {
      if (locked && SCROLL_KEYS.has(e.key)) e.preventDefault()
      skip()
    }
    const opts = { passive: false, capture: true }
    window.addEventListener('wheel', onScrollIntent, opts)
    window.addEventListener('touchmove', onScrollIntent, opts)
    window.addEventListener('keydown', onKey, opts)
    window.addEventListener('pointerdown', skip, true)
    function unlisten() {
      clearTimeout(unlockTimer)
      window.removeEventListener('wheel', onScrollIntent, opts)
      window.removeEventListener('touchmove', onScrollIntent, opts)
      window.removeEventListener('keydown', onKey, opts)
      window.removeEventListener('pointerdown', skip, true)
    }

    return () => {
      if (finished) return
      finished = true
      unlisten()
      root.classList.remove('intro-on')
      anims.forEach((a) => a.cancel())
    }
  }, [rootRef])

  if (done) return null
  return createPortal(
    // Calque vide : il intercepte les clics tant que la page n'est pas révélée
    <div ref={layerRef} className="ld-intro" aria-hidden="true" />,
    document.body,
  )
}

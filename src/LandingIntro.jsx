import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ClarioSymbol } from './ClarioLogo.jsx'

// =====================================================================
//  Séquence d'ouverture de la landing : « de flou à net » (≈ 2 s, une fois par visite)
//  La spirale se dessine, le point vert s'allume, puis la clarté se répand depuis le
//  point : la page apparaît dans un cercle qui s'ouvre, le fond et les cartes passent
//  du flou au net, et le symbole rejoint sa place dans la barre de navigation.
//  Tout est en place dès le départ : seuls transform, opacity, filter et clip-path bougent.
// =====================================================================

const SEEN_KEY = 'clario-intro-vue'
const SKIP_MS = 200
const SCROLL_LOCK_MS = 2000
const SCROLL_KEYS = new Set([' ', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

const DRAW = 'cubic-bezier(.6, 0, .2, 1)'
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
    const mark = layer?.querySelector('svg')
    if (!root || !layer || !mark) return undefined
    try { window.sessionStorage.setItem(SEEN_KEY, '1') } catch { /* navigation privée */ }
    // Fond #0B0B0C dès la première image (Landing l'ajoute aussi, mais après l'affichage)
    document.body.classList.add('landing-body')

    const phone = window.matchMedia?.('(max-width: 639.98px)').matches
    const blurBg = phone ? 6 : 14
    const blurCard = phone ? 6 : 12

    const q = (sel) => root.querySelector(sel)
    const navSymbol = q('.ld-logo svg')
    const navName = q('.ld-logo .cl-name')
    const navAI = q('.ld-logo .cl-ai')
    const mosaic = q('.ld-mosaic')
    const lightCard = q('.ld-hero-card')
    const darkCard = q('.ld-start-card')
    const navLinks = [q('.ld-links'), q('.ld-nav-actions')].filter(Boolean)
    const dot = mark.querySelector('.cl-dot')
    const halo = mark.querySelector('.cl-halo')
    const spiral = mark.querySelector('.cl-draw')

    // Mesures avant toute animation (FLIP + centre du cercle)
    const from = mark.getBoundingClientRect()
    const to = navSymbol?.getBoundingClientRect()
    const dotBox = dot.getBoundingClientRect()
    const rootBox = root.getBoundingClientRect()
    const cx = dotBox.left + dotBox.width / 2
    const cy = dotBox.top + dotBox.height / 2
    const ox = cx - rootBox.left
    const oy = cy - rootBox.top
    const radius = 1.5 * Math.hypot(window.innerWidth, window.innerHeight) / Math.SQRT2

    root.classList.add('intro-on')

    const anims = []
    const play = (el, keyframes, options) => {
      if (!el) return
      anims.push(el.animate(keyframes, { fill: 'both', ...options }))
    }

    // 1. 0 → 0,8 s : la spirale se dessine
    play(spiral, [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 800, easing: DRAW })
    // 2. 0,8 s : le point s'allume, le halo pulse une fois
    play(dot, [
      { opacity: 0, transform: 'scale(.2)' },
      { opacity: 1, transform: 'scale(1.4)', offset: 0.6 },
      { opacity: 1, transform: 'scale(1)' },
    ], { delay: 800, duration: 500, easing: 'ease-out' })
    play(halo, [
      { opacity: 0, transform: 'scale(.4)' },
      { opacity: 0.8, transform: 'scale(1.8)', offset: 0.4 },
      { opacity: 0, transform: 'scale(2.4)' },
    ], { delay: 820, duration: 700, easing: 'ease-out' })
    // 3. 0,9 → 1,6 s : la clarté se répand depuis le point
    play(root, [
      { clipPath: `circle(0px at ${ox}px ${oy}px)` },
      { clipPath: `circle(${radius}px at ${ox}px ${oy}px)` },
    ], { delay: 900, duration: 700, easing: SPREAD })
    play(mosaic, [
      { filter: `blur(${blurBg}px) grayscale(1) brightness(.6)` },
      { filter: 'blur(0px) grayscale(0) brightness(1)' },
    ], { delay: 900, duration: 700, easing: SPREAD })
    // 4. 1,2 → 1,7 s : le symbole rejoint la barre (FLIP), « Clario » balayé, « AI » s'allume
    if (to) {
      const dx = to.left - from.left
      const dy = to.top - from.top
      const s = to.width / from.width
      play(mark, [
        { transform: 'translate(0, 0) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
      ], { delay: 1200, duration: 500, easing: SETTLE })
    }
    play(mark, [{ opacity: 1 }, { opacity: 0 }], { delay: 1700, duration: 1 })
    play(navSymbol, [{ opacity: 0 }, { opacity: 1 }], { delay: 1700, duration: 1 })
    play(navName, [{ maskPosition: '100% 0' }, { maskPosition: '0% 0' }], { delay: 1200, duration: 500, easing: 'linear' })
    play(navAI, [
      { opacity: 0, filter: 'drop-shadow(0 0 0 rgba(198, 244, 50, 0))' },
      { opacity: 1, filter: 'drop-shadow(0 0 8px rgba(198, 244, 50, .9))', offset: 0.45 },
      { opacity: 1, filter: 'drop-shadow(0 0 0 rgba(198, 244, 50, 0))' },
    ], { delay: 1700, duration: 450, easing: 'ease-out' })
    // 5. 1,3 → 2 s : les cartes du hero passent du flou au net, puis la navigation
    const sharpen = [
      { filter: `blur(${blurCard}px)`, opacity: 0, transform: 'scale(.96)' },
      { filter: 'blur(0px)', opacity: 1, transform: 'scale(1)' },
    ]
    play(lightCard, sharpen, { delay: 1300, duration: 700, easing: SETTLE })
    play(darkCard, sharpen, { delay: 1450, duration: 700, easing: SETTLE })
    navLinks.forEach((el) => play(el, [{ opacity: 0 }, { opacity: 1 }], { delay: 1600, duration: 400, easing: 'ease-out' }))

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
    <div ref={layerRef} className="ld-intro" aria-hidden="true">
      <ClarioSymbol size={120} />
    </div>,
    document.body,
  )
}

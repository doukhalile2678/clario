// Animations de la landing (docs/maquettes-v3/landing-animee.html), sans bibliothèque :
// une scène ne tourne que si elle est visible et l'onglet ouvert ; « Réduire les animations » respecté.
import { useEffect, useRef, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/** Vrai si l'utilisateur a demandé de réduire les animations (suit le réglage en direct). */
export function useReducedMotionPref() {
  const [calm, setCalm] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches)
  useEffect(() => {
    const m = window.matchMedia?.(QUERY)
    if (!m) return undefined
    const on = () => setCalm(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return calm
}

/**
 * Scène animée : play(pause, alive) tourne en boucle tant que le composant est monté.
 * pause(ms) attend ms, puis attend encore tant que la scène est cachée (hors écran ou onglet fermé).
 */
export function useScene(ref, enabled, play) {
  const playRef = useRef(play)
  playRef.current = play
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el) return undefined
    let alive = true
    let seen = false
    let wake = []
    const ok = () => seen && !document.hidden
    const ring = () => { if (ok()) wake.splice(0).forEach((r) => r()) }
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; ring() }, { threshold: 0.25 })
    io.observe(el)
    document.addEventListener('visibilitychange', ring)
    const pause = async (ms) => {
      await new Promise((r) => setTimeout(r, ms))
      if (alive && !ok()) await new Promise((r) => wake.push(r))
    }
    ;(async () => { while (alive) await playRef.current(pause, () => alive) })()
    return () => {
      alive = false
      io.disconnect()
      document.removeEventListener('visibilitychange', ring)
      wake.splice(0).forEach((r) => r())
      wake = []
    }
  }, [ref, enabled])
}

/** Apparition au défilement : ajoute « in » aux éléments [data-rv] du conteneur quand ils entrent à l'écran. */
export function useReveal(rootRef, calm) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const items = [...root.querySelectorAll('[data-rv]')]
    if (calm) { items.forEach((el) => el.classList.add('in')); return undefined }
    root.classList.add('lp-motion')
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return
      io.unobserve(e.target)
      e.target.classList.add('in')
    }), { threshold: 0.18 })
    items.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [rootRef, calm])
}

/** Section visible au milieu de l'écran (lien du menu souligné). */
export function useSectionSpy(ids) {
  const [here, setHere] = useState(null)
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) setHere(e.target.id)
      else setHere((h) => (h === e.target.id ? null : h))
    }), { rootMargin: '-45% 0px -50% 0px' })
    ids.forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [ids])
  return here
}

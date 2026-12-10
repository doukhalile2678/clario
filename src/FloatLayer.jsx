import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_ON_SCREEN = 40

let nextId = 0

/** Emojis des réactions apparues entre deux lectures (compteurs qui augmentent). */
export function newReactionEmojis(prev, next, max = 15) {
  const fresh = []
  for (const [qid, counts] of Object.entries(next)) {
    for (const [emoji, v] of Object.entries(counts)) {
      const diff = v.total - (prev[qid]?.[emoji]?.total ?? 0)
      for (let i = 0; i < diff && fresh.length < max; i++) fresh.push(emoji)
    }
  }
  return fresh
}

/**
 * Emojis qui montent comme dans un live. spawn(['👍','🔥'], onEach)
 * étale les arrivées groupées sur 1 à 2 s et limite à 40 emojis à l'écran.
 */
export function useFloats() {
  const [items, setItems] = useState([])
  const onScreen = useRef(0)
  const timers = useRef([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const spawn = useCallback((emojis, onEach) => {
    const n = emojis.length
    const spread = n > 1 ? 1000 + Math.min(1000, (n - 1) * 100) : 0
    emojis.forEach((emoji) => {
      timers.current.push(setTimeout(() => {
        if (onScreen.current >= MAX_ON_SCREEN) return
        onScreen.current += 1
        setItems((list) => [...list, {
          id: ++nextId,
          emoji,
          dur: 2500 + Math.random() * 1000,      // 2,5 à 3,5 s
          drift: 10 + Math.random() * 24,        // amplitude de l'oscillation
          wobble: 550 + Math.random() * 500,     // vitesse de l'oscillation
          x: Math.random() * 70,                 // départ un peu décalé
          size: 34 + Math.random() * 22,         // taille aléatoire
        }])
        onEach?.(emoji)
      }, n > 1 ? Math.random() * spread : 0))
    })
  }, [])

  const done = useCallback((id) => {
    onScreen.current = Math.max(0, onScreen.current - 1)
    setItems((list) => list.filter((it) => it.id !== id))
  }, [])

  return { items, spawn, done }
}

// contained : la couche reste dans son conteneur (aperçu de la landing) au lieu de couvrir l'écran
export default function FloatLayer({ items, onDone, contained = false }) {
  return (
    <div className={`float-layer${contained ? ' contained' : ''}`} aria-hidden="true">
      {items.map((it) => (
        <span
          key={it.id}
          className="float-item"
          style={{
            '--dur': `${it.dur}ms`,
            '--drift': `${it.drift}px`,
            '--wobble': `${it.wobble}ms`,
            '--x': `${it.x}px`,
            fontSize: `${it.size}px`,
          }}
          onAnimationEnd={(e) => { if (e.target === e.currentTarget) onDone(it.id) }}
        >
          <span className="float-wobble">{it.emoji}</span>
        </span>
      ))}
    </div>
  )
}

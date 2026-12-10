// =====================================================================
//  Simulations locales pour la landing : AUCUN appel à Supabase, AUCUN son.
//  Elles alimentent les vrais composants (LostRing, QuestionWall, ThemesPanel).
// =====================================================================
import { useEffect, useState } from 'react'
import { MIN_SCAN_MS, revealDuration } from './analysisTiming.js'

const MINUTE = 60_000
const at = (minutesAgo) => new Date(Date.now() - minutesAgo * MINUTE).toISOString()
const r = (counts) =>
  Object.fromEntries(Object.entries(counts).map(([emoji, total]) => [emoji, { total, mine: false }]))

// ---------- Bloc 1 : jauge ----------
const RING_TOTAL = 200
const RING_LOW = 8
const RING_HIGH = 60

// ---------- Bloc 2 : mur des questions ----------
const WALL_QUESTIONS = [
  { id: 'w1', texte: 'Pourquoi faut-il un cas de base dans une fonction récursive ?', created_at: at(9) },
  { id: 'w2', texte: 'Comment factorielle(3) se déroule étape par étape ?', created_at: at(8) },
  { id: 'w3', texte: 'Récursif ou itératif : lequel choisir ?', created_at: at(7) },
  { id: 'w4', texte: 'Que se passe-t-il dans la pile d’appels ?', created_at: at(5) },
  { id: 'w5', texte: 'Peut-on écrire une récursion infinie sans planter ?', created_at: at(3) },
]
const WALL_START = {
  w1: r({ '👍': 7, '🤯': 2 }),
  w2: r({ '👍': 3, '🤯': 1 }),
  w3: r({ '👍': 4, '💡': 2 }),
  w4: r({ '🔥': 2, '👍': 1 }),
  w5: r({ '👍': 1 }),
}
const WALL_FINAL = {
  w1: r({ '👍': 7, '🤯': 2 }),
  w2: r({ '👍': 5, '🤯': 6, '🔥': 2 }),
  w3: r({ '👍': 4, '💡': 2 }),
  w4: r({ '🔥': 3, '👍': 1 }),
  w5: r({ '👍': 1 }),
}
const WALL_RESET_SCORE = 40
const EMOJI_POOL = ['👍', '👍', '🤯', '🤯', '🔥', '💡']

// ---------- Bloc 3 : analyse IA ----------
const AI_QUESTIONS = [
  { id: 'a1', texte: 'Comment factorielle(3) se déroule étape par étape ?', created_at: at(14) },
  { id: 'a2', texte: 'Pourquoi faut-il un cas de base ?', created_at: at(13) },
  { id: 'a3', texte: 'Dans quel ordre les appels se terminent-ils ?', created_at: at(12) },
  { id: 'a4', texte: 'Récursif ou itératif : lequel est le plus rapide ?', created_at: at(11) },
  { id: 'a5', texte: 'Que se passe-t-il si on oublie la condition d’arrêt ?', created_at: at(9) },
  { id: 'a6', texte: 'Peut-on transformer toute récursion en boucle ?', created_at: at(7) },
  { id: 'a7', texte: 'C’est quoi exactement la pile d’appels ?', created_at: at(5) },
  { id: 'a8', texte: 'Le partiel, c’est quand ?', created_at: at(2) },
]
const AI_REACTIONS = {
  a1: r({ '👍': 5, '🤯': 4 }),
  a2: r({ '👍': 4 }),
  a3: r({ '🤯': 2, '👍': 1 }),
  a4: r({ '👍': 3, '💡': 1 }),
  a5: r({ '👍': 3, '🔥': 1 }),
  a6: r({ '💡': 2 }),
  a7: r({ '👍': 2, '🤯': 1 }),
  a8: r({ '🔥': 1 }),
}
const AI_THEMES = [
  { id: 't1', titre: 'Déroulé de la récursion', resume: 'Les étudiants veulent voir les appels s’empiler puis se dépiler sur un exemple.', question_ids: ['a1', 'a3', 'a7'] },
  { id: 't2', titre: 'Cas de base', resume: 'Le rôle de la condition d’arrêt et ce qui arrive sans elle.', question_ids: ['a2', 'a5'] },
  { id: 't3', titre: 'Récursif ou itératif', resume: 'Quand préférer une boucle, et à quel coût.', question_ids: ['a4', 'a6'] },
  { id: 't4', titre: 'Hors sujet', resume: 'Question sans lien avec le cours.', question_ids: ['a8'] },
]
const AI_CYCLE_MS = 12_000
const AI_SCAN_MS = Math.max(MIN_SCAN_MS, 2400)
const AI_IDLE_MS = 1200

function initialState(scenario, reduced) {
  switch (scenario) {
    case 'ring':
      return { lost: Math.round(((reduced ? RING_HIGH : RING_LOW) / 100) * RING_TOTAL), total: RING_TOTAL }
    case 'wall':
      return { questions: WALL_QUESTIONS, reactions: reduced ? WALL_FINAL : WALL_START }
    case 'analysis':
      return {
        questions: AI_QUESTIONS,
        reactions: AI_REACTIONS,
        themes: AI_THEMES,
        phase: reduced ? 'done' : 'idle', // idle → scanning → revealing → done
        cycle: 0,
      }
    default:
      return {}
  }
}

const RUNNERS = {
  // 8 % → 60 %, pause, redescente, pause… en boucle
  ring({ setState, later }) {
    let pct = RING_LOW
    const set = () => setState((s) => ({ ...s, lost: Math.round((pct / 100) * RING_TOTAL) }))
    const up = () => {
      pct = Math.min(RING_HIGH, pct + 4 + Math.random() * 4)
      set()
      later(pct >= RING_HIGH ? down : up, pct >= RING_HIGH ? 3500 : 450)
    }
    const down = () => {
      pct = Math.max(RING_LOW, pct - 5 - Math.random() * 4)
      set()
      later(pct <= RING_LOW ? up : down, pct <= RING_LOW ? 2000 : 450)
    }
    later(up, 600)
  },

  // Une réaction toutes les 2 à 3 s sur une question au hasard
  wall({ setState, later }) {
    const tick = () => {
      setState((s) => {
        const score = (c) => Object.entries(c ?? {}).reduce((n, [e, v]) => n + v.total * (e === '🤯' ? 2 : 1), 0)
        if (Object.values(s.reactions).some((c) => score(c) >= WALL_RESET_SCORE)) {
          return { ...s, reactions: WALL_START }
        }
        const ranked = [...s.questions].sort((a, b) => score(s.reactions[b.id]) - score(s.reactions[a.id]))
        // Plutôt une question qui n'est pas en tête, pour voir des remontées
        const pool = Math.random() < 0.8 ? ranked.slice(1) : ranked
        const q = pool[Math.floor(Math.random() * pool.length)]
        const emoji = EMOJI_POOL[Math.floor(Math.random() * EMOJI_POOL.length)]
        const counts = { ...(s.reactions[q.id] ?? {}) }
        counts[emoji] = { total: (counts[emoji]?.total ?? 0) + 1, mine: false }
        return { ...s, reactions: { ...s.reactions, [q.id]: counts } }
      })
      later(tick, 2000 + Math.random() * 1000)
    }
    later(tick, 1200)
  },

  // Effet d'analyse rejoué toutes les ~12 s
  analysis({ setState, later }) {
    const run = () => {
      setState((s) => ({ ...s, phase: 'idle' }))
      later(() => setState((s) => ({ ...s, phase: 'scanning' })), AI_IDLE_MS)
      later(() => setState((s) => ({ ...s, phase: 'revealing' })), AI_IDLE_MS + AI_SCAN_MS)
      later(
        () => setState((s) => ({ ...s, phase: 'done', cycle: s.cycle + 1 })),
        AI_IDLE_MS + AI_SCAN_MS + revealDuration(AI_QUESTIONS.length),
      )
      later(run, AI_CYCLE_MS)
    }
    run()
  },
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * scenario : 'ring' | 'wall' | 'analysis'
 * active   : la simulation ne tourne que lorsque le bloc est visible
 * Avec prefers-reduced-motion : état final fixe, aucune minuterie.
 */
export default function useDemoSimulation(scenario, active) {
  const [reduced] = useState(prefersReducedMotion)
  const [state, setState] = useState(() => initialState(scenario, reduced))

  useEffect(() => {
    if (!active || reduced) return
    const timers = new Set()
    const later = (fn, ms) => {
      const t = setTimeout(() => { timers.delete(t); fn() }, ms)
      timers.add(t)
    }
    RUNNERS[scenario]?.({ setState, later })
    return () => timers.forEach(clearTimeout)
  }, [scenario, active, reduced])

  return { ...state, reduced }
}

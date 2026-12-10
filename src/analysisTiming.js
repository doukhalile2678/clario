// Temps de l'effet d'analyse IA, partagés par l'écran prof et la démo de la landing
export const MIN_SCAN_MS = 2000      // le scan dure au moins 2 s
export const REVEAL_STEP_MS = 80     // écart entre deux questions qui redeviennent nettes
export const MAX_REVEAL_STAGGER = 30

export function revealDuration(questionCount) {
  return Math.min(questionCount, MAX_REVEAL_STAGGER) * REVEAL_STEP_MS + 700
}

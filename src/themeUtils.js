// Couleurs et priorités des thèmes, partagées par le mur et le bloc Thèmes
import { pointsOf } from './reactions.js'

export const THEME_COLORS = [
  { bg: '#C6F432', fg: '#1A2000' },
  { bg: '#FBBF24', fg: '#3A2600' },
  { bg: '#38BDF8', fg: '#04202E' },
  { bg: '#C4B5FD', fg: '#1E1040' },
]
export const OTHER_COLOR = { bg: '#E5E7E0', fg: '#3A404C' }
// Bloc « Organisation » : couleur à part, jamais une couleur de priorité
export const ORG_COLOR = { bg: '#DCE3F5', fg: '#1F2A4A' }

// Les 3 catégories de l'analyse IA (colonne themes.kind)
export const KIND_SUBJECT = 'sujet'
export const KIND_ORG = 'organisation'
export const KIND_OFF = 'hors_sujet'

export function isOffTopic(theme) {
  return kindOf(theme) === KIND_OFF
}

/** Catégorie d'un bloc ; les anciennes analyses (« Hors sujet » en titre) restent comprises. */
export function kindOf(theme) {
  if (theme.kind === KIND_ORG || theme.kind === KIND_OFF) return theme.kind
  return /^hors[\s-]*sujet$/i.test((theme.titre ?? '').trim()) ? KIND_OFF : KIND_SUBJECT
}

/**
 * Sépare les blocs d'une séance : thèmes du cours, et les questions (ids) « Organisation »
 * et « Hors sujet » (plusieurs anciens blocs du même genre sont réunis).
 */
export function splitThemes(themes) {
  const subject = []
  const organisation = []
  const offTopic = []
  for (const t of themes) {
    const kind = kindOf(t)
    if (kind === KIND_ORG) organisation.push(...(t.question_ids ?? []))
    else if (kind === KIND_OFF) offTopic.push(...(t.question_ids ?? []))
    else subject.push(t)
  }
  return { subject, organisation, offTopic }
}

/**
 * Thèmes du cours seulement (« Organisation » et « Hors sujet » ne comptent pas dans les
 * priorités) : priorité = nombre de questions + points des réactions (🤯 = 2, voir reactions.js,
 * les mêmes quel que soit le style de la salle). Ajoute la couleur.
 */
export function rankThemes(themes, reactions) {
  const sorted = splitThemes(themes).subject
    .map((t) => {
      const totals = {}
      let reactionPoints = 0
      for (const qid of t.question_ids ?? []) {
        for (const [emoji, v] of Object.entries(reactions[qid] ?? {})) {
          totals[emoji] = (totals[emoji] ?? 0) + v.total
          reactionPoints += v.total * pointsOf(emoji)
        }
      }
      const count = t.question_ids?.length ?? 0
      return { ...t, count, totals, priority: count + reactionPoints }
    })
    .sort((a, b) => b.priority - a.priority)

  return sorted.map((t, i) => ({ ...t, color: THEME_COLORS[i] ?? OTHER_COLOR }))
}

/**
 * Étiquette de chaque question sur le mur :
 * { [question_id]: { label, color, kind, themeId? } }.
 * organisation et offTopic : listes d'ids venues de splitThemes().
 */
export function questionTags(rankedThemes, organisation = [], offTopic = []) {
  const tags = {}
  for (const id of offTopic) tags[id] = { label: 'Hors sujet', color: OTHER_COLOR, kind: KIND_OFF }
  for (const id of organisation) tags[id] = { label: 'Organisation', color: ORG_COLOR, kind: KIND_ORG }
  for (const t of rankedThemes) {
    for (const id of t.question_ids ?? []) tags[id] = { label: t.titre, color: t.color, kind: KIND_SUBJECT, themeId: t.id }
  }
  return tags
}

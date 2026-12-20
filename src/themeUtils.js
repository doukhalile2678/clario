// Couleurs et priorités des thèmes, partagées par le mur et le bloc Thèmes
import { pointsOf } from './reactions.js'

// Variables de index.html (claires ou sombres selon le thème)
export const THEME_COLORS = [
  { bg: 'var(--lime)', fg: 'var(--ink)' },
  { bg: 'var(--mint)', fg: 'var(--accent)' },
  { bg: 'var(--live)', fg: 'var(--livetx)' },
  { bg: 'var(--hover)', fg: 'var(--text2)' },
]
export const OTHER_COLOR = { bg: 'var(--hover)', fg: 'var(--muted)' }
// Bloc « Organisation » : couleur à part, jamais une couleur de priorité
export const ORG_COLOR = { bg: 'var(--paused-bg)', fg: 'var(--paused-tx)' }

// Les 3 catégories de l'analyse IA (colonne themes.kind)
export const KIND_SUBJECT = 'sujet'
export const KIND_ORG = 'organisation'
export const KIND_OFF = 'hors_sujet'

export function isOffTopic(theme) {
  return kindOf(theme) === KIND_OFF
}

/**
 * Une question peut-elle recevoir « Priorité » et la mise en avant de la 1re place ?
 * Seulement si elle n'est pas répondue et qu'elle est « dans le sujet » ou pas encore analysée.
 * Organisation et Hors sujet gardent leur place dans le mur, sans jamais être mises en avant.
 */
export function canLead(q, tags) {
  if (!q || q.answered_at) return false
  const kind = tags?.[q.id]?.kind
  return kind !== KIND_ORG && kind !== KIND_OFF
}

/**
 * Groupe d'une question dans le mur, de haut en bas : 0 dans le sujet ou pas encore analysée,
 * 1 Organisation, 2 Hors sujet, 3 répondue. Dans un groupe : réactions puis ancienneté.
 */
export function wallGroupOf(q, tags) {
  if (q.answered_at) return 3
  const kind = tags?.[q.id]?.kind
  return kind === KIND_OFF ? 2 : kind === KIND_ORG ? 1 : 0
}

/** Identifiant de la question mise en avant dans une liste déjà classée (ou null). */
export function leadIdOf(list, tags) {
  return list.find((q) => canLead(q, tags))?.id ?? null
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

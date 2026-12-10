// Couleurs et priorités des thèmes, partagées par le mur et le bloc Thèmes
export const THEME_COLORS = [
  { bg: '#C6F432', fg: '#1A2000' },
  { bg: '#FBBF24', fg: '#3A2600' },
  { bg: '#38BDF8', fg: '#04202E' },
  { bg: '#C4B5FD', fg: '#1E1040' },
]
export const OTHER_COLOR = { bg: '#E5E7E0', fg: '#3A404C' }

const points = (emoji) => (emoji === '🤯' ? 2 : 1)

export function isOffTopic(theme) {
  return /^hors[\s-]*sujet$/i.test((theme.titre ?? '').trim())
}

/** Priorité = nombre de questions + points des réactions (🤯 = 2). Ajoute la couleur. */
export function rankThemes(themes, reactions) {
  const sorted = themes
    .map((t) => {
      const totals = {}
      let reactionPoints = 0
      for (const qid of t.question_ids ?? []) {
        for (const [emoji, v] of Object.entries(reactions[qid] ?? {})) {
          totals[emoji] = (totals[emoji] ?? 0) + v.total
          reactionPoints += v.total * points(emoji)
        }
      }
      const count = t.question_ids?.length ?? 0
      return { ...t, count, totals, priority: count + reactionPoints, offTopic: isOffTopic(t) }
    })
    .sort((a, b) => b.priority - a.priority)

  let colorIndex = 0
  return sorted.map((t) => ({
    ...t,
    color: t.offTopic ? OTHER_COLOR : (THEME_COLORS[colorIndex++] ?? OTHER_COLOR),
  }))
}

/** { [question_id]: { label, color, offTopic } } */
export function questionTags(rankedThemes) {
  const tags = {}
  for (const t of rankedThemes) {
    for (const id of t.question_ids ?? []) tags[id] = { label: t.titre, color: t.color, offTopic: t.offTopic }
  }
  return tags
}

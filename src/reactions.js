// Réactions aux questions : la même liste que la base (migration-reactions.sql).
// L'emoji sert d'identifiant (enregistré dans reactions.emoji) ; l'appli l'affiche en emoji
// ou en mot selon le réglage de la salle. Les points ne dépendent jamais du style : le
// classement des questions est le même en Sobre, Classique, Animé ou Personnalisé.
export const REACTIONS = [
  { id: '👍', mot: 'Moi aussi', points: 1 },
  { id: '🤯', mot: 'Pas compris', points: 2 },
  { id: '🔥', mot: 'À l’examen\u00a0?', points: 1 },
  { id: '🙋', mot: 'Un exemple\u00a0?', points: 1 },
  { id: '🔁', mot: 'Réexpliquer', points: 1 },
]
export const REACTION_IDS = REACTIONS.map((r) => r.id)
// Réactions retirées (migration-sans-presque.sql) : plus proposées ni envoyables, mais celles
// déjà envoyées gardent leur mot et leurs points dans l'historique et le classement.
const RETIRED = [
  { id: '💡', mot: 'Presque', points: 1 },
]
const BY_ID = new Map([...REACTIONS, ...RETIRED].map((r) => [r.id, r]))
const ACTIVE = new Set(REACTION_IDS)

export const MAX_CHOICES = 5
export const BASE_CHOICES = ['👍', '🤯', '🔥', '🙋']

// Les 3 styles de la création de salle (et du panneau rapide de la séance)
export const STYLES = [
  { key: 'sobre', label: 'Sobre', hint: 'Des mots, compteurs discrets', choices: BASE_CHOICES, labels: 'mot', screen: 'discretes' },
  { key: 'classique', label: 'Classique', hint: 'Emojis, compteurs discrets', choices: BASE_CHOICES, labels: 'emoji', screen: 'discretes' },
  { key: 'anime', label: 'Animé', hint: 'Emojis qui flottent à l’écran', choices: BASE_CHOICES, labels: 'emoji', screen: 'animees' },
]
export const DEFAULT_STYLE = 'classique'

// Affichage sur l'écran projeté
export const SCREENS = [
  { key: 'animees', label: 'Animées', hint: 'Emojis qui flottent, couronne de la 1re question' },
  { key: 'discretes', label: 'Discrètes', hint: 'Compteurs à côté des questions, sans animation' },
  { key: 'masquees', label: 'Masquées', hint: 'Rien à l’écran : elles servent seulement au classement' },
]
export const LABELS = [
  { key: 'emoji', label: 'Emojis' },
  { key: 'mot', label: 'Mots' },
]

const styleSettings = (s) => ({ choices: [...s.choices], labels: s.labels, screen: s.screen })
export const DEFAULT_SETTINGS = styleSettings(STYLES.find((s) => s.key === DEFAULT_STYLE))

/** Réglages du style key (pour la création de salle et le panneau rapide). */
export function settingsOfStyle(key) {
  return styleSettings(STYLES.find((s) => s.key === key) ?? STYLES.find((s) => s.key === DEFAULT_STYLE))
}

/** Colonnes de rooms → réglages ; valeurs absentes ou inconnues → Classique. */
export function readSettings(row) {
  const choices = Array.isArray(row?.reaction_choices)
    ? row.reaction_choices.filter((id) => ACTIVE.has(id)).slice(0, MAX_CHOICES)
    : []
  return {
    choices: choices.length ? choices : [...DEFAULT_SETTINGS.choices],
    labels: row?.reaction_labels === 'mot' ? 'mot' : 'emoji',
    screen: SCREENS.some((s) => s.key === row?.reaction_screen) ? row.reaction_screen : DEFAULT_SETTINGS.screen,
  }
}

/** Réglages → colonnes de rooms (création de salle). */
export const toColumns = (s) => ({ reaction_choices: s.choices, reaction_labels: s.labels, reaction_screen: s.screen })

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

/** Style correspondant aux réglages, ou null (Personnalisé). */
export function styleOf(s) {
  return STYLES.find((st) => sameList(st.choices, s.choices) && st.labels === s.labels && st.screen === s.screen)?.key ?? null
}

/** Remet les réactions choisies dans l'ordre du tableau. */
export const sortChoices = (ids) => REACTION_IDS.filter((id) => ids.includes(id))

export const pointsOf = (id) => BY_ID.get(id)?.points ?? 1
export const wordOf = (id) => BY_ID.get(id)?.mot ?? id

/** Texte d'une réaction : l'emoji, ou le mot (« Sobre »). */
export const reactionText = (id, labels) => (labels === 'mot' ? wordOf(id) : id)

/** Score de priorité d'une question : somme des points de ses réactions. */
export function scoreOf(counts) {
  let score = 0
  for (const [id, v] of Object.entries(counts ?? {})) score += (v?.total ?? 0) * pointsOf(id)
  return score
}

/** Réactions présentes dans des compteurs, dans l’ordre du tableau (puis les retirées et les inconnues). */
export function presentIds(counts) {
  const ids = Object.keys(counts ?? {}).filter((id) => counts[id]?.total > 0)
  return [...REACTION_IDS.filter((id) => ids.includes(id)), ...ids.filter((id) => !ACTIVE.has(id))]
}

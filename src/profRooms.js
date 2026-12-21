import { supabase } from './supabase.js'
import { DEFAULT_STYLE, STYLES, settingsOfStyle, toColumns } from './reactions.js'

/** Adresses des écrans prof d'une salle. */
export const profRoomPath = (id) => `/prof/salles/${id}`
export const sessionPath = (id) => `/prof/salles/${id}/seance`

// Création en cours depuis la landing : pendant ce temps, l'adresse / ne redirige pas
// vers « Mes salles » (le compte devient prof avant que la salle existe).
let creating = false
export const isCreatingRoom = () => creating
export function setCreatingRoom(value) { creating = value }

/** Message clair d'une erreur de la base (P0001 : message rédigé par la base). */
const dbMessage = (error, prefix) => (error.code === 'P0001' ? error.message : `${prefix} : ${error.message}`)

/** Style des nouvelles salles choisi dans « Mon compte » (métadonnées du compte), sinon Classique. */
export const defaultStyleOf = (meta) =>
  (STYLES.some((s) => s.key === meta?.default_reaction_style) ? meta.default_reaction_style : DEFAULT_STYLE)

/**
 * Nouvelle salle, avec le style de réactions choisi (Classique par défaut, modifiable ensuite).
 * Renvoie { room } ou { error }.
 */
export async function createRoom(titre, style = DEFAULT_STYLE) {
  const { data, error } = await supabase
    .from('rooms')
    .insert({ titre: titre.trim(), ...toColumns(settingsOfStyle(style)) })
    .select('id, code, titre')
    .single()
  if (error) return { error: dbMessage(error, 'Création impossible') }
  return { room: data }
}

/** Démarre une séance (sujet du jour facultatif ; une séance en pause reprend). Renvoie un message d'erreur, ou null. */
export async function startSession(roomId, subject = '') {
  const cleaned = typeof subject === 'string' ? subject.replace(/\s+/g, ' ').trim() : ''
  const { error } = await supabase.rpc('start_session',
    cleaned ? { p_room_id: roomId, p_subject: cleaned } : { p_room_id: roomId })
  return error ? dbMessage(error, 'Impossible de démarrer la séance') : null
}

/** Met en pause la séance ouverte. Renvoie un message d'erreur, ou null. */
export async function pauseSession(roomId) {
  const { error } = await supabase.rpc('pause_session', { p_room_id: roomId })
  if (!error) return null
  if (/pause_session/.test(error.message)) return 'La pause n’est pas encore activée sur le serveur (migration-pause.sql).'
  return dbMessage(error, 'Impossible de mettre en pause')
}

/** Reprend la séance en pause (la même séance). Renvoie un message d'erreur, ou null. */
export async function resumeSession(roomId) {
  const { error } = await supabase.rpc('resume_session', { p_room_id: roomId })
  if (!error) return null
  if (/resume_session/.test(error.message)) return 'La pause n’est pas encore activée sur le serveur (migration-pause.sql).'
  return dbMessage(error, 'Impossible de reprendre la séance')
}

/** Termine la séance ouverte (en direct ou en pause). Renvoie un message d'erreur, ou null. */
export async function endSession(roomId) {
  const { error } = await supabase.rpc('end_session', { p_room_id: roomId })
  return error ? `Impossible de terminer la séance : ${error.message}` : null
}

/** Prolonge d'1 h la séance ouverte (pas une salle d'essai). Renvoie un message d'erreur, ou null. */
export async function extendSession(roomId) {
  const { error } = await supabase.rpc('extend_session', { p_room_id: roomId })
  if (!error) return null
  if (/extend_session/.test(error.message)) return 'La prolongation n’est pas encore activée sur le serveur (migration-duree-seance.sql).'
  return dbMessage(error, 'Impossible de prolonger la séance')
}

/** Renomme une salle. Renvoie { titre } ou { error }. */
export async function renameRoom(room, next) {
  const clean = String(next ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return { error: 'Écrivez un nom.' }
  if (clean === room.titre) return { titre: clean }
  const { error } = await supabase.from('rooms').update({ titre: clean }).eq('id', room.id)
  if (error) return { error: dbMessage(error, 'Renommage impossible') }
  return { titre: clean }
}

/** Supprime une salle (confirmation demandée avant, par l'écran). Renvoie un message d'erreur, ou null. */
export async function deleteRoom(room) {
  const { error } = await supabase.from('rooms').delete().eq('id', room.id)
  return error ? dbMessage(error, 'Suppression impossible') : null
}

/** Lit toutes les lignes d'une requête, par pages de 1000 (limite du serveur). */
export async function fetchAll(build, page = 1000) {
  const rows = []
  for (let from = 0; ; from += page) {
    const { data, error } = await build().range(from, from + page - 1)
    if (error) return { data: rows, error }
    rows.push(...(data ?? []))
    if (!data || data.length < page) return { data: rows, error: null }
  }
}

/**
 * Chiffres d'une salle pour « Mes salles » et l'historique : une séance terminée sans aucune
 * question est cachée (ni comptée, ni listée). questions : lignes { session_id, answered_at, hidden_at }.
 */
export function roomStats(sessions, questions) {
  const asked = new Set(questions.map((q) => q.session_id))
  const kept = sessions.filter((s) => !s.ended_at || asked.has(s.id))
  // Chiffres de l'historique : séances terminées seulement (comme la page de la salle)
  const ended = new Set(kept.filter((s) => s.ended_at).map((s) => s.id))
  const visible = questions.filter((q) => !q.hidden_at && ended.has(q.session_id))
  const done = visible.filter((q) => q.answered_at).length
  return {
    sessions: ended.size,
    questions: visible.length,
    answeredPct: visible.length ? Math.round((done / visible.length) * 100) : 0,
    kept,
  }
}

/** Numéro d'une séance dans la salle (les séances terminées sans question ne comptent pas). */
export function sessionNumber(sessions, questions, sessionId) {
  const { kept } = roomStats(sessions, questions)
  const ordered = [...kept].sort((a, b) => new Date(a.started_at) - new Date(b.started_at))
  const i = ordered.findIndex((s) => s.id === sessionId)
  return i < 0 ? ordered.length + 1 : i + 1
}

/** « 12 min », « 1 h 05 » depuis iso. */
export function minutesSince(iso, now = Date.now()) {
  const min = Math.max(0, Math.floor((now - new Date(iso)) / 60000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

import { supabase } from './supabase.js'
import { DEFAULT_STYLE, settingsOfStyle, toColumns } from './reactions.js'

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

/**
 * Nouvelle salle (style Classique par défaut, modifiable ensuite).
 * Renvoie { room } ou { error }.
 */
export async function createRoom(titre) {
  const { data, error } = await supabase
    .from('rooms')
    .insert({ titre: titre.trim(), ...toColumns(settingsOfStyle(DEFAULT_STYLE)) })
    .select('id, code, titre')
    .single()
  if (error) return { error: dbMessage(error, 'Création impossible') }
  return { room: data }
}

/** Démarre une séance (sujet du jour facultatif). Renvoie un message d'erreur, ou null. */
export async function startSession(roomId, subject = '') {
  const cleaned = typeof subject === 'string' ? subject.replace(/\s+/g, ' ').trim() : ''
  const { error } = await supabase.rpc('start_session',
    cleaned ? { p_room_id: roomId, p_subject: cleaned } : { p_room_id: roomId })
  return error ? dbMessage(error, 'Impossible de démarrer la séance') : null
}

/** Renomme une salle (fenêtre de saisie). Renvoie le nouveau nom, ou null si rien n'a changé. */
export async function renameRoom(room) {
  const next = window.prompt('Nouveau nom de la matière :', room.titre)
  if (next === null) return null
  const clean = next.trim()
  if (!clean || clean === room.titre) return null
  const { error } = await supabase.from('rooms').update({ titre: clean }).eq('id', room.id)
  if (error) {
    window.alert(`Renommage impossible : ${error.message}`)
    return null
  }
  return clean
}

/** Supprime une salle après confirmation. Renvoie true si elle a été supprimée. */
export async function deleteRoom(room) {
  const ok = window.confirm(
    `Supprimer la salle « ${room.titre} » ?\n\nToutes ses séances, questions, réactions et thèmes seront supprimés définitivement. Le code ${room.code} ne fonctionnera plus.`)
  if (!ok) return false
  const { error } = await supabase.from('rooms').delete().eq('id', room.id)
  if (error) {
    window.alert(`Suppression impossible : ${error.message}`)
    return false
  }
  return true
}

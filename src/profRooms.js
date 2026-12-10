import { supabase } from './supabase.js'

/** Adresses des écrans prof d'une salle. */
export const profRoomPath = (id) => `/prof/salles/${id}`
export const sessionPath = (id) => `/prof/salles/${id}/seance`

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

import { useCallback, useState } from 'react'
import { supabase } from './supabase.js'

// « Mes cours » : toutes les salles rejointes sur ce téléphone
const ROOMS_KEY = 'clario_student_rooms'
const LEGACY_KEY = 'clario_student_room' // ancienne version : une seule salle

export function loadRooms() {
  try {
    const list = JSON.parse(localStorage.getItem(ROOMS_KEY))
    if (Array.isArray(list)) return list
  } catch { /* ignoré */ }
  try {
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY))
    if (old?.id) return [old]
  } catch { /* ignoré */ }
  return []
}

function saveRooms(list) {
  localStorage.setItem(ROOMS_KEY, JSON.stringify(list))
  localStorage.removeItem(LEGACY_KEY)
}

export const normalizeCode = (raw) => (raw ?? '').trim().toUpperCase()

/** Salle mémorisée qui correspond à un code (adresse /s/:code). */
export const findByCode = (list, code) => list.find((r) => normalizeCode(r.code) === normalizeCode(code))

/** Adresse de la salle côté étudiant. */
export const roomPath = (code) => `/s/${encodeURIComponent(normalizeCode(code))}`

async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return
  const { error } = await supabase.auth.signInAnonymously()
  if (error) throw error
}

/** Rejoint une salle par son code et la mémorise en tête de « Mes cours ». Renvoie la salle. */
export async function joinRoom(rawCode) {
  await ensureSession()
  const clean = normalizeCode(rawCode)
  const { data, error } = await supabase.rpc('join_room', { p_code: clean })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  // Code inconnu : aucune ligne (migration-audit.sql) ou erreur (version précédente de join_room)
  if (!row?.id) throw new Error(`Code de salle inconnu : ${clean}`)
  const joined = { ...row, code: clean }
  const list = loadRooms()
  saveRooms([joined, ...list.filter((r) => r.id !== joined.id)])
  return joined
}

/** Liste « Mes cours » en état React, enregistrée à chaque changement. */
export function useStudentRooms() {
  const [rooms, setRooms] = useState(loadRooms)
  const update = useCallback((fn) => {
    setRooms((list) => {
      const next = fn(list)
      saveRooms(next)
      return next
    })
  }, [])
  const reload = useCallback(() => setRooms(loadRooms()), [])
  return { rooms, update, reload }
}

import { useState } from 'react'
import { supabase } from './supabase.js'
import ProfRoom from './ProfRoom.jsx'
import RoomOffline from './RoomOffline.jsx'
import useRoomSessions from './useRoomSessions.js'
import { useRoomNudges } from './realtime.js'

// Une salle du prof : vue « hors séance » ou écran projeté de la séance en cours
export default function ProfRoomHub({ room, displayName, onBack, onLogout, onRename, onDelete }) {
  const { sessions, current, loaded, error, reload } = useRoomSessions(room.id)
  // Prévient les téléphones de la salle juste après une action du prof
  const nudge = useRoomNudges(room.id, () => reload())
  const [starting, setStarting] = useState(false)
  const [actionError, setActionError] = useState('')

  async function startSession() {
    setStarting(true)
    setActionError('')
    const { error } = await supabase.rpc('start_session', { p_room_id: room.id })
    setStarting(false)
    if (error) return setActionError(`Impossible de démarrer la séance : ${error.message}`)
    nudge('sessions')
    reload()
  }

  // Renvoie un message d'erreur, ou null si tout s'est bien passé
  async function endSession() {
    const ok = window.confirm(
      'Terminer la séance ?\n\nLes étudiants ne pourront plus signaler, poser de questions ni réagir. Les questions restent consultables dans l’historique.')
    if (!ok) return null
    const { error } = await supabase.rpc('end_session', { p_room_id: room.id })
    if (error) return `Impossible de terminer la séance : ${error.message}`
    if (current) localStorage.removeItem(`clario_phase_${current.id}`)
    nudge('sessions')
    reload()
    return null
  }

  if (!loaded) {
    return (
      <main className="page">
        {error ? <p className="error" role="alert">{error}</p> : <p className="info">Chargement de la salle…</p>}
        <button className="secondary small" onClick={onBack}>← Mes salles</button>
      </main>
    )
  }

  if (current) {
    // Numéro de la séance dans la matière (1 = la première)
    const number = sessions.filter((s) => new Date(s.started_at) <= new Date(current.started_at)).length
    return <ProfRoom key={current.id} room={room} session={current} sessionNumber={number} onEndSession={endSession} nudge={nudge} />
  }

  return (
    <RoomOffline
      room={room}
      sessions={sessions}
      displayName={displayName}
      onBack={onBack}
      onLogout={onLogout}
      onStart={startSession}
      starting={starting}
      error={actionError || error}
      onRename={onRename}
      onDelete={onDelete}
    />
  )
}

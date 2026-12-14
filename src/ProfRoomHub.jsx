import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfRoom from './ProfRoom.jsx'
import RoomOffline from './RoomOffline.jsx'
import useRoomSessions from './useRoomSessions.js'
import useReactionSettings from './useReactionSettings.js'
import { useRoomNudges } from './realtime.js'
import { signOutProf, useAuth, useProf } from './auth.jsx'
import usePageTitle from './pageTitle.js'
import { deleteRoom, profRoomPath, renameRoom, sessionPath } from './profRooms.js'
import Logo from './Logo.jsx'

/**
 * Réactions de la salle (réglages du prof) : enregistrées par le serveur, puis les
 * téléphones et les autres écrans de la salle sont prévenus (signal « room »).
 */
function useProfReactions(roomId, nudgeRef) {
  const reactions = useReactionSettings(roomId)
  const { save: saveSettings } = reactions
  const save = useCallback(async (next) => {
    const problem = await saveSettings(next)
    if (!problem) nudgeRef.current?.('room')
    return problem
  }, [saveSettings, nudgeRef])
  return { ...reactions, save }
}

/**
 * Salle lue d'après l'adresse /prof/salles/:id : seulement si elle appartient au prof connecté.
 * (La salle d'un autre prof donne « Cette salle n'existe pas », sans rien révéler.)
 */
function useProfRoom(id) {
  const { prof } = useProf()
  const { roomsVersion } = useAuth() // salle d'essai ajoutée au compte dans un autre onglet
  const profId = prof?.id
  const [state, setState] = useState({ room: null, error: '', loaded: false })

  useEffect(() => {
    let alive = true
    setState({ room: null, error: '', loaded: false })
    if (!profId) return () => { alive = false }
    supabase
      .from('rooms')
      .select('id, code, titre, created_at, is_trial, trial_expires_at')
      .eq('id', id)
      .eq('prof_id', profId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return
        setState({ room: data ?? null, error: error ? `Impossible de charger la salle : ${error.message}` : '', loaded: true })
      })
    return () => { alive = false }
  }, [id, profId, roomsVersion])

  const setRoom = useCallback((room) => setState((s) => ({ ...s, room })), [])
  return { ...state, setRoom }
}

function RoomMessage({ text, error }) {
  return (
    <main className="page">
      {/* Écran de chargement : le logo se dessine une fois */}
      {!error && <Logo size="lg" animated />}
      {error ? <p className="error" role="alert">{text}</p> : <p className="info">{text}</p>}
      <Link className="discreet" to="/prof">← Mes salles</Link>
    </main>
  )
}

function roomMessage({ loaded, error, room }) {
  if (!loaded) return <RoomMessage text="Chargement de la salle…" />
  if (error) return <RoomMessage text={error} error />
  if (!room) return <RoomMessage text="Cette salle n'existe pas ou a été supprimée." error />
  return null
}

// ---------- /prof/salles/:id : la salle hors séance (historique, démarrage) ----------
export function ProfRoomPage() {
  const { id } = useParams()
  const state = useProfRoom(id)
  usePageTitle(state.room?.titre ?? 'Salle')
  return roomMessage(state) ?? <RoomView room={state.room} onRoomChange={state.setRoom} />
}

function RoomView({ room, onRoomChange }) {
  const { displayName, trial } = useProf()
  const navigate = useNavigate()
  const { sessions, current, loaded, error, reload } = useRoomSessions(room.id)
  const nudgeRef = useRef(null)
  const reactions = useProfReactions(room.id, nudgeRef)
  // Prévient les téléphones de la salle juste après une action du prof
  const nudge = useRoomNudges(room.id, (what) => {
    if (what === 'room' || what === 'all') reactions.reload()
    if (what !== 'room') reload()
  })
  nudgeRef.current = nudge
  const [starting, setStarting] = useState(false)
  const [actionError, setActionError] = useState('')

  // Séance dépliée dans l'historique : ?seance=ID (« aucune » = tout replié ; absent = la plus récente)
  const [params, setParams] = useSearchParams()
  const seance = params.get('seance')
  const openSessionId = seance === null ? undefined : seance === 'aucune' ? null : seance
  const toggleSession = useCallback((sessionId) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('seance', sessionId ?? 'aucune')
      return next
    }, { replace: true })
  }, [setParams])

  // Sujet du jour facultatif (nettoyé et limité à 120 caractères par le serveur)
  async function startSession(subject) {
    setStarting(true)
    setActionError('')
    const cleaned = typeof subject === 'string' ? subject.replace(/\s+/g, ' ').trim() : ''
    const { error } = await supabase.rpc('start_session',
      cleaned ? { p_room_id: room.id, p_subject: cleaned } : { p_room_id: room.id })
    setStarting(false)
    if (error) return setActionError(`Impossible de démarrer la séance : ${error.message}`)
    nudge('sessions')
    navigate(sessionPath(room.id))
  }

  async function rename() {
    const titre = await renameRoom(room)
    if (titre) onRoomChange({ ...room, titre })
  }

  async function remove() {
    if (await deleteRoom(room)) navigate('/prof', { replace: true })
  }

  if (!loaded) {
    return error ? <RoomMessage text={error} error /> : <RoomMessage text="Chargement de la salle…" />
  }

  return (
    <RoomOffline
      room={room}
      sessions={sessions}
      current={current}
      displayName={displayName}
      trial={trial}
      onLogout={signOutProf}
      onStart={startSession}
      starting={starting}
      error={actionError || error}
      onRename={rename}
      onDelete={remove}
      openSessionId={openSessionId}
      onToggleSession={toggleSession}
      reactionSettings={reactions.settings}
      onSaveReactions={reactions.save}
    />
  )
}

// ---------- /prof/salles/:id/seance : la séance en cours (Accueil puis Cours) ----------
export function ProfSessionPage() {
  const { id } = useParams()
  const state = useProfRoom(id)
  usePageTitle('Séance en cours', state.room?.titre)
  return roomMessage(state) ?? <SessionView room={state.room} />
}

function SessionView({ room }) {
  const navigate = useNavigate()
  const { sessions, current, loaded, error, reload } = useRoomSessions(room.id)
  const nudgeRef = useRef(null)
  const reactions = useProfReactions(room.id, nudgeRef)
  const nudge = useRoomNudges(room.id, (what) => {
    if (what === 'room' || what === 'all') reactions.reload()
    if (what !== 'room') reload()
  })
  nudgeRef.current = nudge

  // Seul « Terminer la séance » la termine. Renvoie un message d'erreur, ou null.
  async function endSession() {
    const ok = window.confirm(
      'Terminer la séance ?\n\nLes étudiants ne pourront plus signaler, poser de questions ni réagir. Les questions restent consultables dans l’historique.')
    if (!ok) return null
    const { error } = await supabase.rpc('end_session', { p_room_id: room.id })
    if (error) return `Impossible de terminer la séance : ${error.message}`
    if (current) localStorage.removeItem(`clario_phase_${current.id}`)
    nudge('sessions')
    navigate(profRoomPath(room.id), { replace: true })
    return null
  }

  if (!loaded) {
    return error ? <RoomMessage text={error} error /> : <RoomMessage text="Chargement de la séance…" />
  }
  // Pas (ou plus) de séance en cours : retour à la salle
  if (!current) return <Navigate to={profRoomPath(room.id)} replace />

  // Numéro de la séance dans la matière (1 = la première)
  const number = sessions.filter((s) => new Date(s.started_at) <= new Date(current.started_at)).length
  return (
    <ProfRoom
      key={current.id}
      room={room}
      session={current}
      sessionNumber={number}
      onEndSession={endSession}
      nudge={nudge}
      reactionSettings={reactions.settings}
      onSaveReactions={reactions.save}
    />
  )
}

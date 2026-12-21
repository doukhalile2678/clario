import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfRoom from './ProfRoom.jsx'
import RoomOffline from './RoomOffline.jsx'
import useRoomSessions from './useRoomSessions.js'
import useReactionSettings from './useReactionSettings.js'
import { useRoomNudges } from './realtime.js'
import { useAuth, useProf } from './auth.jsx'
import usePageTitle from './pageTitle.js'
import { endSession as endRoomSession, extendSession, pauseSession, profRoomPath, resumeSession, sessionPath, startSession } from './profRooms.js'
import Logo from './Logo.jsx'
import { cover, uncover, uncoverWhenPainted } from './coverScreen.js'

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
  // Salle introuvable après « Démarrer » : l'écran de transition laisse voir le message
  useEffect(() => (error ? uncoverWhenPainted() : undefined), [error])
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
  // Arrivée ici après « Créer une salle » sans séance démarrée : l'écran de transition s'efface sur la salle
  useEffect(() => (loaded ? uncoverWhenPainted() : undefined), [loaded])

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
  async function start(subject) {
    setStarting(true)
    setActionError('')
    // Comme « Démarrer » dans Mes salles : écran de transition jusqu'au QR
    cover({ delay: 150 })
    const problem = await startSession(room.id, subject)
    if (problem) {
      uncover({ cancelled: true })
      setStarting(false)
      return setActionError(problem)
    }
    nudge('sessions')
    cover()
    navigate(sessionPath(room.id))
  }

  // Séance ouverte : en pause, elle reprend (la même séance) ; puis l'écran de séance
  async function resume() {
    if (current?.paused_at) {
      setStarting(true)
      setActionError('')
      const problem = await resumeSession(room.id)
      setStarting(false)
      if (problem) return setActionError(problem)
      nudge('sessions')
    }
    navigate(sessionPath(room.id))
  }

  if (!loaded) {
    return error ? <RoomMessage text={error} error /> : <RoomMessage text="Chargement de la salle…" />
  }

  return (
    <RoomOffline
      room={room}
      sessions={sessions}
      current={current}
      onStart={start}
      onResume={resume}
      starting={starting}
      error={actionError || error}
      onRenamed={(titre) => onRoomChange({ ...room, titre })}
      onDeleted={() => navigate('/prof', { replace: true })}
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

  // Seul « Terminer la séance » la termine (confirmé dans l'écran de séance). Renvoie un message d'erreur, ou null.
  async function endSession() {
    const problem = await endRoomSession(room.id)
    if (problem) return problem
    if (current) localStorage.removeItem(`clario_phase_${current.id}`)
    nudge('sessions')
    navigate(profRoomPath(room.id), { replace: true })
    return null
  }

  // Pause et reprise : la même séance ; les téléphones le voient en direct (sessions dans Realtime)
  async function pause() {
    const problem = await pauseSession(room.id)
    if (!problem) {
      nudge('sessions')
      await reload()
    }
    return problem
  }
  async function resume() {
    const problem = await resumeSession(room.id)
    if (!problem) {
      nudge('sessions')
      await reload()
    }
    return problem
  }

  // Prolonger d'1 h la fin automatique (pas en essai)
  async function extend() {
    const problem = await extendSession(room.id)
    if (!problem) {
      nudge('sessions')
      await reload()
    }
    return problem
  }

  if (!loaded) {
    return error ? <RoomMessage text={error} error /> : <RoomMessage text="Chargement de la séance…" />
  }
  // Pas (ou plus) de séance en cours : retour à la salle
  if (!current) return <Navigate to={profRoomPath(room.id)} replace />

  return (
    <ProfRoom
      key={current.id}
      room={room}
      session={current}
      sessions={sessions}
      onEndSession={endSession}
      onPause={pause}
      onResume={resume}
      onExtend={extend}
      nudge={nudge}
      reactionSettings={reactions.settings}
      onSaveReactions={reactions.save}
    />
  )
}

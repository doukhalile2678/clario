import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './supabase.js'
import LostRing from './LostRing.jsx'
import QuestionWall from './QuestionWall.jsx'
import useRoomQuestions from './useRoomQuestions.js'

const REFRESH_MS = 15000
const QUESTIONS_POLL_MS = 3000

export default function ProfRoom({ room, onNewRoom }) {
  const phaseKey = `clario_phase_${room.id}`
  const [phase, setPhase] = useState(() => localStorage.getItem(phaseKey) || 'accueil')
  const [members, setMembers] = useState(0)
  const [lost, setLost] = useState(0)
  const [live, setLive] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const { questions, reactions, error: questionsError } = useRoomQuestions(room.id, QUESTIONS_POLL_MS)

  const joinUrl = `${window.location.origin}/?code=${room.code}`

  const loadMembers = useCallback(async () => {
    const { count, error } = await supabase
      .from('room_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('room_id', room.id)
    if (!error) setMembers(count ?? 0)
  }, [room.id])

  const loadLost = useCallback(async () => {
    const { count, error } = await supabase
      .from('active_signals')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', room.id)
    if (!error) setLost(count ?? 0)
  }, [room.id])

  // Temps réel + relecture périodique (les signaux expirent après 2 min)
  useEffect(() => {
    loadMembers()
    loadLost()
    const channel = supabase
      .channel(`prof-room-${room.id}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_members', filter: `room_id=eq.${room.id}` },
        loadMembers)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'signals', filter: `room_id=eq.${room.id}` },
        loadLost)
      .subscribe((status) => setLive(status === 'SUBSCRIBED'))

    const timer = setInterval(() => { loadMembers(); loadLost() }, REFRESH_MS)
    return () => {
      clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [room.id, loadMembers, loadLost])

  function startCourse() {
    localStorage.setItem(phaseKey, 'cours')
    setPhase('cours')
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.()
  }

  function newRoom() {
    localStorage.removeItem(phaseKey)
    onNewRoom()
  }

  const connected = `${members} étudiant${members > 1 ? 's' : ''} connecté${members > 1 ? 's' : ''}`

  if (phase === 'accueil') {
    return (
      <div className="screen welcome">
        <h2 className="screen-title">{room.titre}</h2>
        <div className="welcome-body">
          <div className="qr welcome-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} />
          </div>
          <div className="welcome-side">
            <p className="hint">Rejoignez avec le code</p>
            <div className="big-code">{room.code}</div>
            <p className="discreet">{window.location.host}</p>
            <div className="counter">{connected}</div>
            <button className="start-button" onClick={startCourse}>Commencer le cours</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="screen course">
      <header className="course-bar">
        <button className="mini-qr" onClick={() => setQrOpen(true)} title="Agrandir le QR code">
          <QRCodeSVG value={joinUrl} size={96} marginSize={1} />
        </button>
        <div className="bar-info">
          <strong>{room.titre}</strong>
          <span>Code <b className="mono">{room.code}</b> · {connected}</span>
        </div>
        <span className={`live ${live ? 'on' : ''}`}><i /> {live ? 'En direct' : 'Connexion…'}</span>
        <div className="bar-actions">
          <button className="secondary small" onClick={toggleFullscreen}>Plein écran</button>
          <button className="secondary small" onClick={newRoom}>Nouvelle salle</button>
        </div>
      </header>

      {questionsError && <div className="error-banner">⚠️ {questionsError}</div>}

      <main className="course-main">
        <aside className="course-ring">
          <LostRing lost={lost} total={members} />
        </aside>
        <QuestionWall questions={questions} reactions={reactions} />
      </main>

      {qrOpen && (
        <div className="qr-overlay" onClick={() => setQrOpen(false)}>
          <div className="qr overlay-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} />
          </div>
          <div className="big-code">{room.code}</div>
          <p className="discreet">Cliquer pour fermer</p>
        </div>
      )}
    </div>
  )
}

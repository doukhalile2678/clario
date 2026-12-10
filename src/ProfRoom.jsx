import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './supabase.js'
import LostRing from './LostRing.jsx'
import QuestionWall from './QuestionWall.jsx'
import ThemesPanel from './ThemesPanel.jsx'
import Logo from './Logo.jsx'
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
  const [themes, setThemes] = useState([])
  const [analysing, setAnalysing] = useState(false)
  const [aiMessage, setAiMessage] = useState(null) // { type: 'error' | 'info', text }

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

  const loadThemes = useCallback(async () => {
    const { data, error } = await supabase
      .from('themes')
      .select('id, room_id, titre, resume, question_ids, created_at')
      .eq('room_id', room.id)
      .order('created_at', { ascending: true })
    if (!error) setThemes(data ?? [])
  }, [room.id])

  // Thèmes : lecture initiale + Realtime comme simple signal de relecture
  useEffect(() => {
    loadThemes()
    const channel = supabase
      .channel(`themes-${room.id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'themes', filter: `room_id=eq.${room.id}` },
        () => loadThemes())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [room.id, loadThemes])

  async function analyse() {
    setAnalysing(true)
    setAiMessage(null)
    const { data, error } = await supabase.functions.invoke('analyze-questions', {
      body: { room_id: room.id },
    })
    setAnalysing(false)
    if (error) {
      let text = error.message
      try {
        const payload = await error.context?.json()
        if (payload?.error) text = payload.error
      } catch { /* réponse non JSON */ }
      setAiMessage({ type: 'error', text: `Analyse impossible : ${text}` })
      return
    }
    if (data?.message) setAiMessage({ type: 'info', text: data.message })
    loadThemes()
  }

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
        <header className="welcome-top">
          <Logo size="md" />
          <h2 className="screen-title">{room.titre}</h2>
          <button className="secondary small" onClick={toggleFullscreen}>Plein écran</button>
        </header>
        <div className="welcome-body">
          <div className="qr welcome-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} bgColor="#FFFFFF" fgColor="#000000" />
          </div>
          <div className="welcome-side">
            <p className="hint">Rejoignez sur <b>{window.location.host}</b> avec le code</p>
            <div className="big-code">{room.code}</div>
            <div className="counter"><i className="pulse-dot" />{connected}</div>
          </div>
        </div>
        <footer className="welcome-bottom">
          <button className="start-button" onClick={startCourse}>Commencer le cours →</button>
        </footer>
      </div>
    )
  }

  return (
    <div className="screen course">
      <header className="course-bar">
        <Logo size="sm" />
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
      {aiMessage && (
        <div className={aiMessage.type === 'error' ? 'error-banner' : 'info-banner'}>
          {aiMessage.type === 'error' ? '⚠️ ' : ''}{aiMessage.text}
          <button className="banner-close" onClick={() => setAiMessage(null)} aria-label="Fermer">×</button>
        </div>
      )}

      <main className={`course-main${themes.length ? ' with-themes' : ''}`}>
        <aside className="course-ring">
          <LostRing lost={lost} total={members} />
        </aside>
        <QuestionWall
          questions={questions}
          reactions={reactions}
          action={
            <button className="ai-button" onClick={analyse} disabled={analysing}>
              {analysing ? 'Analyse en cours…' : '✦ Analyser avec l’IA'}
            </button>
          }
        />
        {themes.length > 0 && (
          <ThemesPanel themes={themes} reactions={reactions} analysing={analysing} onAnalyse={analyse} />
        )}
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

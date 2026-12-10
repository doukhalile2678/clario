import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './supabase.js'
import Logo from './Logo.jsx'
import SessionHistory from './SessionHistory.jsx'
import useRoomQuestions from './useRoomQuestions.js'

// Salle du prof sans séance en cours : code et QR permanents, démarrage, historique
export default function RoomOffline({ room, sessions, displayName, onBack, onLogout, onStart, starting, error }) {
  const { questions, reactions } = useRoomQuestions(room.id, 0)
  const [themes, setThemes] = useState([])
  const joinUrl = `${window.location.origin}/?code=${room.code}`

  const loadThemes = useCallback(async () => {
    const { data } = await supabase
      .from('themes')
      .select('id, room_id, session_id, titre, resume, question_ids, created_at')
      .eq('room_id', room.id)
    setThemes(data ?? [])
  }, [room.id])

  useEffect(() => { loadThemes() }, [loadThemes, sessions.length])

  return (
    <main className="page page-wide">
      <header className="topbar">
        <button className="secondary small" onClick={onBack}>← Mes salles</button>
        <span className="greeting">Bonjour, <strong>{displayName}</strong></span>
        <button className="secondary small" onClick={onLogout}>Déconnexion</button>
      </header>

      <section className="card room-offline">
        <div className="room-offline-info">
          <p className="page-kicker">Matière</p>
          <h1 className="room-offline-title">{room.titre}</h1>
          <p className="discreet room-offline-hint">Code permanent : les étudiants rejoignent cette salle une fois, puis la retrouvent à chaque cours.</p>
          <div className="code-badge">{room.code}</div>
          <button className="start-session" onClick={onStart} disabled={starting}>
            {starting ? 'Démarrage…' : '▶ Démarrer la séance'}
          </button>
          {error && <p className="error">{error}</p>}
        </div>
        <div className="qr room-offline-qr">
          <QRCodeSVG value={joinUrl} size={240} marginSize={2} bgColor="#FFFFFF" fgColor="#000000" />
        </div>
      </section>

      <section className="history-section">
        <h2>Séances passées</h2>
        <SessionHistory
          sessions={sessions}
          questions={questions}
          reactions={reactions}
          themes={themes}
          emptyText="Aucune séance terminée pour l'instant."
        />
      </section>
      <Logo size="sm" />
    </main>
  )
}

import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import StudentQuestions from './StudentQuestions.jsx'
import Logo from './Logo.jsx'
import Landing from './Landing.jsx'

const ROOM_KEY = 'clario_student_room'

async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return
  const { error } = await supabase.auth.signInAnonymously()
  if (error) throw error
}

export default function Student() {
  const [room, setRoom] = useState(() => {
    try { return JSON.parse(localStorage.getItem(ROOM_KEY)) } catch { return null }
  })
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const autoJoinDone = useRef(false)
  // Arrivée par QR code (?code=) : on garde l'écran étudiant simple, sans landing
  const [fromQr] = useState(() => new URLSearchParams(window.location.search).has('code'))

  async function join(rawCode) {
    setError('')
    setBusy(true)
    try {
      await ensureSession()
      const { data, error } = await supabase.rpc('join_room', { p_code: rawCode.trim().toUpperCase() })
      if (error) throw error
      const joined = { ...(Array.isArray(data) ? data[0] : data), code: rawCode.trim().toUpperCase() }
      localStorage.setItem(ROOM_KEY, JSON.stringify(joined))
      setRoom(joined)
    } catch (err) {
      setError(err.message ?? 'Impossible de rejoindre la salle.')
    } finally {
      setBusy(false)
    }
  }

  // Connexion automatique via ?code=XXXXXX (QR code)
  useEffect(() => {
    if (autoJoinDone.current) return
    autoJoinDone.current = true
    const params = new URLSearchParams(window.location.search)
    const urlCode = params.get('code')
    if (!urlCode) return
    window.history.replaceState(null, '', window.location.pathname)
    setCode(urlCode.toUpperCase())
    join(urlCode)
  }, [])

  function leave() {
    localStorage.removeItem(ROOM_KEY)
    setRoom(null)
  }

  if (room) return <Room room={room} onLeave={leave} />

  const joinForm = (
    <>
      <form className="card" onSubmit={(e) => { e.preventDefault(); join(code) }}>
        <label>
          Code de la salle
          <input
            className="code-input"
            value={code}
            maxLength={6}
            autoComplete="off"
            placeholder="ABC234"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy || code.trim().length !== 6}>
          {busy ? 'Connexion…' : 'Rejoindre'}
        </button>
      </form>
      <a className="discreet" href="/prof">Vous êtes enseignant·e ?</a>
    </>
  )

  if (!fromQr) {
    return <Landing join={{ code, setCode, busy, error, submit: () => join(code) }} />
  }

  return (
    <main className="page">
      <Logo size="lg" slogan />
      {joinForm}
    </main>
  )
}

function Room({ room, onLeave }) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  async function sendSignal() {
    setBusy(true)
    setStatus('')
    const { error } = await supabase.from('signals').insert({ room_id: room.id })
    setBusy(false)
    setStatus(error ? `Erreur : ${error.message}` : 'Signal envoyé ✔ L’enseignant·e est prévenu·e.')
  }

  return (
    <main className="page">
      <header className="topbar">
        <Logo size="sm" />
        <button className="secondary small" onClick={onLeave}>Quitter</button>
      </header>
      <div className="room-head">
        <strong className="room-title">{room.titre}</strong>
        {room.code && <span className="code-pill">{room.code}</span>}
      </div>
      <button className="lost-button" onClick={sendSignal} disabled={busy}>
        Je suis perdu 😵
      </button>
      {status && <p className="info">{status}</p>}
      <StudentQuestions roomId={room.id} />
    </main>
  )
}

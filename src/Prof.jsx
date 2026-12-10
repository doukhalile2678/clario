import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import ProfRoom from './ProfRoom.jsx'
import Logo from './Logo.jsx'

const ROOM_KEY = 'clario_prof_room'

export default function Prof() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (loading) return <main className="page"><p>Chargement…</p></main>

  // Une session anonyme (étudiant) ne peut pas créer de salle
  if (!user || user.is_anonymous) return <Login />
  return <Dashboard user={user} />
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function handle(mode) {
    setError('')
    setInfo('')
    setBusy(true)
    const fn = mode === 'signup' ? supabase.auth.signUp : supabase.auth.signInWithPassword
    const { data, error } = await fn.call(supabase.auth, { email, password })
    setBusy(false)
    if (error) setError(error.message)
    else if (mode === 'signup' && !data.session)
      setInfo('Compte créé : confirmez votre adresse via l’email reçu, puis connectez-vous.')
  }

  return (
    <main className="page">
      <Logo size="lg" slogan />
      <p className="page-kicker">Espace enseignant·e</p>
      <form
        className="card"
        onSubmit={(e) => { e.preventDefault(); handle('login') }}
      >
        <label>
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Mot de passe
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        {info && <p className="info">{info}</p>}
        <button type="submit" disabled={busy}>Se connecter</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => handle('signup')}>
          Créer un compte
        </button>
      </form>
      <a className="discreet" href="/">← Espace étudiant</a>
    </main>
  )
}

function Dashboard({ user }) {
  const [titre, setTitre] = useState('')
  const [room, setRoom] = useState(() => {
    try { return JSON.parse(localStorage.getItem(ROOM_KEY)) } catch { return null }
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function createRoom(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { data, error } = await supabase
      .from('rooms')
      .insert({ titre: titre.trim() })
      .select('id, code, titre')
      .single()
    setBusy(false)
    if (error) return setError(error.message)
    localStorage.setItem(ROOM_KEY, JSON.stringify(data))
    setRoom(data)
    setTitre('')
  }

  async function logout() {
    localStorage.removeItem(ROOM_KEY)
    await supabase.auth.signOut()
  }

  // « Nouvelle salle » : nouvelle salle (même titre) et retour à la phase Accueil
  async function newRoom() {
    const previous = room
    localStorage.removeItem(ROOM_KEY)
    setRoom(null)
    const { data, error } = await supabase
      .from('rooms')
      .insert({ titre: previous.titre })
      .select('id, code, titre')
      .single()
    if (error) {
      setTitre(previous.titre)
      setError(`Nouvelle salle impossible : ${error.message}`)
      return
    }
    localStorage.setItem(ROOM_KEY, JSON.stringify(data))
    setRoom(data)
  }

  if (room) return <ProfRoom key={room.id} room={room} onNewRoom={newRoom} />

  return (
    <main className="page">
      <header className="topbar">
        <span className="discreet">{user.email}</span>
        <button className="secondary small" onClick={logout}>Déconnexion</button>
      </header>

      <Logo size="lg" slogan />

      <form className="card" onSubmit={createRoom}>
        <label>
          Titre de la salle
          <input
            required
            maxLength={200}
            value={titre}
            placeholder="Ex. : Algèbre linéaire — cours 3"
            onChange={(e) => setTitre(e.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy || !titre.trim()}>Créer une salle</button>
      </form>
    </main>
  )
}

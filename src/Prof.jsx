import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import ProfRoomHub from './ProfRoomHub.jsx'
import { formatShortDate } from './useRoomSessions.js'
import Logo from './Logo.jsx'
import { authErrorMessage, closeAnonymousSession, MIN_PASSWORD } from './authErrors.js'

const OPEN_ROOM_KEY = 'clario_prof_open_room'
const LEGACY_ROOM_KEY = 'clario_prof_room' // ancienne version : objet salle

function initialOpenRoom() {
  const id = localStorage.getItem(OPEN_ROOM_KEY)
  if (id) return id
  try { return JSON.parse(localStorage.getItem(LEGACY_ROOM_KEY))?.id ?? null } catch { return null }
}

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
  if (!user || user.is_anonymous) return <AuthPage />
  return <Dashboard user={user} />
}

function AuthPage() {
  const [tab, setTab] = useState(() =>
    new URLSearchParams(window.location.search).get('mode') === 'signup' ? 'signup' : 'login')

  function switchTab(next) {
    setTab(next)
    window.history.replaceState(null, '', next === 'signup' ? '/prof?mode=signup' : '/prof')
  }

  return (
    <main className="page">
      <Logo size="lg" slogan />
      <p className="page-kicker">Espace enseignant·e</p>

      <div className="auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'login'}
          className={tab === 'login' ? 'active' : ''} onClick={() => switchTab('login')}>
          Se connecter
        </button>
        <button type="button" role="tab" aria-selected={tab === 'signup'}
          className={tab === 'signup' ? 'active' : ''} onClick={() => switchTab('signup')}>
          Créer un compte
        </button>
      </div>

      {tab === 'login' ? <LoginForm /> : <SignupForm />}
      <a className="discreet" href="/">← Espace étudiant</a>
    </main>
  )
}

function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function signIn(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setBusy(true)
    await closeAnonymousSession(supabase)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(authErrorMessage(error))
  }

  async function forgotPassword() {
    setError('')
    setInfo('')
    if (!email.trim()) return setError('Saisis ton email ci-dessus, puis clique sur « Mot de passe oublié ? ».')
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + '/prof/reset',
    })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    setInfo('Si un compte existe pour cet email, un lien pour choisir un nouveau mot de passe vient d\u2019être envoyé.')
  }

  return (
    <form className="card" onSubmit={signIn}>
      <label>
        Email
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Mot de passe
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button type="button" className="link-button" onClick={forgotPassword} disabled={busy}>
        Mot de passe oublié ?
      </button>
      {error && <p className="error">{error}</p>}
      {info && <p className="info">{info}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
    </form>
  )
}

function SignupForm() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function signUp(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    const displayName = name.trim()
    if (!displayName) return setError('Indique le nom à afficher.')
    if (password.length < MIN_PASSWORD) return setError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`)
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.')

    setBusy(true)
    await closeAnonymousSession(supabase)
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: displayName } },
    })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    // Confirmation par email désactivée : la session arrive tout de suite et l'écran prof s'affiche.
    // Si Supabase renvoie un compte sans session, la confirmation est encore demandée.
    if (!data.session) setInfo('Vérifie ta boîte mail pour confirmer ton compte.')
  }

  return (
    <form className="card" onSubmit={signUp}>
      <label>
        Nom affiché
        <input required maxLength={60} autoComplete="name" placeholder="Ex. : Mme Martin"
          value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Email
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Mot de passe
        <input type="password" required minLength={MIN_PASSWORD} autoComplete="new-password"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label>
        Confirmer le mot de passe
        <input type="password" required minLength={MIN_PASSWORD} autoComplete="new-password"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      <p className="field-hint">{MIN_PASSWORD} caractères minimum.</p>
      {error && <p className="error">{error}</p>}
      {info && <p className="info">{info}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte'}</button>
    </form>
  )
}

// ---------- « Mes salles » : une salle = une matière ----------
function Dashboard({ user }) {
  const displayName = user.user_metadata?.display_name?.trim() || user.email?.split('@')[0] || 'prof'
  const [rooms, setRooms] = useState(null) // null = chargement
  const [sessionsByRoom, setSessionsByRoom] = useState({})
  const [openId, setOpenId] = useState(initialOpenRoom)
  const [titre, setTitre] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('rooms')
      .select('id, code, titre, created_at')
      .eq('prof_id', user.id)
      .order('created_at', { ascending: false })
    if (error) {
      setError(`Impossible de charger tes salles : ${error.message}`)
      setRooms((r) => r ?? [])
      return
    }
    setRooms(data ?? [])
    if (!data?.length) return setSessionsByRoom({})
    const { data: sessions, error: sError } = await supabase
      .from('sessions')
      .select('id, room_id, started_at, ended_at')
      .in('room_id', data.map((r) => r.id))
    if (sError) return
    const byRoom = {}
    for (const se of sessions ?? []) (byRoom[se.room_id] ??= []).push(se)
    setSessionsByRoom(byRoom)
  }, [user.id])

  useEffect(() => { load() }, [load])

  function open(id) {
    localStorage.setItem(OPEN_ROOM_KEY, id)
    localStorage.removeItem(LEGACY_ROOM_KEY)
    setOpenId(id)
  }

  function close() {
    localStorage.removeItem(OPEN_ROOM_KEY)
    localStorage.removeItem(LEGACY_ROOM_KEY)
    setOpenId(null)
    load()
  }

  async function logout() {
    localStorage.removeItem(OPEN_ROOM_KEY)
    localStorage.removeItem(LEGACY_ROOM_KEY)
    await supabase.auth.signOut()
  }

  async function createRoom(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await supabase.from('rooms').insert({ titre: titre.trim() }).select('id').single()
    setBusy(false)
    if (error) return setError(`Création impossible : ${error.message}`)
    setTitre('')
    load()
  }

  async function rename(room) {
    const next = window.prompt('Nouveau nom de la matière :', room.titre)
    if (next === null) return
    const clean = next.trim()
    if (!clean || clean === room.titre) return
    setError('')
    const { error } = await supabase.from('rooms').update({ titre: clean }).eq('id', room.id)
    if (error) return setError(`Renommage impossible : ${error.message}`)
    load()
  }

  async function remove(room) {
    const ok = window.confirm(
      `Supprimer la salle « ${room.titre} » ?\n\nToutes ses séances, questions, réactions et thèmes seront supprimés définitivement. Le code ${room.code} ne fonctionnera plus.`)
    if (!ok) return
    setError('')
    const { error } = await supabase.from('rooms').delete().eq('id', room.id)
    if (error) return setError(`Suppression impossible : ${error.message}`)
    load()
  }

  const openRoom = rooms?.find((r) => r.id === openId)
  if (openRoom) {
    return <ProfRoomHub key={openRoom.id} room={openRoom} displayName={displayName} onBack={close} onLogout={logout} />
  }

  return (
    <main className="page page-wide">
      <header className="topbar">
        <span className="greeting">Bonjour, <strong>{displayName}</strong></span>
        <button className="secondary small" onClick={logout}>Déconnexion</button>
      </header>

      <Logo size="lg" />
      <h1 className="rooms-title">Mes salles</h1>
      <p className="discreet">Une salle par matière : son code et son QR code ne changent jamais. À chaque cours, démarre une séance.</p>

      <form className="card new-room" onSubmit={createRoom}>
        <label>
          Nouvelle salle
          <input
            required
            maxLength={200}
            value={titre}
            placeholder="Nom de la matière, ex. : Algorithmique L1"
            onChange={(e) => setTitre(e.target.value)}
          />
        </label>
        <button type="submit" disabled={busy || !titre.trim()}>{busy ? 'Création…' : '+ Nouvelle salle'}</button>
      </form>

      {error && <p className="error">{error}</p>}

      {rooms === null ? (
        <p className="info">Chargement de tes salles…</p>
      ) : rooms.length === 0 ? (
        <p className="discreet">Tu n'as pas encore de salle. Crée la première ci-dessus.</p>
      ) : (
        <ul className="rooms-list">
          {rooms.map((room) => {
            const sessions = sessionsByRoom[room.id] ?? []
            const live = sessions.some((se) => !se.ended_at)
            const last = sessions.reduce((max, se) => (!max || se.started_at > max ? se.started_at : max), null)
            return (
              <li key={room.id} className="card room-item">
                <div className="room-item-main">
                  <div className="room-item-title">
                    <strong>{room.titre}</strong>
                    {live && <span className="badge live-badge">● En cours</span>}
                  </div>
                  <p className="room-item-meta">
                    Code <b className="mono">{room.code}</b>
                    {' · '}{sessions.length} séance{sessions.length > 1 ? 's' : ''}
                    {last ? ` · Dernière séance : ${formatShortDate(last)}` : ' · Aucune séance'}
                  </p>
                </div>
                <div className="room-item-actions">
                  <button className="small" onClick={() => open(room.id)}>Ouvrir</button>
                  <button className="secondary small" onClick={() => rename(room)}>Renommer</button>
                  <button className="secondary small danger" onClick={() => remove(room)}>Supprimer</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}

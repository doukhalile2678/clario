import { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import ProfRoom from './ProfRoom.jsx'
import Logo from './Logo.jsx'
import { authErrorMessage, closeAnonymousSession, MIN_PASSWORD } from './authErrors.js'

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

  const displayName = user.user_metadata?.display_name?.trim() || user.email?.split('@')[0] || 'prof'

  if (room) return <ProfRoom key={room.id} room={room} onNewRoom={newRoom} />

  return (
    <main className="page">
      <header className="topbar">
        <span className="greeting">Bonjour, <strong>{displayName}</strong></span>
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

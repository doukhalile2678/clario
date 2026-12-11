import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfHeader from './ProfHeader.jsx'
import Logo from './Logo.jsx'
import { authErrorMessage, closeAnonymousSession, MIN_PASSWORD } from './authErrors.js'
import { signOutProf, useProf } from './auth.jsx'
import usePageTitle from './pageTitle.js'
import { profRoomPath, sessionPath } from './profRooms.js'

// ---------- /prof/connexion (et ?mode=inscription) ----------
export function ProfLoginPage() {
  const { prof, loading } = useProf()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const tab = params.get('mode') === 'inscription' || params.get('mode') === 'signup' ? 'signup' : 'login'
  usePageTitle(tab === 'signup' ? 'Créer un compte' : 'Connexion')

  // Connecté : retour à la page demandée au départ (ou « Mes salles »)
  if (!loading && prof) return <Navigate to={location.state?.from || '/prof'} replace />

  function switchTab(next) {
    // L'adresse suit l'onglet, sans empiler l'historique ; la page demandée est gardée
    setParams(next === 'signup' ? { mode: 'inscription' } : {}, { replace: true, state: location.state })
  }

  return (
    <main className="page">
      <Logo size="lg" slogan animated />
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
      <Link className="discreet" to="/">← Espace étudiant</Link>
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
  const [params] = useSearchParams()
  const [name, setName] = useState('')
  // Adresse saisie sur la landing (« Ouvrez votre première salle ») : préremplie
  const [email, setEmail] = useState(() => (params.get('email') ?? '').slice(0, 254))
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
export function DashboardPage() {
  const { prof: user, displayName } = useProf()
  usePageTitle('Mes salles')
  const [rooms, setRooms] = useState(null) // null = chargement
  const [sessionsByRoom, setSessionsByRoom] = useState({})
  const [statsByRoom, setStatsByRoom] = useState({}) // { [roomId]: { questions, done } }
  const [creating, setCreating] = useState(false)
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
    if (!data?.length) {
      setSessionsByRoom({})
      setStatsByRoom({})
      return
    }
    const ids = data.map((r) => r.id)
    const [{ data: sessions, error: sError }, { data: qs, error: qError }] = await Promise.all([
      supabase.from('sessions').select('id, room_id, started_at, ended_at').in('room_id', ids),
      // Statistiques : questions visibles (non masquées) et traitées, par salle
      supabase.from('questions').select('room_id, answered_at').in('room_id', ids).is('hidden_at', null).limit(10000),
    ])
    if (!sError) {
      const byRoom = {}
      for (const se of sessions ?? []) (byRoom[se.room_id] ??= []).push(se)
      setSessionsByRoom(byRoom)
    }
    if (!qError) {
      const stats = {}
      for (const q of qs ?? []) {
        const st = (stats[q.room_id] ??= { questions: 0, done: 0 })
        st.questions += 1
        if (q.answered_at) st.done += 1
      }
      setStatsByRoom(stats)
    }
  }, [user.id])

  useEffect(() => { load() }, [load])

  async function logout() {
    await signOutProf()
  }

  async function createRoom(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await supabase.from('rooms').insert({ titre: titre.trim() }).select('id').single()
    setBusy(false)
    if (error) return setError(`Création impossible : ${error.message}`)
    setTitre('')
    setCreating(false)
    load()
  }

  return (
    <div className="pf-page">
      <ProfHeader displayName={displayName} onLogout={logout} />

      <main className="pf-main pf-dashboard">
        <div className="pf-title-row">
          <div>
            <h1 className="pf-h1">Mes salles</h1>
            <p className="pf-muted pf-lead">Une salle par matière. Le code et le QR code restent les mêmes tout le semestre.</p>
          </div>
          <button type="button" className="pf-btn-primary" onClick={() => setCreating((c) => !c)} aria-expanded={creating}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            Nouvelle salle
          </button>
        </div>

        {(creating || rooms?.length === 0) && (
          <form className="pf-card pf-new-room" onSubmit={createRoom}>
            <label>
              Nom de la matière
              <input
                required
                autoFocus={creating}
                maxLength={200}
                value={titre}
                placeholder="Ex. : Algorithmique L1"
                onChange={(e) => setTitre(e.target.value)}
              />
            </label>
            <button type="submit" className="pf-btn-primary" disabled={busy || !titre.trim()}>
              {busy ? 'Création…' : 'Créer la salle'}
            </button>
          </form>
        )}

        {error && <p className="pf-error" role="alert">{error}</p>}

        {rooms === null ? (
          <p className="pf-muted">Chargement de tes salles…</p>
        ) : rooms.length === 0 ? (
          <p className="pf-muted">Tu n'as pas encore de salle. Crée la première ci-dessus.</p>
        ) : (
          <div className="pf-room-grid">
            {rooms.map((room) => {
              const sessions = sessionsByRoom[room.id] ?? []
              const current = sessions.find((se) => !se.ended_at)
              const last = sessions.reduce((max, se) => (!max || se.started_at > max ? se.started_at : max), null)
              const stat = statsByRoom[room.id] ?? { questions: 0, done: 0 }
              const pct = stat.questions > 0 ? Math.round((stat.done / stat.questions) * 100) : 0
              return (
                <Link
                  key={room.id}
                  to={current ? sessionPath(room.id) : profRoomPath(room.id)}
                  className={`pf-room${current ? ' live' : ''}`}
                  aria-label={`${room.titre}, code ${room.code}${current ? ', séance en cours : reprendre la séance' : ' : ouvrir la salle'}`}
                >
                  <span className="pf-room-top">
                    {current ? (
                      <span className="pf-live-badge"><i className="pf-blink" />Séance en cours</span>
                    ) : (
                      <span className="pf-muted pf-tiny">
                        {last ? `Dernière séance : ${formatDayMonth(last)}` : 'Aucune séance'}
                      </span>
                    )}
                    <span className="pf-code-chip">{room.code}</span>
                  </span>
                  <span>
                    <span className="pf-room-name">{room.titre}</span>
                    <span className="pf-muted pf-small pf-block">
                      {current ? `Démarrée à ${formatTime(current.started_at)}` : 'Pas de séance en cours'}
                    </span>
                  </span>
                  <span className="pf-stats">
                    <span><b>{sessions.length}</b>séance{sessions.length > 1 ? 's' : ''}</span>
                    <span><b>{stat.questions}</b>question{stat.questions > 1 ? 's' : ''}</span>
                    <span><b>{pct} %</b>traitées</span>
                  </span>
                  <span className={current ? 'pf-room-cta primary' : 'pf-room-cta'}>
                    {current ? 'Reprendre la séance →' : 'Ouvrir la salle'}
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}

const formatDayMonth = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const formatTime = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

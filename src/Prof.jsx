import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfHeader from './ProfHeader.jsx'
import Logo from './Logo.jsx'
import AccountBanner from './AccountBanner.jsx'
import GoogleButton from './GoogleButton.jsx'
import { authErrorMessage } from './authErrors.js'
import { continueWithGoogle, startTrial, TRIAL_ROOM_MESSAGE } from './googleAuth.js'
import { signOutProf, useAuth, useProf } from './auth.jsx'
import usePageTitle from './pageTitle.js'
import { profRoomPath, sessionPath } from './profRooms.js'
import { trialExpired } from './useAnalysisStatus.js'
import { DEFAULT_STYLE, STYLES, settingsOfStyle, toColumns } from './reactions.js'

// ---------- /prof/connexion : Google, ou essai sans compte ----------
export function ProfLoginPage() {
  const { prof, loading } = useProf()
  const location = useLocation()
  const navigate = useNavigate()
  usePageTitle('Connexion')
  const [busy, setBusy] = useState('') // '' | 'google' | 'trial'
  // (Retour de Google en erreur : message affiché par l'appli, AuthNotice)
  const [error, setError] = useState('')

  // Connecté (Google ou essai) : retour à la page demandée au départ (ou « Mes salles »)
  if (!loading && prof) return <Navigate to={location.state?.from || '/prof'} replace />

  async function google() {
    setError('')
    setBusy('google')
    try {
      if (await continueWithGoogle()) navigate(location.state?.from || '/prof', { replace: true })
    } catch (e) {
      setBusy('')
      setError(authErrorMessage(e))
    }
  }

  async function trial() {
    setError('')
    setBusy('trial')
    try {
      await startTrial()
      navigate('/prof', { replace: true })
    } catch (e) {
      setBusy('')
      setError(authErrorMessage(e))
    }
  }

  return (
    <main className="page">
      <Logo size="lg" slogan animated />
      <p className="page-kicker">Espace enseignant·e</p>

      <div className="card login-card">
        <GoogleButton onClick={google} busy={busy === 'google'} disabled={!!busy} />
        <p className="login-hint">Pas de mot de passe : Clario utilise votre compte Google.</p>
        <div className="login-or" aria-hidden="true"><span>ou</span></div>
        <button type="button" className="login-trial" onClick={trial} disabled={!!busy}>
          {busy === 'trial' ? 'Ouverture…' : 'Créer une salle maintenant, sans compte'}
        </button>
        <p className="login-hint">Essai gratuit : vous pourrez enregistrer votre salle avec Google ensuite.</p>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="login-links">
        <Link className="discreet" to="/">← Espace étudiant</Link>
        <Link className="discreet" to="/confidentialite">Confidentialité</Link>
      </div>
    </main>
  )
}

// ---------- « Mes salles » : une salle = une matière ----------
export function DashboardPage() {
  const { prof: user, displayName, trial } = useProf()
  const { roomsVersion } = useAuth() // salle d'essai ajoutée au compte (cet onglet ou un autre)
  usePageTitle('Mes salles')
  const [rooms, setRooms] = useState(null) // null = chargement
  const [sessionsByRoom, setSessionsByRoom] = useState({})
  const [statsByRoom, setStatsByRoom] = useState({}) // { [roomId]: { questions, done } }
  const [creating, setCreating] = useState(false)
  const [titre, setTitre] = useState('')
  const [style, setStyle] = useState(DEFAULT_STYLE) // style de l'écran (réactions), modifiable ensuite
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('rooms')
      .select('id, code, titre, created_at, is_trial, trial_expires_at')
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

  useEffect(() => { load() }, [load, roomsVersion])

  async function logout() {
    await signOutProf()
  }

  async function createRoom(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await supabase
      .from('rooms')
      .insert({ titre: titre.trim(), ...toColumns(settingsOfStyle(style)) })
      .select('id')
      .single()
    setBusy(false)
    // P0001 : message rédigé par la base (ex. 1 salle à la fois en mode essai)
    if (error) return setError(error.code === 'P0001' ? error.message : `Création impossible : ${error.message}`)
    setTitre('')
    setStyle(DEFAULT_STYLE)
    setCreating(false)
    load()
  }

  return (
    <div className="pf-page">
      <ProfHeader displayName={displayName} trial={trial} onLogout={logout} />

      <main className="pf-main pf-dashboard">
        <AccountBanner trial={trial} expired={!!rooms?.some((r) => trialExpired(r))} />
        <div className="pf-title-row">
          <div>
            <h1 className="pf-h1">Mes salles</h1>
            <p className="pf-muted pf-lead">Une salle par matière. Le code et le QR code restent les mêmes tout le semestre.</p>
          </div>
          <button
            type="button"
            className="pf-btn-primary"
            onClick={() => {
              // Essai : une salle à la fois (la base le vérifie aussi)
              if (trial && rooms?.length) return setError(TRIAL_ROOM_MESSAGE)
              setError('')
              setCreating((c) => !c)
            }}
            aria-expanded={creating}
          >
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
            <fieldset className="pf-style-field">
              <legend>Style de l’écran</legend>
              <div className="pf-style-options" role="radiogroup" aria-label="Style de l’écran">
                {STYLES.map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    role="radio"
                    aria-checked={style === st.key}
                    className={`rx-opt${style === st.key ? ' is-on' : ''}`}
                    onClick={() => setStyle(st.key)}
                  >
                    <span className="rx-opt-label">{st.label}</span>
                    <span className="rx-opt-hint">{st.hint}</span>
                  </button>
                ))}
              </div>
              <span className="pf-muted pf-tiny">Modifiable ensuite dans la salle, et pendant la séance.</span>
            </fieldset>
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
                    ) : trialExpired(room) ? (
                      <span className="pf-trial-pill">Essai terminé</span>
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

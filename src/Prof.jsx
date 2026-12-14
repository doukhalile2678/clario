import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfHeader from './ProfHeader.jsx'
import Logo from './Logo.jsx'
import AccountBanner from './AccountBanner.jsx'
import GoogleButton from './GoogleButton.jsx'
import { authErrorMessage } from './authErrors.js'
import { continueWithGoogle, TRIAL_ROOM_MESSAGE } from './googleAuth.js'
import { signOutProf, useAuth, useProf } from './auth.jsx'
import usePageTitle from './pageTitle.js'
import { createRoom, profRoomPath, sessionPath, startSession } from './profRooms.js'
import { trialExpired } from './useAnalysisStatus.js'

// ---------- /prof/connexion : Google (un cours sans compte se crée sur la landing) ----------
export function ProfLoginPage() {
  const { prof, loading } = useProf()
  const location = useLocation()
  const navigate = useNavigate()
  usePageTitle('Connexion')
  const [busy, setBusy] = useState(false)
  // (Retour de Google en erreur : message affiché par l'appli, AuthNotice)
  const [error, setError] = useState('')

  // Connecté (Google ou essai) : retour à la page demandée au départ (ou « Mes salles »)
  if (!loading && prof) return <Navigate to={location.state?.from || '/prof'} replace />

  async function google() {
    setError('')
    setBusy(true)
    try {
      if (await continueWithGoogle()) navigate(location.state?.from || '/prof', { replace: true })
    } catch (e) {
      setBusy(false)
      setError(authErrorMessage(e))
    }
  }

  return (
    <div className="pf-page">
      <header className="pf-header">
        <div className="pf-header-in">
          <Link className="pf-back" to="/">← Accueil</Link>
        </div>
      </header>
      <main className="pf-login">
        <Logo size="lg" />
        <h1 className="pf-h1">Mes salles</h1>
        <div className="pf-card pf-login-card">
          <GoogleButton onClick={google} busy={busy} />
          <p className="pf-muted pf-small">Pas de mot de passe : Clario utilise votre compte Google.</p>
          {error && <p className="pf-error" role="alert">{error}</p>}
        </div>
        <p className="pf-login-new">
          Pas encore de salle ? <Link to="/">Créer un cours sans compte</Link>
        </p>
        <Link className="pf-login-legal" to="/confidentialite">Confidentialité</Link>
      </main>
    </div>
  )
}

/** Dernière activité d'une salle : début de sa séance la plus récente, sinon sa création. */
const lastUse = (room, sessions) => sessions.reduce((max, se) => (se.started_at > max ? se.started_at : max), room.created_at)

// ---------- « Mes salles » : une salle = une matière ----------
export function DashboardPage() {
  const { prof: user, displayName, trial } = useProf()
  const { roomsVersion } = useAuth() // salle d'essai ajoutée au compte (cet onglet ou un autre)
  const navigate = useNavigate()
  usePageTitle('Mes salles')
  const [rooms, setRooms] = useState(null) // null = chargement
  const [sessionsByRoom, setSessionsByRoom] = useState({})
  const [creating, setCreating] = useState(false)
  const [titre, setTitre] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('') // '' | 'create' | id de la salle qui démarre

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('rooms')
      .select('id, code, titre, created_at, is_trial, trial_expires_at')
      .eq('prof_id', user.id)
      .order('created_at', { ascending: false })
    if (error) {
      setError(`Impossible de charger vos salles : ${error.message}`)
      setRooms((r) => r ?? [])
      return
    }
    if (data?.length) {
      const { data: sessions, error: sError } = await supabase
        .from('sessions')
        .select('id, room_id, started_at, ended_at')
        .in('room_id', data.map((r) => r.id))
      if (!sError) {
        const byRoom = {}
        for (const se of sessions ?? []) (byRoom[se.room_id] ??= []).push(se)
        setSessionsByRoom(byRoom)
      }
    } else {
      setSessionsByRoom({})
    }
    setRooms(data ?? [])
  }, [user.id])

  useEffect(() => { load() }, [load, roomsVersion])

  // Séance en cours d'abord, puis la salle utilisée le plus récemment
  const ordered = useMemo(() => (rooms ?? [])
    .map((room) => {
      const sessions = sessionsByRoom[room.id] ?? []
      const last = sessions.reduce((max, se) => (!max || se.started_at > max ? se.started_at : max), null)
      return { room, current: sessions.find((se) => !se.ended_at) ?? null, last, used: lastUse(room, sessions) }
    })
    .sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || (a.used < b.used ? 1 : a.used > b.used ? -1 : 0)),
  [rooms, sessionsByRoom])

  async function submitNewRoom(e) {
    e.preventDefault()
    const name = titre.replace(/\s+/g, ' ').trim()
    if (busy) return
    if (!name) return setError('Écrivez d’abord le nom de la matière.')
    setError('')
    setBusy('create')
    const { room, error: createError } = await createRoom(name)
    setBusy('')
    if (createError) return setError(createError)
    navigate(profRoomPath(room.id))
  }

  async function start(room) {
    if (busy) return
    setError('')
    setBusy(room.id)
    const problem = await startSession(room.id)
    setBusy('')
    if (problem) return setError(problem)
    navigate(sessionPath(room.id))
  }

  const showForm = creating || rooms?.length === 0

  return (
    <div className="pf-page">
      <ProfHeader displayName={displayName} trial={trial} onLogout={signOutProf} />

      <main className="pf-main pf-dashboard">
        <AccountBanner trial={trial} expired={!!rooms?.some((r) => trialExpired(r))} />
        <div className="pf-title-row">
          <h1 className="pf-h1">Mes salles</h1>
          {rooms?.length > 0 && (
            <button
              type="button"
              className="pf-btn-ghost pf-btn-tall"
              onClick={() => {
                // Essai : une salle à la fois (la base le vérifie aussi)
                if (trial) return setError(TRIAL_ROOM_MESSAGE)
                setError('')
                setCreating((c) => !c)
              }}
              aria-expanded={creating}
            >
              {creating ? 'Annuler' : '+ Nouvelle salle'}
            </button>
          )}
        </div>

        {showForm && (
          <form className="pf-card pf-new-room" onSubmit={submitNewRoom}>
            <label className="pf-field">
              <span>Nom de la matière</span>
              <input
                autoFocus={creating}
                dir="auto"
                maxLength={200}
                value={titre}
                placeholder="Ex. : Algorithmique L1"
                onChange={(e) => { setTitre(e.target.value); if (error) setError('') }}
                disabled={busy === 'create'}
              />
              <span className="pf-help">Une salle par matière : son code reste le même toute l’année.</span>
            </label>
            <button type="submit" className="pf-btn-go" disabled={!!busy}>
              {busy === 'create' ? 'Création…' : 'Créer la salle'}
            </button>
          </form>
        )}

        {error && <p className="pf-error" role="alert">{error}</p>}

        {rooms === null ? (
          <p className="pf-muted" role="status">Chargement de vos salles…</p>
        ) : rooms.length > 0 && (
          <ul className="pf-room-grid">
            {ordered.map(({ room, current, last }, i) => {
              const expired = !current && trialExpired(room)
              // Vert citron réservé à « Reprendre » (séance en cours) : la salle en direct
              // est toujours en tête ; jamais pendant la création d'une salle
              const btn = current && i === 0 && !showForm ? 'pf-btn-go' : 'pf-btn-ghost'
              return (
                <li key={room.id} className={`pf-room${current ? ' is-live' : ''}`}>
                  <div className="pf-room-head">
                    <h2 className="pf-room-name">
                      <Link className="pf-room-link" to={profRoomPath(room.id)} title={room.titre}>{room.titre}</Link>
                    </h2>
                    <span className="pf-code-chip" aria-label={`Code ${room.code}`}>{room.code}</span>
                  </div>
                  <p className="pf-room-when">
                    {current
                      ? <span className="pf-live-badge"><i className="pf-blink" />Séance en cours</span>
                      : expired
                        ? <span className="pf-trial-pill">Essai terminé</span>
                        : last ? `Dernière séance : ${formatDay(last)}` : 'Aucune séance'}
                  </p>
                  {current ? (
                    <Link className={`${btn} pf-room-go`} to={sessionPath(room.id)}>Reprendre</Link>
                  ) : (
                    <button
                      type="button"
                      className={`${btn} pf-room-go`}
                      onClick={() => start(room)}
                      disabled={expired || !!busy}
                      aria-label={`Démarrer une séance : ${room.titre}`}
                    >
                      {busy === room.id ? 'Démarrage…' : expired ? 'Lecture seule' : 'Démarrer'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}

const formatDay = (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

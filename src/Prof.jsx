import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import Logo from './Logo.jsx'
import GoogleButton from './GoogleButton.jsx'
import ProfShell, { LivePill } from './ProfShell.jsx'
import { Dialog } from './ui.jsx'
import { RoomMenu, RoomQr, StyleChoice } from './RoomDialogs.jsx'
import { authErrorMessage } from './authErrors.js'
import { continueWithGoogle, TRIAL_ROOM_MESSAGE } from './googleAuth.js'
import { useAuth, useProf } from './auth.jsx'
import usePageTitle from './pageTitle.js'
import {
  createRoom, defaultStyleOf, fetchAll, profRoomPath, resumeSession, roomStats, sessionPath, startSession,
} from './profRooms.js'
import { trialExpired } from './useAnalysisStatus.js'
import { cover, uncover } from './coverScreen.js'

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
    <div className="pg">
      <header className="pg-top">
        <Logo size="sm" />
        <Link className="pg-back" to="/">← Accueil</Link>
      </header>
      <main className="pg-login">
        <h1>Mes salles</h1>
        <p className="pg-lead">Retrouvez vos cours, vos séances et vos questions.</p>
        <div className="pg-card">
          <GoogleButton wide onClick={google} busy={busy} />
          {error
            ? <p className="pg-msg is-error" role="alert">{error}</p>
            : <p className="pg-msg" role="status">{busy ? 'Redirection vers Google…' : 'Pas de mot de passe : Clario utilise votre compte Google.'}</p>}
          <p className="pg-or">Pas encore de salle ?</p>
          <Link className="btn wide pg-trial" to="/">Créer un cours sans compte</Link>
          <p className="pg-note">Une salle active 3 h à partir de la première séance. Vous pourrez la garder ensuite avec Google.</p>
        </div>
        <p className="pg-end">
          <Link to="/cours">Je suis étudiant</Link>
          <span aria-hidden="true">·</span>
          <Link to="/confidentialite">Confidentialité</Link>
        </p>
      </main>
    </div>
  )
}

const DAY = 86400000
const RECENT_DAYS = 14
const SEARCH_FROM = 7 // recherche et filtres seulement au-delà de 6 salles
const plural = (n, one, many = `${one}s`) => (n > 1 ? many : one)
const formatDay = (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

/** Salles du prof, leurs séances et leurs questions (chiffres des cartes). */
function useDashboard(userId, version) {
  const [state, setState] = useState({ rooms: null, sessions: {}, questions: {}, error: '' })

  const load = useCallback(async () => {
    const { data: rooms, error } = await supabase
      .from('rooms')
      .select('id, code, titre, created_at, is_trial, trial_expires_at')
      .eq('prof_id', userId)
      .order('created_at', { ascending: false })
    if (error) {
      setState((s) => ({ ...s, rooms: s.rooms ?? [], error: `Impossible de charger vos salles : ${error.message}` }))
      return
    }
    const ids = (rooms ?? []).map((r) => r.id)
    const sessions = {}
    const questions = {}
    if (ids.length) {
      const read = (columns) => supabase.from('sessions').select(columns).in('room_id', ids)
      let { data: rows, error: sError } = await read('id, room_id, started_at, ended_at, paused_at')
      // migration-pause.sql pas encore collée
      if (sError && /paused_at/.test(sError.message)) ({ data: rows, error: sError } = await read('id, room_id, started_at, ended_at'))
      for (const se of sError ? [] : rows ?? []) (sessions[se.room_id] ??= []).push(se)
      const { data: qs } = await fetchAll(() => supabase
        .from('questions').select('id, room_id, session_id, answered_at, hidden_at').in('room_id', ids).order('id'))
      for (const q of qs) (questions[q.room_id] ??= []).push(q)
    }
    setState({ rooms: rooms ?? [], sessions, questions, error: '' })
  }, [userId])

  useEffect(() => { load() }, [load, version])
  return { ...state, reload: load }
}

// ---------- « Mes salles » : une salle = une matière ----------
export function DashboardPage() {
  const { prof: user, trial, meta } = useProf()
  const { roomsVersion } = useAuth() // salle d'essai ajoutée au compte (cet onglet ou un autre)
  const navigate = useNavigate()
  usePageTitle('Mes salles')
  const data = useDashboard(user.id, roomsVersion)
  const { rooms } = data
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('') // id de la salle qui démarre ou reprend
  const [qrRoom, setQrRoom] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all') // 'all' | 'open' | 'recent'

  // Séance ouverte (en direct ou en pause) d'abord, puis la salle utilisée le plus récemment
  const cards = useMemo(() => (rooms ?? [])
    .map((room) => {
      const sessions = data.sessions[room.id] ?? []
      const questions = data.questions[room.id] ?? []
      const current = sessions.find((se) => !se.ended_at) ?? null
      const stats = roomStats(sessions, questions)
      // Les séances terminées sans question ne comptent pas (ni « Dernière séance », ni chiffres)
      const last = stats.kept.reduce((max, se) => (!max || se.started_at > max ? se.started_at : max), null)
      return { room, current, last, used: last ?? room.created_at, stats }
    })
    .sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || (a.used < b.used ? 1 : a.used > b.used ? -1 : 0)),
  [rooms, data.sessions, data.questions])

  const searchable = cards.length >= SEARCH_FROM
  const openCount = cards.filter((c) => c.current).length
  const shown = useMemo(() => {
    if (!searchable) return cards
    const q = query.trim().toLowerCase()
    const recent = Date.now() - RECENT_DAYS * DAY
    return cards.filter((c) => (!q || c.room.titre.toLowerCase().includes(q) || c.room.code.toLowerCase().includes(q))
      && (filter !== 'open' || c.current)
      && (filter !== 'recent' || new Date(c.used).getTime() >= recent))
  }, [cards, searchable, query, filter])

  function openCreate() {
    // Essai : une salle à la fois (la base le vérifie aussi)
    if (trial && rooms?.length) return setError(TRIAL_ROOM_MESSAGE)
    setError('')
    setCreating(true)
  }

  async function start(room) {
    if (busy) return
    setError('')
    setBusy(room.id)
    // « Démarrage… » un instant, puis l'écran de transition jusqu'au QR (coverScreen.js)
    cover({ delay: 150 })
    const problem = await startSession(room.id)
    if (problem) {
      uncover({ cancelled: true })
      setBusy('')
      return setError(problem)
    }
    cover() // tout de suite, même si le démarrage a été très rapide
    navigate(sessionPath(room.id))
  }

  async function resume(room, current) {
    if (busy) return
    setError('')
    if (current.paused_at) {
      setBusy(room.id)
      const problem = await resumeSession(room.id)
      setBusy('')
      if (problem) return setError(problem)
    }
    navigate(sessionPath(room.id))
  }

  // Un seul bouton vert citron par écran : « Reprendre » s'il y a une séance ouverte, sinon « Créer une salle »
  const createIsPrimary = openCount === 0

  return (
    <ProfShell trialExpired={!!rooms?.some((r) => trialExpired(r))} page="rooms">
      <main className="pv-main">
        <div className="pv-head">
          <div>
            <p className="eyebrow">Votre espace de cours</p>
            <h1>Mes salles</h1>
            <p className="pv-sub">Retrouvez vos cours et reprenez là où vous en étiez.</p>
          </div>
          {rooms?.length > 0 && (
            <div className="pv-head-buttons">
              <button type="button" className={`btn${createIsPrimary ? ' primary' : ''}`} onClick={openCreate}>＋ Créer une salle</button>
            </div>
          )}
        </div>

        {(error || data.error) && <p className="pv-error" role="alert">{error || data.error}</p>}

        {searchable && (
          <div className="pv-filters">
            <input
              className="pv-search"
              type="search"
              placeholder="Rechercher un cours ou un code"
              aria-label="Rechercher un cours ou un code"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="pv-chips" role="group" aria-label="Filtrer les salles">
              <button type="button" className="pv-chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Toutes</button>
              <button type="button" className="pv-chip" aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>
                À reprendre{openCount ? ` · ${openCount}` : ''}
              </button>
              <button type="button" className="pv-chip" aria-pressed={filter === 'recent'} onClick={() => setFilter('recent')}>Récentes</button>
            </div>
          </div>
        )}

        {rooms === null ? (
          <p className="pv-muted" role="status">Chargement de vos salles…</p>
        ) : rooms.length === 0 ? (
          <button type="button" className="pv-new-card" onClick={openCreate}>
            <span className="pv-new-plus" aria-hidden="true">＋</span>
            Créer votre première salle
            <small>Une salle par matière : son code reste le même toute l’année.</small>
          </button>
        ) : shown.length === 0 ? (
          <p className="pv-muted">Aucune salle ne correspond.</p>
        ) : (
          <ul className="pv-room-grid">
            {shown.map(({ room, current, last, stats }) => {
              const expired = !current && trialExpired(room)
              const lime = current && current === cards.find((c) => c.current)?.current
              return (
                <li key={room.id} className={`pv-room${current ? (current.paused_at ? ' is-paused' : ' is-live') : ''}`}>
                  <div className="pv-room-top">
                    <h2 className="pv-room-name">
                      <Link to={profRoomPath(room.id)} title={room.titre}><bdi>{room.titre}</bdi></Link>
                    </h2>
                    <RoomMenu room={room} onRenamed={() => data.reload()} onDeleted={() => data.reload()} disabled={expired} />
                  </div>
                  <div className="pv-room-meta">
                    {current
                      ? <LivePill session={current} />
                      : expired
                        ? <span className="pv-pill is-ended">Essai terminé</span>
                        : <span className="pv-last">{last ? `Dernière séance : ${formatDay(last)}` : 'Aucune séance'}</span>}
                    {current ? (
                      <button type="button" className="pv-code" onClick={() => setQrRoom(room)} aria-label={`Afficher le QR code de la salle, code ${room.code}`}>
                        {room.code}
                      </button>
                    ) : (
                      <span className="pv-code" aria-label={`Code ${room.code}`}>{room.code}</span>
                    )}
                  </div>
                  {stats.sessions > 0 && <Link className="pv-stats" to={profRoomPath(room.id)} aria-label={`Historique de ${room.titre}`}>
                    <span><b>{stats.sessions}</b>{plural(stats.sessions, 'séance')}</span>
                    <span><b>{stats.questions}</b>{plural(stats.questions, 'question')}</span>
                    <span><b>{stats.answeredPct} %</b>répondues</span>
                    <em>Historique<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></em>
                  </Link>}
                  <div className="pv-card-actions">
                    {current ? (
                      <button type="button" className={`btn${lime ? ' primary' : ''}`} onClick={() => resume(room, current)} disabled={!!busy}>
                        {busy === room.id ? 'Reprise…' : 'Reprendre'}
                      </button>
                    ) : (
                      <button type="button" className="btn" onClick={() => start(room)} disabled={expired || !!busy}
                        aria-label={expired ? undefined : `Démarrer une séance : ${room.titre}`}>
                        {busy === room.id ? 'Démarrage…' : expired ? 'Lecture seule' : 'Démarrer'}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </main>

      <CreateRoomDialog open={creating} onClose={() => setCreating(false)} defaultStyle={defaultStyleOf(meta)} />
      {qrRoom && <RoomQr room={qrRoom} onClose={() => setQrRoom(null)} />}
    </ProfShell>
  )
}

/**
 * « Créer une salle » : nom, sujet du jour (facultatif), style des réactions (celui de
 * « Mon compte », sinon Classique). La séance démarre aussitôt : le QR s'affiche en grand.
 */
function CreateRoomDialog({ open, onClose, defaultStyle }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [style, setStyle] = useState(defaultStyle)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setName('')
    setSubject('')
    setStyle(defaultStyle)
    setError('')
  }, [open, defaultStyle])

  async function submit(e) {
    e.preventDefault()
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean || busy) return
    setBusy(true)
    setError('')
    // « Création… » un instant, puis l'écran de transition (au-dessus de cette fenêtre) jusqu'au QR
    cover({ delay: 150 })
    const { room, error: createError } = await createRoom(clean, style)
    if (createError) {
      uncover({ cancelled: true })
      setBusy(false)
      return setError(createError)
    }
    const problem = await startSession(room.id, subject)
    // Séance démarrée : le QR en grand ; sinon la salle, qui affiche le problème au démarrage.
    // La fenêtre et « Mes salles » partent sous l'écran de transition (jamais revus en chemin).
    cover()
    navigate(problem ? profRoomPath(room.id) : sessionPath(room.id))
  }

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title="Créer une salle" labelId="pv-create-title" className="pv-create">
      <form onSubmit={submit}>
        <label className="pv-label" htmlFor="pv-new-name">Nom du cours</label>
        <input
          id="pv-new-name"
          className="pv-input"
          dir="auto"
          maxLength={200}
          autoComplete="off"
          placeholder="Ex. : Algorithmique L1"
          value={name}
          onChange={(e) => { setName(e.target.value); setError('') }}
          disabled={busy}
          autoFocus
        />
        <label className="pv-label" htmlFor="pv-new-topic">Sujet du jour <span>(facultatif)</span></label>
        <input
          id="pv-new-topic"
          className="pv-input"
          dir="auto"
          maxLength={120}
          autoComplete="off"
          placeholder="Ex. : Récursivité"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          disabled={busy}
        />
        <fieldset className="pv-fieldset">
          <legend className="pv-label">Style des réactions</legend>
          <StyleChoice name="pv-new-style" value={style} onChange={setStyle} />
        </fieldset>
        <p className="pv-help">Tout reste modifiable ensuite.</p>
        {error && <p className="pv-error" role="alert">{error}</p>}
        <button type="submit" className="btn primary wide pv-create-go" disabled={busy || !name.trim()}>
          {busy ? 'Création…' : 'Créer la salle'}
        </button>
      </form>
    </Dialog>
  )
}

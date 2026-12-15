import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from './supabase.js'
import StudentQuestions from './StudentQuestions.jsx'
import SessionHistory from './SessionHistory.jsx'
import Logo from './Logo.jsx'
import Landing from './Landing.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import useRoomSessions from './useRoomSessions.js'
import { useStudentPresence } from './presence.js'
import { logStatus, useRoomNudges } from './realtime.js'
import MyQuestions from './MyQuestions.jsx'
import useMyQuestions from './useMyQuestions.js'
import useReactionSettings from './useReactionSettings.js'
import useStudentTheme, { ThemeToggle } from './studentTheme.jsx'
import useAppLike from './appLike.js'
import { canIosHaptic, canVibrate, haptic, playSound, useFirstSoundNotice, useStudentSound } from './studentFeedback.js'
import useLayoutShiftLog from './layoutShiftLog.js'
import usePageTitle from './pageTitle.js'
import { findByCode, joinRoom, loadRooms, normalizeCode, roomPath, useStudentRooms } from './studentRooms.js'

const FALLBACK_MS = 5000
const SETTINGS_FALLBACK_MS = 30000 // réactions choisies par le prof : signal « room », sinon toutes les 30 s

// Onglet de la salle dans l'adresse : /s/ABC234?onglet=historique
const TAB_TO_PARAM = { today: null, history: 'historique', mine: 'mes-questions' }
const PARAM_TO_TAB = { historique: 'history', 'mes-questions': 'mine' }

/** Réglages communs aux écrans étudiant (hors landing) : thème, sons, comportement d'appli. */
function useStudentScreen() {
  const theme = useStudentTheme(true)
  // Sons discrets (🔔 / 🔕) : l'audio démarre au premier toucher, jamais s'ils sont coupés
  const sound = useStudentSound(true)
  // Comportement d'appli (pas de sélection, pas de menu à l'appui long…)
  useAppLike(true)
  // Développement : affiche dans la console tout décalage de mise en page (doit rester à 0)
  useLayoutShiftLog()
  return { theme, sound }
}

/** Saisie du code : rejoint la salle puis ouvre son adresse /s/:code. */
function useJoin(initialCode = '', onJoined) {
  const navigate = useNavigate()
  const location = useLocation()
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setError('')
    setBusy(true)
    try {
      const joined = await joinRoom(code)
      setCode('')
      onJoined?.(joined)
      const target = roomPath(joined.code)
      navigate(target, { replace: location.pathname === target })
    } catch (err) {
      setError(err.message ?? 'Impossible de rejoindre la salle.')
    } finally {
      setBusy(false)
    }
  }

  return { code, setCode, error, setError, busy, submit }
}

function JoinForm({ join }) {
  return (
    <>
      <form className="card" onSubmit={(e) => { e.preventDefault(); join.submit() }}>
        <label>
          Code de la salle
          <input
            className="code-input"
            value={join.code}
            maxLength={6}
            autoComplete="off"
            placeholder="ABC234"
            onChange={(e) => join.setCode(e.target.value.toUpperCase())}
          />
        </label>
        {join.error && <p className="error">{join.error}</p>}
        <button type="submit" disabled={join.busy || join.code.trim().length !== 6}>
          {join.busy ? 'Connexion…' : 'Rejoindre'}
        </button>
      </form>
      <Link className="discreet" to="/prof">Vous êtes enseignant·e ?</Link>
    </>
  )
}

/**
 * Redirections de l'adresse / (décidées avant l'affichage, hors transition de page) :
 * QR codes déjà imprimés (/?code=XXXXXX) → la salle ; ouverture directe de l'appli
 * (pas un retour arrière) par un étudiant qui a déjà des cours → sa salle ou « Mes cours ».
 */
export function homeRedirect(location) {
  const qrCode = new URLSearchParams(location.search).get('code')
  if (qrCode) return roomPath(qrCode)
  if (location.key !== 'default') return null
  const list = loadRooms()
  if (list.length === 1 && list[0].code) return roomPath(list[0].code)
  if (list.length > 1) return '/cours'
  return null
}

// ---------- / : landing ----------
export function StudentHome() {
  const join = useJoin()
  usePageTitle()
  return <Landing join={join} />
}

// ---------- /cours : « Mes cours » ----------
export function CoursesPage() {
  const { theme } = useStudentScreen()
  const { rooms, update } = useStudentRooms()
  const join = useJoin()
  usePageTitle('Mes cours')

  function forget(id) {
    update((list) => list.filter((r) => r.id !== id))
  }

  // Titres (le prof peut renommer une matière) et codes manquants (anciennes versions) à jour
  const refreshRooms = useCallback((fresh) => {
    update((list) => list.map((r) => {
      const f = fresh.find((x) => x.id === r.id)
      if (!f) return r
      const titre = f.titre ?? r.titre
      const code = r.code || f.code
      return titre !== r.titre || code !== r.code ? { ...r, titre, code } : r
    }))
  }, [update])

  if (rooms.length === 0) {
    return (
      <main className="page student-root" draggable={false}>
        <ThemeToggle theme={theme} className="theme-corner" />
        <Logo size="lg" slogan />
        <JoinForm join={join} />
      </main>
    )
  }

  return (
    <MyCourses rooms={rooms} theme={theme} onForget={forget} onRefresh={refreshRooms}>
      <JoinForm join={join} />
    </MyCourses>
  )
}

// ---------- /s/:code : une salle ----------
export function RoomPage() {
  const { code: rawCode } = useParams()
  const code = normalizeCode(rawCode)
  const { theme, sound } = useStudentScreen()
  const { rooms, reload } = useStudentRooms()
  const room = findByCode(rooms, code)
  const join = useJoin(code, reload)
  const [joining, setJoining] = useState(!room)
  const tried = useRef(null)
  usePageTitle(room?.titre ?? code)

  // Salle pas encore rejointe sur ce téléphone (QR code, lien, favori) : on la rejoint
  useEffect(() => {
    if (room || tried.current === code) return
    tried.current = code
    setJoining(true)
    joinRoom(code)
      .then(() => reload())
      .catch((err) => join.setError(err.message ?? 'Impossible de rejoindre la salle.'))
      .finally(() => setJoining(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, room])

  if (room) {
    return <Room key={room.id} room={room} theme={theme} sound={sound} several={rooms.length > 1} />
  }

  return (
    <main className="page student-root" draggable={false}>
      <ThemeToggle theme={theme} className="theme-corner" />
      <Logo size="lg" slogan />
      {joining ? <p className="info">Connexion à la salle…</p> : <JoinForm join={join} />}
    </main>
  )
}

// ---------- « Mes cours » ----------
function MyCourses({ rooms, theme, onForget, onRefresh, children }) {
  const [liveRooms, setLiveRooms] = useState(() => new Set())
  const ids = rooms.map((r) => r.id).join(',')

  const refresh = useCallback(async () => {
    const list = ids.split(',').filter(Boolean)
    if (!list.length) return
    const { data } = await supabase.from('sessions').select('room_id').in('room_id', list).is('ended_at', null)
    if (data) setLiveRooms(new Set(data.map((s) => s.room_id)))
    const { data: fresh } = await supabase.from('rooms').select('id, titre, code').in('id', list)
    if (fresh?.length) onRefresh(fresh)
  }, [ids, onRefresh])

  useEffect(() => {
    refresh()
    const channel = supabase
      .channel(`my-courses-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `room_id=in.(${ids})` },
        () => refresh())
      .subscribe(logStatus('mes cours : séances'))
    const timer = setInterval(refresh, 30000)
    return () => {
      clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [ids, refresh])

  return (
    <main className="page student-root" draggable={false}>
      <ThemeToggle theme={theme} className="theme-corner" />
      <Logo size="lg" />
      <h1 className="rooms-title">Mes cours</h1>
      <ul className="courses-list">
        {rooms.map((r) => {
          const inner = (
            <>
              <span className="course-name">{r.titre}</span>
              <span className="course-meta">
                {r.code && <span className="code-pill small-pill">{r.code}</span>}
                {liveRooms.has(r.id) && <span className="badge live-badge">● En cours</span>}
              </span>
            </>
          )
          return (
            <li key={r.id} className="card course-item">
              {r.code
                ? <Link className="course-open" to={roomPath(r.code)}>{inner}</Link>
                : <span className="course-open" aria-disabled="true">{inner}</span>}
              <button
                type="button"
                className="secondary small course-forget"
                onClick={() => { if (window.confirm(`Retirer « ${r.titre} » de tes cours sur ce téléphone ?`)) onForget(r.id) }}
                aria-label={`Retirer ${r.titre}`}
              >
                Retirer
              </button>
            </li>
          )
        })}
      </ul>
      <h2 className="courses-add">Ajouter un cours</h2>
      {children}
      <VibrationTest />
    </main>
  )
}

// ---------- Une salle : « Aujourd'hui », « Historique » et « Mes questions » ----------
function Room({ room, theme, sound, several }) {
  // Relecture de secours toutes les 5 s ; Realtime et les signaux du prof déclenchent une relecture immédiate
  const { sessions, current, loaded, reload: reloadSessions } = useRoomSessions(room.id, FALLBACK_MS)
  const data = useRoomQuestions(room.id, FALLBACK_MS)
  const reloadQuestions = data.reload
  // Réactions proposées par le prof (emojis ou mots), mises à jour en direct
  const reactionSettings = useReactionSettings(room.id, { pollMs: SETTINGS_FALLBACK_MS })
  const reloadSettings = reactionSettings.reload
  useRoomNudges(room.id, (what) => {
    if (what === 'room') return reloadSettings()
    if (what === 'all') reloadSettings()
    if (what !== 'sessions') reloadQuestions()
    if (what !== 'questions') reloadSessions()
  })
  // Mes questions : relues dès que les questions de la salle changent (nouvelle, ✓ traitée…)
  const signature = data.questions.map((q) => `${q.id}:${q.answered_at ? 1 : 0}`).join(',')
  const [answeredToast, setAnsweredToast] = useState(false)
  const toastTimer = useRef(null)
  const my = useMyQuestions(room.id, signature, () => {
    haptic('answered') // pas de geste ici : on tente quand même
    playSound('answered')
    setAnsweredToast(true)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setAnsweredToast(false), 4000)
  })
  useEffect(() => () => clearTimeout(toastTimer.current), [])
  // Onglet actif lu dans l'adresse (?onglet=…) ; changer d'onglet remplace l'adresse sans empiler l'historique
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = PARAM_TO_TAB[searchParams.get('onglet')] ?? 'today'
  const tabRef = useRef(tab)
  tabRef.current = tab
  const setTab = useCallback((next) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev)
      const value = TAB_TO_PARAM[next]
      if (value) params.set('onglet', value)
      else params.delete('onglet')
      return params
    }, { replace: true })
  }, [setSearchParams])
  const [status, setStatus] = useState('')
  const statusTimer = useRef(null)
  useEffect(() => () => clearTimeout(statusTimer.current), [])
  const [busy, setBusy] = useState(false)
  // Effet « enfoncé » dès le contact du doigt (pointerdown), sans attendre le clic
  const [pressed, setPressed] = useState(false)
  const live = !!current
  // Séance en pause (le prof la reprendra) : ni signal, ni question, ni réaction
  const paused = !!current?.paused_at
  // Présent tant que la page est ouverte pendant une séance
  useStudentPresence(room.id, live)

  // Son doux quand la séance démarre / se termine pendant que je suis dans la salle
  const prevLive = useRef(null)
  useEffect(() => {
    if (!loaded) return
    if (prevLive.current !== null && prevLive.current !== live) playSound(live ? 'start' : 'end')
    prevLive.current = live
  }, [live, loaded])
  const [soundNotice, hideSoundNotice] = useFirstSoundNotice()
  // Vibration et son au contact du doigt (en même temps que l'effet enfoncé)
  const pressFx = useRef(null)

  // Passage en séance / hors séance en direct ; à l'ouverture, l'onglet de l'adresse est gardé
  const tabLive = useRef(null)
  useEffect(() => {
    if (!loaded) return
    const before = tabLive.current
    tabLive.current = live
    const t = tabRef.current
    if (before === null) {
      if (!live && t === 'today') setTab('history')
      return
    }
    if (before === live) return
    if (t !== 'mine') setTab(live ? 'today' : 'history')
    setStatus('')
  }, [live, loaded, setTab])

  async function sendSignal() {
    // Synchrone, avant tout await : sinon Chrome ignore la vibration
    const fx = pressFx.current
    pressFx.current = null
    if (!fx?.vib) haptic('lost')
    if (!fx?.snd) playSound('lost')
    setBusy(true)
    setStatus('')
    const { error } = await supabase.from('signals').insert({ room_id: room.id })
    setBusy(false)
    setStatus(error ? `Erreur : ${error.message}` : 'Signal envoyé ✔ L’enseignant·e est prévenu·e.')
    clearTimeout(statusTimer.current)
    statusTimer.current = setTimeout(() => setStatus(''), 5000)
  }

  return (
    <main className={`page student-root${live ? ' is-live' : ''}`} draggable={false}>
      {/* Halo « séance en cours » : derrière le contenu, apparaît / disparaît en douceur */}
      <div className="st-halo" aria-hidden="true"><i /></div>
      <header className="topbar">
        <Logo size="sm" />
        <div className="topbar-actions">
          <button
            type="button"
            className="secondary small theme-toggle"
            onClick={sound.toggle}
            aria-pressed={sound.on}
            aria-label={sound.on ? 'Couper les sons' : 'Activer les sons'}
            title={sound.on ? 'Couper les sons' : 'Activer les sons'}
          >
            {sound.on ? '🔔' : '🔕'}
          </button>
          <ThemeToggle theme={theme} />
          {!several && <Link className="secondary small st-link-btn" to="/cours">Mes cours</Link>}
        </div>
      </header>
      {several && <Link className="st-back" to="/cours">← Mes cours</Link>}
      <div className="room-head">
        {/* « Algorithmique · Récursivité et pile d'appels » : sujet du jour de la séance en cours */}
        <strong className="room-title">
          <bdi>{room.titre}</bdi>
          {live && current?.subject && (
            <span className="room-subject"><span aria-hidden="true"> · </span><bdi>{current.subject}</bdi></span>
          )}
        </strong>
        {loaded && (live || sessions.length > 0) && (
          <span className={`badge st-status${live ? (paused ? ' is-paused' : ' is-live') : ''}`}>
            <i className="st-dot" aria-hidden="true" />
            {live ? (paused ? 'En pause' : 'En cours') : 'Séance terminée'}
          </span>
        )}
        {room.code && <span className="code-pill st-code">{room.code}</span>}
      </div>

      {loaded && !live && (
        <p className="session-banner">Pas de séance en cours. Tu peux consulter l'historique.</p>
      )}

      <div className="auth-tabs tabs-3" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'today'} disabled={!live}
          className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}>
          Aujourd'hui
        </button>
        <button type="button" role="tab" aria-selected={tab === 'history'}
          className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          Historique
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mine'}
          className={tab === 'mine' ? 'active' : ''} onClick={() => { setTab('mine'); my.reload() }}>
          Mes questions
        </button>
      </div>

      {!loaded && <p className="info">Chargement…</p>}

      {loaded && tab === 'today' && live && paused && (
        <>
          <div className="st-paused" role="status">
            <b>Séance en pause</b>
            <span>Le prof reprend bientôt. Tu pourras de nouveau poser tes questions et dire que tu es perdu.</span>
          </div>
          <StudentQuestions
            roomId={room.id}
            sessionId={current.id}
            data={data}
            settings={reactionSettings.settings}
            onRefused={reloadSettings}
            paused
          />
        </>
      )}

      {loaded && tab === 'today' && live && !paused && (
        <>
          <button
            className={`lost-button${pressed ? ' pressed' : ''}`}
            onClick={sendSignal}
            disabled={busy}
            draggable={false}
            onPointerDown={() => {
              if (busy) return
              setPressed(true)
              // iPhone : le « tic » haptique part au clic (vrai geste pour Safari), pas ici
              pressFx.current = { vib: haptic('lost', { early: true }), snd: playSound('lost') }
            }}
            onPointerUp={() => setPressed(false)}
            onPointerLeave={() => setPressed(false)}
            onPointerCancel={() => { setPressed(false); pressFx.current = null }}
          >
            Je suis perdu 😵
          </button>
          {/* Zone de hauteur fixe déjà réservée : le message n'insère rien dans la page */}
          <p className={`lost-status${status.startsWith('Erreur') ? ' is-error' : ''}`} role="status" aria-live="polite">
            {status}
          </p>
          <StudentQuestions
            roomId={room.id}
            sessionId={current.id}
            data={data}
            settings={reactionSettings.settings}
            onRefused={reloadSettings}
          />
        </>
      )}

      {loaded && tab === 'history' && (
        <SessionHistory
          sessions={sessions}
          questions={data.questions}
          reactions={data.reactions}
          openAll
          emptyText="Aucune séance passée pour l'instant."
          labels={reactionSettings.settings.labels}
        />
      )}

      {loaded && tab === 'mine' && <MyQuestions data={my} roomReactions={data.reactions} labels={reactionSettings.settings.labels} />}

      {soundNotice && (
        <div className="st-toasts st-toasts-notice" role="status" aria-live="polite">
          <p className="st-toast st-toast-info" onClick={hideSoundNotice}>
            Tes voisins peuvent entendre les sons. Appuie sur 🔔 pour les couper.
          </p>
        </div>
      )}

      {answeredToast && (
        <div className="answered-toast" role="status" aria-live="polite">
          ✓ Ta question a été traitée par le prof
        </div>
      )}
    </main>
  )
}

// ---------- « Tester la vibration » (bas de « Mes cours ») ----------
function VibrationTest() {
  const [message, setMessage] = useState('')
  function test() {
    // iPhone : pas de vibration, mais un petit « tic » haptique (iOS 18)
    if (!canVibrate() && canIosHaptic()) {
      haptic('test')
      return setMessage('Retour haptique léger sur iPhone')
    }
    if (!canVibrate()) return setMessage('Ton navigateur ne permet pas la vibration.')
    const ok = haptic('test')
    setMessage(ok
      ? 'Vibration envoyée. Si tu ne sens rien, active les vibrations tactiles dans les réglages du téléphone.'
      : 'Le navigateur a refusé la vibration. Touche l\'écran puis réessaie.')
  }
  return (
    <div className="vib-test">
      <button type="button" className="secondary small" onClick={test}>Tester la vibration</button>
      <p className="vib-test-msg" role="status" aria-live="polite">{message}</p>
    </div>
  )
}

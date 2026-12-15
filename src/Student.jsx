import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from './supabase.js'
import StudentQuestions from './StudentQuestions.jsx'
import SessionHistory from './SessionHistory.jsx'
import Logo from './Logo.jsx'
import Landing from './Landing.jsx'
import Menu, { MenuLabel } from './Menu.jsx'
import { Dialog, ThemeChoice } from './ui.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import useRoomSessions from './useRoomSessions.js'
import { useStudentPresence } from './presence.js'
import { logStatus, useRoomNudges } from './realtime.js'
import MyQuestions from './MyQuestions.jsx'
import useMyQuestions from './useMyQuestions.js'
import useReactionSettings from './useReactionSettings.js'
import useAppLike from './appLike.js'
import { canIosHaptic, canVibrate, haptic } from './studentFeedback.js'
import useLayoutShiftLog from './layoutShiftLog.js'
import usePageTitle from './pageTitle.js'
import { findByCode, joinRoom, loadRooms, normalizeCode, roomPath, useStudentRooms } from './studentRooms.js'

const FALLBACK_MS = 5000
const SETTINGS_FALLBACK_MS = 30000 // réactions choisies par le prof : signal « room », sinon toutes les 30 s

// Onglet de la salle dans l'adresse : /s/ABC234?onglet=historique
const TAB_TO_PARAM = { today: null, history: 'historique', mine: 'mes-questions' }
const PARAM_TO_TAB = { historique: 'history', 'mes-questions': 'mine' }

/** Réglages communs aux écrans étudiant (hors landing) : comportement d'appli. Aucun son. */
function useStudentScreen() {
  // Comportement d'appli (pas de sélection, pas de menu à l'appui long…)
  useAppLike(true)
  // Développement : affiche dans la console tout décalage de mise en page (doit rester à 0)
  useLayoutShiftLog()
}

/** Réseau du téléphone : false dès que le navigateur se sait hors ligne. */
function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

const Svg = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
const ICONS = {
  vib: 'M9 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 9v6M20 9v6',
  courses: 'M5 5h11a3 3 0 0 1 3 3v11H8a3 3 0 0 1-3-3zM9 9h6',
}

/** Menu ☰ de l'étudiant : apparence, vibration, « Mes cours », astuce de l'appui long. */
function StudentMenu() {
  const [vibMessage, setVibMessage] = useState('')
  function testVibration() {
    // iPhone : pas de vibration, mais un petit « tic » haptique (iOS 18)
    if (!canVibrate() && canIosHaptic()) {
      haptic('test')
      return setVibMessage('Retour haptique léger sur iPhone.')
    }
    if (!canVibrate()) return setVibMessage('Ton navigateur ne permet pas la vibration.')
    const ok = haptic('test')
    setVibMessage(ok
      ? 'Vibration envoyée. Si tu ne sens rien, active les vibrations tactiles dans les réglages du téléphone.'
      : 'Le navigateur a refusé la vibration. Touche l’écran puis réessaie.')
  }
  return (
    <Menu label="Plus d’options" icon="burger" className="st-menu">
      {(close) => (
        <>
          <MenuLabel>Apparence</MenuLabel>
          <ThemeChoice space="etudiant" />
          <button type="button" className="st-mrow" onClick={testVibration}>
            <Svg d={ICONS.vib} /><span>Tester la vibration</span>
          </button>
          {vibMessage && <p className="st-mnote" role="status">{vibMessage}</p>}
          <Link className="st-mrow" to="/cours" onClick={close}>
            <Svg d={ICONS.courses} /><span>Mes cours</span>
          </Link>
          <p className="st-tip">Appui long sur une question pour réagir.</p>
        </>
      )}
    </Menu>
  )
}

/** Cadre des écrans étudiant : colonne de 460 px, logo et menu ☰. */
function StudentShell({ className = '', children }) {
  return (
    <main className={`st student-root ${className}`} draggable={false}>
      <header className="st-top">
        <Logo size="sm" />
        <StudentMenu />
      </header>
      {children}
    </main>
  )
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
      <form className="st-join" onSubmit={(e) => { e.preventDefault(); join.submit() }}>
        <label htmlFor="st-code">Code de la salle</label>
        <input
          id="st-code"
          className="code-input"
          value={join.code}
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABC234"
          onChange={(e) => join.setCode(e.target.value.toUpperCase())}
        />
        {join.error && <p className="error" role="alert">{join.error}</p>}
        <button type="submit" className="btn primary wide" disabled={join.busy || join.code.trim().length !== 6}>
          {join.busy ? 'Connexion…' : 'Rejoindre'}
        </button>
      </form>
      {/* Page de connexion directement : un étudiant n'est jamais envoyé vers « Mes salles » */}
      <Link className="st-teacher" to="/prof/connexion">Vous êtes enseignant·e ?</Link>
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
  useStudentScreen()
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
      <StudentShell>
        <h1 className="st-page-title">Rejoindre un cours</h1>
        <p className="st-lead">Entre le code affiché par ton prof.</p>
        <JoinForm join={join} />
      </StudentShell>
    )
  }

  return (
    <MyCourses rooms={rooms} onForget={forget} onRefresh={refreshRooms}>
      <JoinForm join={join} />
    </MyCourses>
  )
}

// ---------- /s/:code : une salle ----------
export function RoomPage() {
  const { code: rawCode } = useParams()
  const code = normalizeCode(rawCode)
  useStudentScreen()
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

  if (room) return <Room key={room.id} room={room} />

  return (
    <StudentShell>
      {joining ? (
        <p className="st-joining" role="status">Connexion à la salle…</p>
      ) : (
        <>
          <h1 className="st-page-title">Rejoindre un cours</h1>
          <p className="st-lead">Entre le code affiché par ton prof.</p>
          <JoinForm join={join} />
        </>
      )}
    </StudentShell>
  )
}

// ---------- « Mes cours » ----------
function MyCourses({ rooms, onForget, onRefresh, children }) {
  const [liveRooms, setLiveRooms] = useState(() => new Set())
  const [forgetting, setForgetting] = useState(null) // salle à retirer (confirmation)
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
    <StudentShell>
      <h1 className="st-page-title">Mes cours</h1>
      <ul className="st-courses">
        {rooms.map((r) => {
          const inner = (
            <>
              <span className="st-course-name"><bdi>{r.titre}</bdi></span>
              <span className="st-course-meta">
                {r.code && <span className="st-code">{r.code}</span>}
                {liveRooms.has(r.id) && <span className="st-pill is-live"><i aria-hidden="true" />En cours</span>}
              </span>
            </>
          )
          return (
            <li key={r.id} className="st-course">
              {r.code
                ? <Link className="st-course-open" to={roomPath(r.code)}>{inner}</Link>
                : <span className="st-course-open" aria-disabled="true">{inner}</span>}
              <button type="button" className="btn flat" onClick={() => setForgetting(r)} aria-label={`Retirer ${r.titre}`}>
                Retirer
              </button>
            </li>
          )
        })}
      </ul>
      <h2 className="st-page-title st-add-title">Ajouter un cours</h2>
      {children}

      <Dialog open={!!forgetting} onClose={() => setForgetting(null)} title="Retirer ce cours ?" labelId="st-forget-title">
        <p className="st-dlg-text">
          « <bdi>{forgetting?.titre}</bdi> » ne sera plus dans tes cours sur ce téléphone. Tu pourras le rejoindre à nouveau avec son code.
        </p>
        <div className="st-dlg-actions">
          <button type="button" className="btn" onClick={() => setForgetting(null)} autoFocus>Garder</button>
          <button type="button" className="btn stop" onClick={() => { onForget(forgetting.id); setForgetting(null) }}>Retirer</button>
        </div>
      </Dialog>
    </StudentShell>
  )
}

/** État affiché à la place du bouton « Je suis perdu ». */
function StateCard({ kind, title, children, action }) {
  return (
    <div className={`st-state is-${kind}`} role="status">
      <b>{title}</b>
      <span>{children}</span>
      {action}
    </div>
  )
}

// ---------- Une salle : « Aujourd'hui », « Historique » et « Mes questions » ----------
function Room({ room }) {
  // Relecture de secours toutes les 5 s ; Realtime et les signaux du prof déclenchent une relecture immédiate
  const { sessions, current, loaded, reload: reloadSessions } = useRoomSessions(room.id, FALLBACK_MS)
  const data = useRoomQuestions(room.id, FALLBACK_MS)
  const reloadQuestions = data.reload
  const online = useOnline()
  // Réactions proposées par le prof (emojis ou mots), mises à jour en direct
  const reactionSettings = useReactionSettings(room.id, { pollMs: SETTINGS_FALLBACK_MS })
  const reloadSettings = reactionSettings.reload
  useRoomNudges(room.id, (what) => {
    if (what === 'room') return reloadSettings()
    if (what === 'all') reloadSettings()
    if (what !== 'sessions') reloadQuestions()
    if (what !== 'questions') reloadSessions()
  })
  // Réseau revenu : tout est relu tout de suite
  useEffect(() => {
    if (!online) return
    reloadSessions()
    reloadQuestions()
  }, [online, reloadSessions, reloadQuestions])
  // Mes questions : relues dès que les questions de la salle changent (nouvelle, ✓ répondue…)
  const signature = data.questions.map((q) => `${q.id}:${q.answered_at ? 1 : 0}`).join(',')
  const [answeredToast, setAnsweredToast] = useState(false)
  const toastTimer = useRef(null)
  const my = useMyQuestions(room.id, signature, () => {
    haptic('answered') // pas de geste ici : on tente quand même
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
  // Champ de question actif sur téléphone (clavier ouvert) : le grand bouton se fait petit
  const [typing, setTyping] = useState(false)
  const live = !!current
  // Séance en pause (le prof la reprendra) : ni signal, ni question, ni réaction
  const paused = !!current?.paused_at
  // Séances passées visibles (une séance terminée sans question n'est pas comptée)
  const hasHistory = sessions.some((s) => s.ended_at && data.questions.some((q) => q.session_id === s.id))
  // Présent tant que la page est ouverte pendant une séance
  useStudentPresence(room.id, live)
  // Vibration au contact du doigt (en même temps que l'effet enfoncé)
  const pressFx = useRef(null)

  // À l'ouverture sans séance : l'historique s'il y en a un (l'onglet de l'adresse est gardé).
  // Séance qui démarre pendant que je suis là : « Aujourd'hui ». Séance qui se termine : je reste,
  // la carte « Séance terminée » mène à l'historique.
  const tabLive = useRef(null)
  useEffect(() => {
    if (!loaded) return
    const before = tabLive.current
    tabLive.current = live
    if (before === null) {
      if (!live && tabRef.current === 'today' && hasHistory) setTab('history')
      return
    }
    if (before === live) return
    if (live && tabRef.current !== 'mine') setTab('today')
    setStatus('')
    setTyping(false)
  }, [live, loaded, hasHistory, setTab])

  async function sendSignal() {
    // Synchrone, avant tout await : sinon Chrome ignore la vibration
    const fx = pressFx.current
    pressFx.current = null
    if (!fx?.vib) haptic('lost')
    setBusy(true)
    setStatus('')
    const { error } = await supabase.from('signals').insert({ room_id: room.id })
    setBusy(false)
    setStatus(error ? `Erreur : ${error.message}` : 'Signal envoyé ✔ L’enseignant·e est prévenu·e.')
    clearTimeout(statusTimer.current)
    statusTimer.current = setTimeout(() => setStatus(''), 5000)
  }

  const pill = !online
    ? { cls: 'is-off', text: 'Hors ligne' }
    : live
      ? paused ? { cls: 'is-paused', text: 'En pause' } : { cls: 'is-live', text: 'En cours' }
      : hasHistory ? { cls: '', text: 'Séance terminée' } : { cls: '', text: 'Pas commencée' }

  const questionsBlock = (readOnly) => (
    <StudentQuestions
      roomId={room.id}
      sessionId={current.id}
      data={data}
      settings={reactionSettings.settings}
      onRefused={reloadSettings}
      paused={readOnly}
      onTyping={setTyping}
      hideErrors={!online}
    />
  )

  let today = null
  if (!online) {
    today = (
      <>
        <StateCard kind="off" title="Connexion perdue">
          Vérifie ton réseau. La page se remet à jour dès que la connexion revient.
        </StateCard>
        {live && questionsBlock(true)}
      </>
    )
  } else if (live && paused) {
    today = (
      <>
        <StateCard kind="paused" title="Séance en pause">
          Le prof reprend bientôt. Tu pourras de nouveau poser tes questions et dire que tu es perdu.
        </StateCard>
        {questionsBlock(true)}
      </>
    )
  } else if (live) {
    today = (
      <>
        <button
          type="button"
          className={`st-lost${pressed ? ' pressed' : ''}`}
          onClick={sendSignal}
          disabled={busy}
          draggable={false}
          onPointerDown={() => {
            if (busy) return
            setPressed(true)
            // iPhone : le « tic » haptique part au clic (vrai geste pour Safari), pas ici
            pressFx.current = { vib: haptic('lost', { early: true }) }
          }}
          onPointerUp={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          onPointerCancel={() => { setPressed(false); pressFx.current = null }}
        >
          Je suis perdu 😵
        </button>
        {/* Zone de hauteur fixe déjà réservée : le message n'insère rien dans la page */}
        <p className={`st-status${status.startsWith('Erreur') ? ' is-error' : ''}`} role="status" aria-live="polite">
          {status}
        </p>
        {questionsBlock(false)}
      </>
    )
  } else if (hasHistory) {
    today = (
      <StateCard
        kind="ended"
        title="Séance terminée"
        action={<button type="button" className="btn" onClick={() => setTab('history')}>Voir l’historique</button>}
      >
        Pas de séance en cours. Tu peux consulter l’historique.
      </StateCard>
    )
  } else {
    today = (
      <StateCard kind="waiting" title="Pas de séance en cours">
        La page s’ouvre toute seule dès que le prof démarre la séance.
      </StateCard>
    )
  }

  return (
    <StudentShell className={`${live ? 'is-live' : ''}${typing && tab === 'today' ? ' is-typing' : ''}`}>
      <section className="st-room">
        {/* « Algorithmique · Récursivité et pile d'appels » : sujet du jour de la séance en cours */}
        <h1>
          <bdi>{room.titre}</bdi>
          {live && current?.subject && (
            <span className="st-subject"><span aria-hidden="true"> · </span><bdi>{current.subject}</bdi></span>
          )}
        </h1>
        <div className="st-meta">
          {loaded ? <span className={`st-pill ${pill.cls}`}><i aria-hidden="true" />{pill.text}</span> : <span />}
          {room.code && <span className="st-code" aria-label={`Code ${room.code.split('').join(' ')}`}>{room.code}</span>}
        </div>
      </section>

      <div className="st-tabs" role="tablist" aria-label="Vues de la salle">
        <button type="button" role="tab" aria-selected={tab === 'today'} onClick={() => setTab('today')}>
          Aujourd’hui
        </button>
        <button type="button" role="tab" aria-selected={tab === 'history'} onClick={() => setTab('history')}>
          Historique
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => { setTab('mine'); my.reload() }}>
          Mes questions
        </button>
      </div>

      {!loaded && <p className="st-joining" role="status">Chargement…</p>}
      {loaded && tab === 'today' && today}

      {loaded && tab === 'history' && (
        <SessionHistory
          sessions={sessions}
          questions={data.questions}
          reactions={data.reactions}
          emptyText="Aucune séance passée pour l’instant."
          labels={reactionSettings.settings.labels}
          openFirst
        />
      )}

      {loaded && tab === 'mine' && <MyQuestions data={my} roomReactions={data.reactions} labels={reactionSettings.settings.labels} />}

      {answeredToast && <div className="st-answer-toast" role="status" aria-live="polite">✓ Le prof a répondu à ta question</div>}
    </StudentShell>
  )
}

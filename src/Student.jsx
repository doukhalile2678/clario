import { useCallback, useEffect, useRef, useState } from 'react'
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
import useStudentTheme, { ThemeToggle } from './studentTheme.jsx'
import useAppLike from './appLike.js'
import { canVibrate, haptic, playSound, useFirstSoundNotice, useStudentSound } from './studentFeedback.js'
import useLayoutShiftLog from './layoutShiftLog.js'

// « Mes cours » : toutes les salles rejointes sur ce téléphone
const ROOMS_KEY = 'clario_student_rooms'
const LEGACY_KEY = 'clario_student_room' // ancienne version : une seule salle
const FALLBACK_MS = 5000

function loadRooms() {
  try {
    const list = JSON.parse(localStorage.getItem(ROOMS_KEY))
    if (Array.isArray(list)) return list
  } catch { /* ignoré */ }
  try {
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY))
    if (old?.id) return [old]
  } catch { /* ignoré */ }
  return []
}

function saveRooms(list) {
  localStorage.setItem(ROOMS_KEY, JSON.stringify(list))
  localStorage.removeItem(LEGACY_KEY)
}

async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return
  const { error } = await supabase.auth.signInAnonymously()
  if (error) throw error
}

export default function Student() {
  const [rooms, setRooms] = useState(loadRooms)
  // Une seule salle mémorisée : on l'ouvre directement ; plusieurs : l'étudiant choisit
  const [openId, setOpenId] = useState(() => {
    const list = loadRooms()
    return list.length === 1 ? list[0].id : null
  })
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const autoJoinDone = useRef(false)
  // Arrivée par QR code (?code=) : on garde l'écran étudiant simple, sans landing
  const [fromQr] = useState(() => new URLSearchParams(window.location.search).has('code'))

  const updateRooms = useCallback((fn) => {
    setRooms((list) => {
      const next = fn(list)
      saveRooms(next)
      return next
    })
  }, [])

  async function join(rawCode) {
    setError('')
    setBusy(true)
    try {
      await ensureSession()
      const clean = rawCode.trim().toUpperCase()
      const { data, error } = await supabase.rpc('join_room', { p_code: clean })
      if (error) throw error
      const joined = { ...(Array.isArray(data) ? data[0] : data), code: clean }
      updateRooms((list) => [joined, ...list.filter((r) => r.id !== joined.id)])
      setOpenId(joined.id)
      setCode('')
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

  function forget(id) {
    updateRooms((list) => list.filter((r) => r.id !== id))
    if (openId === id) setOpenId(null)
  }

  // Titres à jour (le prof peut renommer une matière)
  const refreshTitles = useCallback((fresh) => {
    updateRooms((list) => list.map((r) => {
      const f = fresh.find((x) => x.id === r.id)
      return f && f.titre !== r.titre ? { ...r, titre: f.titre } : r
    }))
  }, [updateRooms])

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

  const openRoom = rooms.find((r) => r.id === openId)
  // Mode sombre : écrans étudiant uniquement (la landing garde son propre design)
  const showLanding = !openRoom && rooms.length === 0 && !fromQr
  const theme = useStudentTheme(!showLanding)
  // Sons discrets (🔔 / 🔕) : l'audio démarre au premier toucher, jamais s'ils sont coupés
  const sound = useStudentSound(!showLanding)
  // Comportement d'appli (pas de sélection, pas de menu à l'appui long…) hors landing
  useAppLike(!showLanding)
  // Développement : affiche dans la console tout décalage de mise en page (doit rester à 0)
  useLayoutShiftLog()

  if (openRoom) return <Room room={openRoom} theme={theme} sound={sound} onBack={() => setOpenId(null)} />

  if (rooms.length > 0) {
    return (
      <MyCourses rooms={rooms} theme={theme} onOpen={setOpenId} onForget={forget} onTitles={refreshTitles}>
        {joinForm}
      </MyCourses>
    )
  }

  if (!fromQr) {
    return <Landing join={{ code, setCode, busy, error, submit: () => join(code) }} />
  }

  return (
    <main className="page student-root" draggable={false}>
      <ThemeToggle theme={theme} className="theme-corner" />
      <Logo size="lg" slogan />
      {joinForm}
    </main>
  )
}

// ---------- « Mes cours » ----------
function MyCourses({ rooms, theme, onOpen, onForget, onTitles, children }) {
  const [liveRooms, setLiveRooms] = useState(() => new Set())
  const ids = rooms.map((r) => r.id).join(',')

  const refresh = useCallback(async () => {
    const list = ids.split(',').filter(Boolean)
    if (!list.length) return
    const { data } = await supabase.from('sessions').select('room_id').in('room_id', list).is('ended_at', null)
    if (data) setLiveRooms(new Set(data.map((s) => s.room_id)))
    const { data: fresh } = await supabase.from('rooms').select('id, titre').in('id', list)
    if (fresh?.length) onTitles(fresh)
  }, [ids, onTitles])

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
        {rooms.map((r) => (
          <li key={r.id} className="card course-item">
            <button type="button" className="course-open" onClick={() => onOpen(r.id)}>
              <span className="course-name">{r.titre}</span>
              <span className="course-meta">
                {r.code && <span className="code-pill small-pill">{r.code}</span>}
                {liveRooms.has(r.id) && <span className="badge live-badge">● En cours</span>}
              </span>
            </button>
            <button
              type="button"
              className="secondary small course-forget"
              onClick={() => { if (window.confirm(`Retirer « ${r.titre} » de tes cours sur ce téléphone ?`)) onForget(r.id) }}
              aria-label={`Retirer ${r.titre}`}
            >
              Retirer
            </button>
          </li>
        ))}
      </ul>
      <h2 className="courses-add">Ajouter un cours</h2>
      {children}
      <VibrationTest />
    </main>
  )
}

// ---------- Une salle : « Aujourd'hui », « Historique » et « Mes questions » ----------
function Room({ room, theme, sound, onBack }) {
  // Relecture de secours toutes les 5 s ; Realtime et les signaux du prof déclenchent une relecture immédiate
  const { sessions, current, loaded, reload: reloadSessions } = useRoomSessions(room.id, FALLBACK_MS)
  const data = useRoomQuestions(room.id, FALLBACK_MS)
  const reloadQuestions = data.reload
  useRoomNudges(room.id, (what) => {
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
  const [tab, setTab] = useState('today')
  const [status, setStatus] = useState('')
  const statusTimer = useRef(null)
  useEffect(() => () => clearTimeout(statusTimer.current), [])
  const [busy, setBusy] = useState(false)
  // Effet « enfoncé » dès le contact du doigt (pointerdown), sans attendre le clic
  const [pressed, setPressed] = useState(false)
  const live = !!current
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

  // Passage en séance / hors séance en direct
  useEffect(() => {
    if (!loaded) return
    setTab((t) => (t === 'mine' ? t : live ? 'today' : 'history'))
    setStatus('')
  }, [live, loaded])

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
          <button className="secondary small" onClick={onBack}>Mes cours</button>
        </div>
      </header>
      <div className="room-head">
        <strong className="room-title">{room.titre}</strong>
        {loaded && (live || sessions.length > 0) && (
          <span className={`badge st-status${live ? ' is-live' : ''}`}>
            <i className="st-dot" aria-hidden="true" />
            {live ? 'En cours' : 'Séance terminée'}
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

      {loaded && tab === 'today' && live && (
        <>
          <button
            className={`lost-button${pressed ? ' pressed' : ''}`}
            onClick={sendSignal}
            disabled={busy}
            draggable={false}
            onPointerDown={() => {
              if (busy) return
              setPressed(true)
              pressFx.current = { vib: haptic('lost'), snd: playSound('lost') }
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
          <StudentQuestions roomId={room.id} sessionId={current.id} data={data} />
        </>
      )}

      {loaded && tab === 'history' && (
        <SessionHistory
          sessions={sessions}
          questions={data.questions}
          reactions={data.reactions}
          openAll
          emptyText="Aucune séance passée pour l'instant."
        />
      )}

      {loaded && tab === 'mine' && <MyQuestions data={my} roomReactions={data.reactions} />}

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

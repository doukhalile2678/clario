import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { supabase } from './supabase.js'
import LostRing, { lostPercent } from './LostRing.jsx'
import QuestionWall from './QuestionWall.jsx'
import ThemesPanel from './ThemesPanel.jsx'
import Logo from './Logo.jsx'
import { ClarioSymbol } from './ClarioLogo.jsx'
import { Crumbs } from './ProfHeader.jsx'
import { profRoomPath } from './profRooms.js'
import FloatLayer, { useFloats, newReactionEmojis } from './FloatLayer.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import { useRoomPresence } from './presence.js'
import { logStatus } from './realtime.js'
import { rankThemes, questionTags, splitThemes, kindOf, KIND_OFF } from './themeUtils.js'
import * as sound from './sound.js'
import { MIN_SCAN_MS, revealDuration } from './analysisTiming.js'
import { useProf } from './auth.jsx'
import { saveWithGoogle } from './googleAuth.js'
import { authErrorMessage } from './authErrors.js'
import useAnalysisStatus, { formatLeft } from './useAnalysisStatus.js'
import { ReactionEditor, ReactionQuickPanel } from './ReactionSettings.jsx'
import { DEFAULT_SETTINGS, STYLES, styleOf } from './reactions.js'

const REFRESH_MS = 15000
const QUESTIONS_POLL_MS = 3000
const MODERATION_POLL_MS = 10000
const MAX_FLOATS_PER_UPDATE = 15
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Refus du serveur dont le message se suffit (sans « Analyse impossible : »)
const CLEAR_REFUSALS = new Set(['busy', 'prof_daily', 'global_daily', 'trial_limit', 'trial_daily', 'trial_expired'])
// Refus qui proposent l'enregistrement avec Google (prof en essai)
const GOOGLE_REFUSALS = new Set(['trial_limit', 'trial_daily', 'trial_expired'])

export default function ProfRoom({ room, session, sessionNumber, onEndSession, nudge, reactionSettings = DEFAULT_SETTINGS, onSaveReactions }) {
  // Réactions sur l'écran projeté : 'animees' (flottants), 'discretes' (compteurs), 'masquees'
  const screen = reactionSettings.screen
  const screenRef = useRef(screen)
  screenRef.current = screen
  const [rxOpen, setRxOpen] = useState(false)     // panneau rapide « Réactions »
  const [rxEditor, setRxEditor] = useState(false) // éditeur complet, par-dessus l'écran
  const rxRef = useRef(null)
  const phaseKey = `clario_phase_${session.id}`
  const [phase, setPhase] = useState(() => localStorage.getItem(phaseKey) || 'accueil')
  const [members, setMembers] = useState(0)
  const [lost, setLost] = useState(0)
  const [live, setLive] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const { questions: roomQuestions, reactions, loaded, error: questionsError, reload: reloadQuestions } =
    useRoomQuestions(room.id, QUESTIONS_POLL_MS)
  // Mises à jour optimistes (masquer, ✓) : { [questionId]: { hidden_at?, answered_at? } }
  const [overrides, setOverrides] = useState({})
  // Le mur ne montre que les questions visibles de la séance en cours
  const sessionQuestions = useMemo(
    () => roomQuestions
      .filter((q) => q.session_id === session.id)
      .map((q) => (overrides[q.id] ? { ...q, ...overrides[q.id] } : q)),
    [roomQuestions, session.id, overrides])
  const questions = useMemo(() => sessionQuestions.filter((q) => !q.hidden_at), [sessionQuestions])
  const hiddenQuestions = useMemo(() => sessionQuestions.filter((q) => q.hidden_at), [sessionQuestions])
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const [undo, setUndo] = useState(null) // question masquée à l'instant (annulable)
  const undoTimer = useRef(null)
  // « X messages retirés par la modération » : un nombre, jamais le texte
  const [moderated, setModerated] = useState(0)
  const loadModerated = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_moderation_count', { p_session_id: session.id })
    if (!error && typeof data === 'number') setModerated(data)
  }, [session.id])
  useEffect(() => {
    loadModerated()
    const timer = setInterval(loadModerated, MODERATION_POLL_MS)
    return () => clearInterval(timer)
  }, [loadModerated])
  // Présence réelle ; à défaut, nombre de membres de la salle
  const presence = useRoomPresence(room.id)
  const connectedCount = presence.available ? presence.count : members
  const [themes, setThemes] = useState([])
  const [analysing, setAnalysing] = useState(false)   // scan en cours
  const [revealing, setRevealing] = useState(false)   // questions qui redeviennent nettes
  const [panelReady, setPanelReady] = useState(true)
  const [panelKey, setPanelKey] = useState(0)
  const [logoReplay, setLogoReplay] = useState(0) // analyse IA terminée : le petit logo se redessine
  const [aiMessage, setAiMessage] = useState(null)    // { type: 'error' | 'info', text, action?: 'google' }
  const { trial } = useProf()
  const [saving, setSaving] = useState(false)
  // Délai avant la prochaine analyse, analyses restantes, fin de l'essai (vérifiés par le serveur)
  const quota = useAnalysisStatus(room.id)

  // Essai : enregistrer avec Google (même compte, les salles restent). Retour sur « Mes salles ».
  async function save() {
    setSaving(true)
    try {
      await saveWithGoogle()
    } catch (e) {
      setSaving(false)
      setAiMessage({ type: 'error', text: authErrorMessage(e) })
    }
  }
  const [soundOn, setSoundOn] = useState(sound.isEnabled())
  const [volume, setVolume] = useState(sound.getVolume())
  const { items: floats, spawn, done: floatDone } = useFloats()
  // Écrans étroits : volume et « Tester le son » regroupés dans un menu ⋯
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef(null)

  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const spawnRef = useRef(spawn)
  spawnRef.current = spawn
  const timers = useRef([])
  const prevReactions = useRef(null)

  const joinUrl = `${window.location.origin}/?code=${room.code}`

  // Pic de « perdus » de la séance : enregistré dès que le pourcentage dépasse le pic connu
  const lostPct = lostPercent(lost, connectedCount)
  const peakRef = useRef(session.peak_lost_pct ?? 0)
  useEffect(() => {
    if (connectedCount <= 0 || lostPct <= peakRef.current) return
    peakRef.current = lostPct
    supabase.rpc('record_peak_lost', { p_session_id: session.id, p_pct: lostPct }).then(({ error }) => {
      if (error && import.meta.env.DEV) console.warn('[Clario] pic de perdus non enregistré :', error.message)
    })
  }, [lostPct, connectedCount, session.id])

  // Durée de la séance (« En direct · 32 min »), mise à jour toutes les 30 s
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  const elapsedMin = Math.max(0, Math.floor((now - new Date(session.started_at)) / 60000))
  const elapsed = elapsedMin < 60 ? `${elapsedMin} min` : `${Math.floor(elapsedMin / 60)} h ${String(elapsedMin % 60).padStart(2, '0')}`
  const startedAt = new Date(session.started_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const sessionLabel = sessionNumber ? ` · Séance ${sessionNumber}` : ''

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // Menu ⋯ : se ferme au clic à l'extérieur ou avec Échap
  useEffect(() => {
    if (!moreOpen) return undefined
    const onDown = (e) => { if (!moreRef.current?.contains(e.target)) setMoreOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setMoreOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [moreOpen])

  // Le navigateur n'autorise le son qu'après un geste : premier clic n'importe où
  useEffect(() => {
    const onFirstClick = () => sound.unlock()
    document.addEventListener('pointerdown', onFirstClick, { once: true })
    return () => document.removeEventListener('pointerdown', onFirstClick)
  }, [])

  const loadMembers = useCallback(async () => {
    const { count, error } = await supabase
      .from('room_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('room_id', room.id)
    if (!error) setMembers(count ?? 0)
  }, [room.id])

  const loadLost = useCallback(async () => {
    const { count, error } = await supabase
      .from('active_signals')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', room.id)
    if (!error) setLost(count ?? 0)
  }, [room.id])

  // Temps réel + relecture périodique (les signaux expirent après 2 min)
  useEffect(() => {
    loadMembers()
    loadLost()
    const channel = supabase
      .channel(`prof-room-${room.id}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_members', filter: `room_id=eq.${room.id}` },
        () => loadMembers())
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'signals', filter: `room_id=eq.${room.id}` },
        () => {
          loadLost()
          if (phaseRef.current === 'cours' && screenRef.current === 'animees') spawnRef.current(['😵'])
        })
      .subscribe(logStatus('écran prof : membres + signaux', (status) => setLive(status === 'SUBSCRIBED')))

    const timer = setInterval(() => { loadMembers(); loadLost() }, REFRESH_MS)
    return () => {
      clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [room.id, loadMembers, loadLost])

  // Nouvelles réactions = compteurs qui augmentent entre deux lectures
  useEffect(() => {
    if (!loaded) return
    const prev = prevReactions.current
    prevReactions.current = reactions
    if (!prev || phaseRef.current !== 'cours') return
    const fresh = newReactionEmojis(prev, reactions, MAX_FLOATS_PER_UPDATE)
    if (!fresh.length) return
    // Le son ne dépend que de la cloche ; les emojis ne flottent qu'en « Animées »
    if (screenRef.current === 'animees') spawn(fresh, (emoji) => sound.play(emoji))
    else sound.play(fresh[0])
  }, [reactions, loaded, spawn])

  // Panneau « Réactions » : se ferme au clic à l'extérieur ou avec Échap
  useEffect(() => {
    if (!rxOpen) return undefined
    const onDown = (e) => { if (!rxRef.current?.contains(e.target)) setRxOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setRxOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [rxOpen])
  useEffect(() => {
    if (!rxEditor) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setRxEditor(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [rxEditor])

  const loadThemes = useCallback(async () => {
    const query = (columns) => supabase
      .from('themes')
      .select(columns)
      .eq('session_id', session.id)
      .order('created_at', { ascending: true })
    let { data, error } = await query('id, room_id, session_id, titre, resume, question_ids, kind, created_at')
    // migration-sujet.sql pas encore collée : on relit sans la catégorie
    if (error && /kind/.test(error.message)) ({ data, error } = await query('id, room_id, session_id, titre, resume, question_ids, created_at'))
    if (!error) setThemes(data ?? [])
  }, [session.id])

  // Thèmes : lecture initiale + Realtime comme simple signal de relecture
  useEffect(() => {
    loadThemes()
    const channel = supabase
      .channel(`themes-${room.id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'themes', filter: `room_id=eq.${room.id}` },
        () => loadThemes())
      .subscribe(logStatus('écran prof : thèmes'))
    return () => { supabase.removeChannel(channel) }
  }, [room.id, loadThemes])

  // 3 catégories : thèmes du cours (priorités), « Organisation », « Hors sujet »
  const rankedThemes = useMemo(() => rankThemes(themes, reactions), [themes, reactions])
  const split = useMemo(() => splitThemes(themes), [themes])
  const offTopicIds = useMemo(() => (split.offTopic.length ? new Set(split.offTopic) : null), [split])
  const tags = useMemo(
    () => (analysing ? {} : questionTags(rankedThemes, split.organisation, split.offTopic)),
    [analysing, rankedThemes, split])
  const orgQuestions = useMemo(() => {
    const ids = new Set(split.organisation)
    return questions.filter((q) => ids.has(q.id))
  }, [questions, split])
  const offQuestions = useMemo(() => questions.filter((q) => offTopicIds?.has(q.id)), [questions, offTopicIds])

  // Filtre du mur (clic sur un thème ou un bloc). Après une nouvelle analyse, un thème garde
  // son filtre s'il existe encore (même titre) ; sinon retour à toutes les questions.
  const [filter, setFilter] = useState(null)
  useEffect(() => {
    if (!filter) return
    if (filter.type === 'theme' && !rankedThemes.some((t) => t.id === filter.id)) {
      const same = rankedThemes.find((t) => t.titre.toLowerCase() === filter.titre?.toLowerCase())
      setFilter(same ? { type: 'theme', id: same.id, titre: same.titre } : null)
    } else if (filter.type === 'organisation' && orgQuestions.length === 0) setFilter(null)
    else if (filter.type === 'hors_sujet' && offQuestions.length === 0) setFilter(null)
  }, [filter, rankedThemes, orgQuestions.length, offQuestions.length])
  const filterTheme = filter?.type === 'theme' ? rankedThemes.find((t) => t.id === filter.id) : null
  const filterIds = useMemo(() => {
    if (filter?.type === 'theme') return filterTheme ? new Set(filterTheme.question_ids ?? []) : null
    if (filter?.type === 'organisation') return new Set(split.organisation)
    if (filter?.type === 'hors_sujet') return offTopicIds ?? new Set()
    return null
  }, [filter, filterTheme, split, offTopicIds])
  const filterLabel = filterTheme?.titre ?? (filter?.type === 'organisation' ? 'Organisation' : filter?.type === 'hors_sujet' ? 'Hors sujet' : '')
  const chooseFilter = useCallback((f) => {
    if (f?.type === 'theme') {
      const t = rankedThemes.find((x) => x.id === f.id)
      setFilter(t ? { ...f, titre: t.titre } : null)
    } else setFilter(f)
  }, [rankedThemes])

  // « Remettre dans les questions » : la question quitte le bloc Hors sujet (jusqu'à la
  // prochaine analyse). Retirée tout de suite à l'écran ; relue si le serveur refuse.
  async function restoreQuestion(question) {
    setThemes((list) => list
      .map((t) => (kindOf(t) === KIND_OFF ? { ...t, question_ids: (t.question_ids ?? []).filter((id) => id !== question.id) } : t))
      .filter((t) => kindOf(t) !== KIND_OFF || t.question_ids.length > 0))
    const { error } = await supabase.rpc('unmark_off_topic', { p_question_id: question.id })
    if (error) {
      setAiMessage({ type: 'error', text: `Impossible de remettre la question : ${error.message}` })
    }
    loadThemes()
  }

  async function analyse() {
    if (analysing || revealing || quota.waitSeconds > 0 || quota.expired) return
    sound.unlock()
    setAiMessage(null)
    setPanelReady(false)
    setAnalysing(true)
    const stopScanSound = sound.startScan()
    const startedAt = performance.now()

    const { data, error } = await supabase.functions.invoke('analyze-questions', {
      body: { room_id: room.id },
    })
    await wait(Math.max(0, MIN_SCAN_MS - (performance.now() - startedAt)))

    let errorText = null
    let errorCode = null
    if (error) {
      errorText = error.message
      try {
        const payload = await error.context?.json()
        if (payload?.error) errorText = payload.error
        errorCode = payload?.code ?? null
        // Délai imposé (séance, IA très sollicitée) : compte à rebours sur le bouton
        if (payload?.retry_after) quota.delay(payload.retry_after)
      } catch { /* réponse non JSON */ }
    } else {
      // L'IA a pu cacher des questions : tout le monde relit tout de suite
      await Promise.all([loadThemes(), reloadQuestions(), loadModerated()])
      nudge?.('questions')
    }
    stopScanSound()
    setAnalysing(false)
    quota.refresh()

    if (errorText) {
      setPanelReady(true)
      // Délai de la séance : le compte à rebours du bouton suffit
      if (errorCode === 'cooldown') return
      setAiMessage({
        type: 'error',
        text: CLEAR_REFUSALS.has(errorCode) ? errorText : `Analyse impossible : ${errorText}`,
        // Essai épuisé ou terminé : on propose l'enregistrement Google
        action: GOOGLE_REFUSALS.has(errorCode) ? 'google' : undefined,
      })
      return
    }
    if (data?.message) {
      setPanelReady(true)
      setAiMessage({ type: 'info', text: data.message })
      return
    }

    // Les questions redeviennent nettes une par une, puis le bloc Thèmes arrive
    setRevealing(true)
    sound.play('tada')
    setLogoReplay((n) => n + 1)
    const revealMs = revealDuration(questions.length)
    timers.current.push(setTimeout(() => {
      setRevealing(false)
      setPanelKey((k) => k + 1)
      setPanelReady(true)
    }, revealMs))
  }

  function startCourse() {
    sound.unlock()
    localStorage.setItem(phaseKey, 'cours')
    setPhase('cours')
  }

  function toggleSound() {
    const next = !soundOn
    sound.setEnabled(next)
    setSoundOn(next)
    if (next) sound.play('👍')
  }

  function testSound() {
    sound.unlock()
    sound.play('test', { force: true })
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.()
  }

  async function endSession() {
    const problem = await onEndSession()
    if (problem) setAiMessage({ type: 'error', text: problem })
  }

  // Applique tout de suite un changement local ; le retire si le serveur refuse
  function applyOverride(id, patch) {
    setOverrides((o) => ({ ...o, [id]: { ...o[id], ...patch } }))
  }
  function dropOverride(id, field) {
    setOverrides((o) => {
      if (!o[id]) return o
      const rest = { ...o[id] }
      delete rest[field]
      const next = { ...o }
      if (Object.keys(rest).length) next[id] = rest
      else delete next[id]
      return next
    })
  }

  // Dès que le serveur renvoie la même valeur, le changement local n'est plus utile
  useEffect(() => {
    setOverrides((o) => {
      let changed = false
      const next = { ...o }
      for (const q of roomQuestions) {
        const ov = next[q.id]
        if (!ov) continue
        const rest = { ...ov }
        for (const field of ['hidden_at', 'answered_at']) {
          if (field in rest && !!rest[field] === !!q[field]) { delete rest[field]; changed = true }
        }
        if (Object.keys(rest).length) next[q.id] = rest
        else delete next[q.id]
      }
      return changed ? next : o
    })
  }, [roomQuestions])

  async function toggleAnswered(question) {
    const answered = !question.answered_at
    applyOverride(question.id, { answered_at: answered ? new Date().toISOString() : null })
    const { error } = await supabase.rpc('set_answered', { p_question_id: question.id, p_answered: answered })
    if (error) {
      dropOverride(question.id, 'answered_at')
      setAiMessage({ type: 'error', text: `Impossible de marquer la question : ${error.message}` })
      return
    }
    nudge?.('questions')
    reloadQuestions()
  }

  async function setHidden(question, hidden) {
    applyOverride(question.id, { hidden_at: hidden ? new Date().toISOString() : null })
    const { error } = await supabase.rpc('set_hidden', { p_question_id: question.id, p_hidden: hidden })
    if (error) {
      dropOverride(question.id, 'hidden_at')
      setAiMessage({ type: 'error', text: `Impossible de ${hidden ? 'masquer' : 'réafficher'} la question : ${error.message}` })
      return false
    }
    nudge?.('questions')
    reloadQuestions()
    return true
  }

  function hideQuestion(question) {
    // Le bandeau « Annuler » s'affiche tout de suite ; il disparaît si le serveur refuse
    clearTimeout(undoTimer.current)
    setUndo(question)
    undoTimer.current = setTimeout(() => setUndo(null), 6000)
    setHidden(question, true).then((ok) => {
      if (!ok) setUndo((u) => (u?.id === question.id ? null : u))
    })
  }

  async function undoHide() {
    const question = undo
    clearTimeout(undoTimer.current)
    setUndo(null)
    if (question) await setHidden(question, false)
  }

  useEffect(() => () => clearTimeout(undoTimer.current), [])
  useEffect(() => { if (hiddenQuestions.length === 0) setHiddenOpen(false) }, [hiddenQuestions.length])

  // « ← Salle » : quitte l'écran sans terminer la séance (elle continue)
  const backLink = <Link className="pf-btn-ghost" to={profRoomPath(room.id)}>← Salle</Link>
  // Essai : pastille discrète (l'écran est projeté devant la classe)
  const trialPill = trial && (
    <button
      type="button"
      className="pf-trial-chip"
      onClick={save}
      disabled={saving}
      title="Mode essai : enregistrez-vous avec Google pour garder cette salle"
    >
      {saving ? 'Redirection…' : 'Essai · Enregistrer'}
    </button>
  )
  // Bouton « Analyser » : compte à rebours, essai terminé ; analyses restantes, discrètes
  const waitSeconds = quota.waitSeconds
  const analyseLabel = analysing ? 'Analyse en cours…'
    : quota.expired ? 'Essai terminé'
    : waitSeconds > 0 ? `Prochaine analyse dans ${waitSeconds} s`
    : '✦ Analyser avec l’IA'
  const remaining = quota.status?.remaining
  const plural = remaining > 1 ? 's' : ''
  const quotaText = quota.status == null ? ''
    : quota.status.trial
      ? [
          quota.expired ? 'Essai terminé' : `Essai : ${remaining} analyse${plural} restante${plural}`,
          !quota.expired && quota.trialLeftMs != null && `salle active encore ${formatLeft(quota.trialLeftMs)}`,
        ].filter(Boolean).join(' · ')
      : `${remaining} analyse${plural} restante${plural} aujourd’hui`
  const googleAction = aiMessage?.action === 'google' && trial && (
    <button type="button" className="banner-action" onClick={save} disabled={saving}>
      {saving ? 'Redirection vers Google…' : 'Enregistrer avec Google'}
    </button>
  )

  // Sujet du jour : affiché sous le titre, modifiable pendant la séance (✎)
  const subjectEditor = (
    <SessionSubject
      session={session}
      nudge={nudge}
      onError={(text) => setAiMessage({ type: 'error', text })}
    />
  )

  const connected = `${connectedCount} étudiant${connectedCount > 1 ? 's' : ''} connecté${connectedCount > 1 ? 's' : ''}`

  if (phase === 'accueil') {
    return (
      <div className="screen welcome">
        <div className="pf-halo pf-halo-welcome" aria-hidden="true" />
        <header className="welcome-top">
          <Logo size="md" />
          <Crumbs
            className="pf-crumbs-seance"
            crumbs={[{ label: 'Mes salles', to: '/prof' }, { label: room.titre, to: profRoomPath(room.id) }, { label: 'Séance' }]}
          />
          <div className="screen-title-wrap">
            <h2 className="screen-title">{room.titre}{sessionLabel}</h2>
            {subjectEditor}
          </div>
          <span className="pf-live-badge big"><i className="pf-blink" />Séance en cours · {startedAt}</span>
          <div className="bar-actions">
            {trialPill}
            {backLink}
            <button className="pf-btn-ghost" onClick={testSound}>Tester le son</button>
            <button className="pf-btn-ghost" onClick={toggleFullscreen}>Plein écran</button>
            <button className="pf-btn-danger" onClick={endSession}>Terminer la séance</button>
          </div>
        </header>
        {aiMessage?.type === 'error' && <p className="pf-error pf-error-banner" role="alert">{aiMessage.text}{googleAction}</p>}
        <div className="welcome-body">
          <div className="qr welcome-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} bgColor="#FFFFFF" fgColor="#000000" />
          </div>
          <div className="welcome-side">
            <p className="hint">Scannez le QR code ou entrez le code</p>
            <div className="big-code">{room.code}</div>
            <p className="welcome-host">sur <b>{window.location.host}</b></p>
            <div className="welcome-actions">
              <div className="counter">
                <span className="pf-ping" aria-hidden="true"><i /><i /></span>
                {connected}
              </div>
              <button className="start-button" onClick={startCourse}>Commencer le cours →</button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="screen course">
      <div className="pf-halo pf-halo-course" aria-hidden="true" />
      <header className="course-bar">
        <span className="course-logo" title="Clario AI">
          <ClarioSymbol key={logoReplay} size={30} animated={logoReplay > 0} title="Clario AI" />
        </span>
        <button className="mini-qr" onClick={() => setQrOpen(true)} title="Agrandir le QR code" aria-label="Agrandir le QR code">
          <QRCodeSVG value={joinUrl} size={96} marginSize={1} bgColor="#FFFFFF" fgColor="#000000" />
        </button>
        <div className="bar-info">
          <strong>{room.titre}{sessionLabel}</strong>
          {subjectEditor}
          <span>Code <b className="mono">{room.code}</b> · {connected}</span>
        </div>
        {live
          ? <span className="pf-live-badge"><i className="pf-blink" />En direct · {elapsed}</span>
          : <span className="pf-live-badge off"><i />Connexion…</span>}
        <div className="bar-actions">
          {trialPill}
          {backLink}
          {onSaveReactions && (
            <div className="rx-anchor" ref={rxRef}>
              <button
                type="button"
                className={`pf-btn-ghost rx-button${rxOpen ? ' is-open' : ''}`}
                onClick={() => setRxOpen((o) => !o)}
                aria-expanded={rxOpen}
                aria-controls="rx-quick-panel"
                title="Réactions des étudiants et écran projeté"
              >
                Réactions · {STYLES.find((st) => st.key === styleOf(reactionSettings))?.label ?? 'Personnalisé'}
              </button>
              {rxOpen && (
                <div id="rx-quick-panel" className="rx-popover" role="dialog" aria-label="Réactions">
                  <ReactionQuickPanel
                    settings={reactionSettings}
                    onSave={onSaveReactions}
                    onError={(problem) => setAiMessage({ type: 'error', text: `Réactions non modifiées : ${problem}` })}
                    onCustomize={() => { setRxOpen(false); setRxEditor(true) }}
                  />
                </div>
              )}
            </div>
          )}
          <button
            className="pf-btn-ghost sound-toggle"
            onClick={toggleSound}
            title={soundOn ? 'Couper le son' : 'Activer le son'}
            aria-label={soundOn ? 'Couper le son' : 'Activer le son'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
          <div className="bar-extra" ref={moreRef}>
            <button
              type="button"
              className="pf-btn-ghost bar-more"
              onClick={() => setMoreOpen((o) => !o)}
              aria-label="Plus d'options : volume et test du son"
              aria-expanded={moreOpen}
              aria-controls="bar-extra-items"
              title="Plus d'options"
            >
              ⋯
            </button>
            <div id="bar-extra-items" className={`bar-extra-items${moreOpen ? ' open' : ''}`}>
              <input
                type="range"
                className="volume-slider"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                disabled={!soundOn}
                aria-label="Volume des sons"
                title={`Volume : ${Math.round(volume * 100)} %`}
                onChange={(e) => { const v = Number(e.target.value); setVolume(v); sound.setVolume(v) }}
                onPointerUp={() => sound.play('👍')}
                onKeyUp={() => sound.play('👍')}
              />
              <button className="pf-btn-ghost" onClick={testSound}>Tester le son</button>
            </div>
          </div>
          <button className="pf-btn-ghost" onClick={toggleFullscreen}>Plein écran</button>
          <button className="pf-btn-danger" onClick={endSession}>Terminer la séance</button>
        </div>
      </header>

      {questionsError && <div className="error-banner">⚠️ {questionsError}</div>}
      {aiMessage && (
        <div className={aiMessage.type === 'error' ? 'error-banner' : 'info-banner'}>
          {aiMessage.type === 'error' ? '⚠️ ' : ''}{aiMessage.text}
          {googleAction}
          <button className="banner-close" onClick={() => setAiMessage(null)} aria-label="Fermer">×</button>
        </div>
      )}

      <main className={`course-main${themes.length > 0 && panelReady ? ' with-themes' : ''}`}>
        <aside className="course-ring">
          <p className="ring-kicker">Compréhension</p>
          <LostRing lost={lost} total={connectedCount} palette="dark" />
        </aside>
        <QuestionWall
          questions={questions}
          reactions={reactions}
          scanning={analysing}
          revealing={revealing}
          tags={tags}
          onRankChange={(kind, step) => sound.play(kind, { step })}
          onToggleAnswered={toggleAnswered}
          onHide={hideQuestion}
          offTopicIds={offTopicIds}
          filterIds={filterIds}
          filterLabel={filterLabel}
          onClearFilter={() => setFilter(null)}
          onRestore={restoreQuestion}
          screen={screen}
          labels={reactionSettings.labels}
          action={
            <div className="wall-actions">
              {moderated > 0 && (
                <span className="moderated-note">
                  {moderated} message{moderated > 1 ? 's' : ''} retiré{moderated > 1 ? 's' : ''} par la modération
                </span>
              )}
              {hiddenQuestions.length > 0 && (
                <button type="button" className="hidden-link" onClick={() => setHiddenOpen(true)}>
                  {hiddenQuestions.length} question{hiddenQuestions.length > 1 ? 's' : ''} masquée{hiddenQuestions.length > 1 ? 's' : ''}
                </button>
              )}
              {quotaText && <span className="ai-quota">{quotaText}</span>}
              <button
                className={`ai-button${waitSeconds > 0 || quota.expired ? ' waiting' : ''}`}
                onClick={analyse}
                disabled={analysing || revealing || waitSeconds > 0 || quota.expired}
                aria-live="polite"
              >
                {analyseLabel}
              </button>
            </div>
          }
        />
        {themes.length > 0 && panelReady && (
          <ThemesPanel
            key={panelKey}
            ranked={rankedThemes}
            orgQuestions={orgQuestions}
            offQuestions={offQuestions}
            analysing={analysing || revealing}
            waitSeconds={waitSeconds}
            blocked={quota.expired}
            onAnalyse={analyse}
            filter={filter}
            onFilter={chooseFilter}
            onToggleAnswered={toggleAnswered}
            onRestore={restoreQuestion}
            screen={screen}
            labels={reactionSettings.labels}
          />
        )}
      </main>

      <FloatLayer items={floats} onDone={floatDone} />

      {undo && (
        <div className="undo-toast" role="status">
          Question masquée aux étudiants.
          <button type="button" onClick={undoHide}>Annuler</button>
        </div>
      )}

      {hiddenOpen && (
        <div className="hidden-overlay" onClick={() => setHiddenOpen(false)}>
          <div className="hidden-panel" role="dialog" aria-label="Questions masquées" onClick={(e) => e.stopPropagation()}>
            <div className="hidden-head">
              <h3>Questions masquées</h3>
              <button className="pf-btn-ghost" onClick={() => setHiddenOpen(false)}>Fermer</button>
            </div>
            <p className="pf-muted pf-small">Les étudiants ne les voient plus et elles ne sont pas envoyées à l'analyse IA.</p>
            <ul className="hidden-list">
              {hiddenQuestions.map((q) => (
                <li key={q.id}>
                  <p>{q.texte}</p>
                  <button className="pf-btn-ghost" onClick={() => setHidden(q, false)}>Réafficher</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {rxEditor && (
        <div className="hidden-overlay rx-overlay" onClick={() => setRxEditor(false)}>
          <div className="hidden-panel rx-panel" role="dialog" aria-label="Personnaliser les réactions" onClick={(e) => e.stopPropagation()}>
            <div className="hidden-head">
              <h3>Réactions</h3>
              <button className="pf-btn-ghost" onClick={() => setRxEditor(false)}>Fermer</button>
            </div>
            <ReactionEditor settings={reactionSettings} onSave={onSaveReactions} compact />
          </div>
        </div>
      )}

      {qrOpen && (
        <div className="qr-overlay" onClick={() => setQrOpen(false)}>
          <div className="qr overlay-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} />
          </div>
          <div className="big-code">{room.code}</div>
          <p className="pf-muted">Cliquer pour fermer</p>
        </div>
      )}
    </div>
  )
}

// ---------- Sujet du jour (facultatif, 120 caractères au plus, vérifié par le serveur) ----------
function SessionSubject({ session, nudge, onError }) {
  const [shown, setShown] = useState(session.subject ?? null)
  useEffect(() => { setShown(session.subject ?? null) }, [session.subject])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  function open() {
    setDraft(shown ?? '')
    setEditing(true)
  }

  async function save(e) {
    e.preventDefault()
    const next = draft.replace(/\s+/g, ' ').trim() || null
    if (next === shown) { setEditing(false); return }
    setSaving(true)
    const { data, error } = await supabase.rpc('set_session_subject', { p_session_id: session.id, p_subject: next })
    setSaving(false)
    if (error) {
      onError(`Impossible de modifier le sujet du jour : ${error.message}`)
      return
    }
    setShown(data && 'subject' in data ? data.subject : next)
    setEditing(false)
    nudge?.('sessions')
  }

  if (editing) {
    return (
      <form className="subject-edit" onSubmit={save}>
        <input
          type="text"
          dir="auto"
          autoFocus
          maxLength={120}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setEditing(false) } }}
          placeholder="Sujet du jour (facultatif)"
          aria-label="Sujet du jour"
          disabled={saving}
        />
        <button type="submit" className="pf-btn-ghost" disabled={saving}>{saving ? '…' : 'OK'}</button>
        <button type="button" className="pf-btn-ghost" onClick={() => setEditing(false)} disabled={saving}>Annuler</button>
      </form>
    )
  }
  return shown ? (
    <span className="session-subject">
      <bdi className="subject-text" title={shown}>{shown}</bdi>
      <button type="button" className="subject-pencil" onClick={open} aria-label="Modifier le sujet du jour" title="Modifier le sujet du jour">✎</button>
    </span>
  ) : (
    <button type="button" className="subject-add" onClick={open}>+ Sujet du jour</button>
  )
}

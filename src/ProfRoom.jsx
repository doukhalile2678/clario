import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import LostRing, { LostBar, lostPercent } from './LostRing.jsx'
import QuestionWall from './QuestionWall.jsx'
import ThemesPanel from './ThemesPanel.jsx'
import Menu, { MenuItem, MenuLabel, MenuSeparator } from './Menu.jsx'
import { ThemeChoice } from './ui.jsx'
import GoogleButton from './GoogleButton.jsx'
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
import { DEFAULT_SETTINGS } from './reactions.js'

const REFRESH_MS = 15000
const QUESTIONS_POLL_MS = 3000
const MODERATION_POLL_MS = 10000
const MAX_FLOATS_PER_UPDATE = 15
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Refus du serveur dont le message se suffit (sans « Analyse impossible : »)
const CLEAR_REFUSALS = new Set(['busy', 'prof_daily', 'global_daily', 'trial_limit', 'trial_daily', 'trial_expired'])
// Téléphone du prof : une colonne, onglets « Questions » / « Thèmes IA »
const PHONE_QUERY = '(max-width: 899px)'

export default function ProfRoom({ room, session, onEndSession, nudge, reactionSettings = DEFAULT_SETTINGS, onSaveReactions }) {
  // Réactions sur l'écran projeté : 'animees' (flottants), 'discretes' (compteurs), 'masquees'
  const screen = reactionSettings.screen
  const screenRef = useRef(screen)
  screenRef.current = screen
  const navigate = useNavigate()
  // Panneau ouvert depuis la barre : 'reactions' | 'sound' | 'subject' | 'trial' | null
  const [panel, setPanel] = useState(null)
  const panelRef = useRef(null)
  const [rxEditor, setRxEditor] = useState(false) // éditeur complet des réactions, par-dessus l'écran
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [tab, setTab] = useState('questions')    // téléphone : 'questions' | 'themes'
  // Sujet du jour : affiché dans la barre, modifiable depuis ⋯
  const [subject, setSubject] = useState(session.subject ?? null)
  useEffect(() => { setSubject(session.subject ?? null) }, [session.subject])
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
  const [aiMessage, setAiMessage] = useState(null)    // { type: 'error' | 'info', text }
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

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // Panneau de la barre : se ferme au clic à l'extérieur ou avec Échap
  useEffect(() => {
    if (!panel) return undefined
    const onDown = (e) => {
      if (!panelRef.current?.contains(e.target) && !e.target.closest?.('.session-menu')) setPanel(null)
    }
    const onKey = (e) => { if (e.key === 'Escape') setPanel(null) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    panelRef.current?.querySelector('input, button:not(.session-pop-close)')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [panel])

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

  // Éditeur des réactions et confirmation de fin : Échap ferme
  useEffect(() => {
    if (!rxEditor && !confirmEnd) return undefined
    const onKey = (e) => { if (e.key === 'Escape') { setRxEditor(false); setConfirmEnd(false) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [rxEditor, confirmEnd])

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
    if (analysing || revealing || quota.waitSeconds > 0 || quota.expired || quota.status?.remaining === 0) return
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
      // Essai épuisé ou terminé : le bouton devient « Enregistrer avec Google pour regrouper »
      setAiMessage({
        type: 'error',
        text: CLEAR_REFUSALS.has(errorCode) ? errorText : `Regroupement impossible : ${errorText}`,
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
    const revealMs = revealDuration(questions.length)
    timers.current.push(setTimeout(() => {
      setRevealing(false)
      setPanelKey((k) => k + 1)
      setPanelReady(true)
      // Téléphone : on montre les thèmes dès qu'ils sont prêts
      if (window.matchMedia?.(PHONE_QUERY).matches) setTab('themes')
    }, revealMs))
  }

  function startCourse() {
    sound.unlock()
    localStorage.setItem(phaseKey, 'cours')
    setPhase('cours')
  }

  // Accueil : le mur s'affiche tout seul à la première question qui arrive
  const seenCount = useRef(null)
  useEffect(() => {
    if (phase !== 'accueil' || !loaded) return
    if (seenCount.current === null) { seenCount.current = questions.length; return }
    if (questions.length > seenCount.current) {
      localStorage.setItem(phaseKey, 'cours')
      setPhase('cours')
    }
  }, [phase, loaded, questions.length, phaseKey])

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

  const [ending, setEnding] = useState(false)
  async function endSession() {
    setEnding(true)
    const problem = await onEndSession()
    setEnding(false)
    if (problem) {
      setConfirmEnd(false)
      setAiMessage({ type: 'error', text: problem })
    }
  }

  // Sujet du jour (facultatif, 120 caractères au plus, vérifié par le serveur). Renvoie true si enregistré.
  async function saveSubject(draft) {
    const next = draft.replace(/\s+/g, ' ').trim() || null
    if (next === subject) return true
    const { data, error } = await supabase.rpc('set_session_subject', { p_session_id: session.id, p_subject: next })
    if (error) {
      setAiMessage({ type: 'error', text: `Impossible de modifier le sujet du jour : ${error.message}` })
      return false
    }
    setSubject(data && typeof data === 'object' && 'subject' in data ? data.subject : next)
    nudge?.('sessions')
    return true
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

  // ---------- Regrouper avec l'IA : un seul bouton (colonne de droite ; en bas sur téléphone) ----------
  const waitSeconds = quota.waitSeconds
  const remaining = quota.status?.remaining
  // Essai : plus de regroupement possible → le bouton propose l'enregistrement avec Google
  const noneLeft = remaining === 0
  const trialBlocked = !!trial && (quota.expired || noneLeft)
  const aiLabel = analysing || revealing ? 'Regroupement en cours…'
    : trialBlocked ? (saving ? 'Redirection vers Google…' : 'Enregistrer avec Google pour regrouper')
    : quota.expired ? 'Essai terminé'
    : noneLeft ? 'Plus de regroupement aujourd’hui'
    : waitSeconds > 0 ? `Prochain regroupement dans ${waitSeconds} s`
    : 'Regrouper avec l’IA'
  const aiDisabled = analysing || revealing || saving || (!trialBlocked && (waitSeconds > 0 || quota.expired || noneLeft))
  const plural = remaining > 1 ? 's' : ''
  const lastAt = themes.reduce((max, t) => Math.max(max, new Date(t.created_at).getTime() || 0), 0)
  const lastMin = lastAt ? Math.max(0, Math.floor((now - lastAt) / 60000)) : null
  const quotaText = [
    lastMin !== null && (lastMin < 1 ? 'Dernier regroupement à l’instant' : `Dernier regroupement il y a ${lastMin} min`),
    quota.status == null || quota.expired || !remaining ? null
      : quota.status.trial ? `${remaining} restant${plural} pendant l’essai`
      : `${remaining} restant${plural} aujourd’hui`,
  ].filter(Boolean).join(' · ')
  const aiButton = (
    <button
      type="button"
      className={`ai-button${aiDisabled && !analysing && !revealing ? ' waiting' : ''}${trialBlocked ? ' is-google' : ''}`}
      onClick={trialBlocked ? save : analyse}
      disabled={aiDisabled}
      aria-live="polite"
    >
      {aiLabel}
    </button>
  )
  const aiBlock = (
    <div className="ai-block">
      {aiButton}
      {quotaText && <p className="ai-quota">{quotaText}</p>}
    </div>
  )

  const studentsText = `${connectedCount} étudiant${connectedCount > 1 ? 's' : ''}`
  const trialLeft = quota.trialLeftMs != null && !quota.expired ? formatLeft(quota.trialLeftMs) : null
  const togglePanel = (name) => setPanel((p) => (p === name ? null : name))

  // ---------- Barre : nom · sujet ; à droite Essai, Plein écran, ⋯ (et le panneau ouvert) ----------
  const titleLine = (
    <p className="bar-title">
      <strong>{room.titre}</strong>
      {subject && <span className="bar-subject"> · <bdi>{subject}</bdi></span>}
    </p>
  )
  const barRight = (
    <div className="bar-right">
      {trial && (
        <button
          type="button"
          className={`pf-trial-chip${panel === 'trial' ? ' is-open' : ''}`}
          onClick={() => togglePanel('trial')}
          aria-expanded={panel === 'trial'}
          title="Salle d’essai : l’enregistrer avec Google"
        >
          {quota.expired ? 'Essai terminé' : trialLeft ? `Essai · ${trialLeft}` : 'Essai'}
        </button>
      )}
      <button type="button" className="pf-btn-ghost bar-fullscreen" onClick={toggleFullscreen}>Plein écran</button>
      <Menu label="Options de la séance" className="session-menu">
        {(close) => (
          <>
            {onSaveReactions && (
              <MenuItem close={close} onClick={() => setPanel('reactions')}>Réactions et écran projeté</MenuItem>
            )}
            <MenuItem close={close} onClick={() => setPanel('sound')}>Son · {soundOn ? 'activé' : 'coupé'}</MenuItem>
            <MenuItem close={close} onClick={() => setPanel('subject')}>Sujet du jour</MenuItem>
            {hiddenQuestions.length > 0 && (
              <MenuItem close={close} onClick={() => setHiddenOpen(true)}>
                Questions masquées · {hiddenQuestions.length}
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuLabel>Apparence</MenuLabel>
            <ThemeChoice space="prof" />
            <MenuSeparator />
            <MenuItem close={close} onClick={() => navigate(profRoomPath(room.id))}>Retour à la salle</MenuItem>
            <MenuItem close={close} danger onClick={() => setConfirmEnd(true)}>Terminer la séance</MenuItem>
          </>
        )}
      </Menu>
      {panel && (
        <div className="session-pop" ref={panelRef} role="dialog" aria-label={POP_TITLES[panel]}>
          <div className="session-pop-head">
            <h3>{POP_TITLES[panel]}</h3>
            <button type="button" className="session-pop-close" onClick={() => setPanel(null)} aria-label="Fermer">×</button>
          </div>
          {panel === 'reactions' && (
            <ReactionQuickPanel
              settings={reactionSettings}
              onSave={onSaveReactions}
              onError={(problem) => setAiMessage({ type: 'error', text: `Réactions non modifiées : ${problem}` })}
              onCustomize={() => { setPanel(null); setRxEditor(true) }}
            />
          )}
          {panel === 'sound' && (
            <div className="sound-pop">
              <button type="button" className="pf-btn-ghost" onClick={toggleSound} aria-pressed={soundOn}>
                {soundOn ? '🔊 Son activé' : '🔇 Son coupé'}
              </button>
              <label className="sound-volume">
                <span>Volume</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={volume}
                  disabled={!soundOn}
                  onChange={(e) => { const v = Number(e.target.value); setVolume(v); sound.setVolume(v) }}
                  onPointerUp={() => sound.play('👍')}
                  onKeyUp={() => sound.play('👍')}
                />
              </label>
              <button type="button" className="pf-btn-ghost" onClick={testSound}>Tester le son</button>
            </div>
          )}
          {panel === 'subject' && (
            <SubjectForm subject={subject} onSave={saveSubject} onDone={() => setPanel(null)} />
          )}
          {panel === 'trial' && (
            <div className="trial-pop">
              <p>
                {quota.expired
                  ? 'L’essai de cette salle est terminé.'
                  : trialLeft ? `Salle d’essai : active encore ${trialLeft}.` : 'Salle d’essai.'}
                {' '}Enregistrez-la avec Google pour la garder, avec son historique.
              </p>
              <GoogleButton onClick={save} busy={saving} label="Enregistrer avec Google" />
            </div>
          )}
        </div>
      )}
    </div>
  )

  const banners = (
    <>
      {questionsError && <div className="error-banner">⚠️ {questionsError}</div>}
      {aiMessage && (
        <div className={aiMessage.type === 'error' ? 'error-banner' : 'info-banner'} role={aiMessage.type === 'error' ? 'alert' : 'status'}>
          {aiMessage.type === 'error' ? '⚠️ ' : ''}{aiMessage.text}
          <button className="banner-close" onClick={() => setAiMessage(null)} aria-label="Fermer">×</button>
        </div>
      )}
    </>
  )

  // Fenêtres par-dessus l'écran (les deux vues)
  const overlays = (
    <>
      {hiddenOpen && (
        <div className="hidden-overlay" onClick={() => setHiddenOpen(false)}>
          <div className="hidden-panel" role="dialog" aria-label="Questions masquées" onClick={(e) => e.stopPropagation()}>
            <div className="hidden-head">
              <h3>Questions masquées</h3>
              <button className="pf-btn-ghost" onClick={() => setHiddenOpen(false)}>Fermer</button>
            </div>
            <p className="pf-muted pf-small">Les étudiants ne les voient plus et l’IA ne les regroupe pas.</p>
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

      {confirmEnd && (
        <div className="hidden-overlay" onClick={() => !ending && setConfirmEnd(false)}>
          <div className="hidden-panel end-panel" role="alertdialog" aria-labelledby="end-title" aria-describedby="end-text" onClick={(e) => e.stopPropagation()}>
            <h3 id="end-title">Terminer la séance ?</h3>
            <p id="end-text">Les étudiants ne pourront plus signaler, poser de questions ni réagir. Les questions restent dans l’historique de la salle.</p>
            <div className="end-actions">
              <button type="button" className="pf-btn-ghost" onClick={() => setConfirmEnd(false)} disabled={ending} autoFocus>Annuler</button>
              <button type="button" className="pf-btn-danger" onClick={endSession} disabled={ending}>
                {ending ? 'Fin de la séance…' : 'Terminer la séance'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )

  if (phase === 'accueil') {
    return (
      <div className="screen welcome">
        <div className="pf-halo pf-halo-welcome" aria-hidden="true" />
        <header className="session-bar welcome-top">
          <div className="bar-info">{titleLine}</div>
          {barRight}
        </header>
        {banners}
        <div className="welcome-body">
          <div className="qr welcome-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} bgColor="transparent" fgColor="currentColor" />
          </div>
          <div className="welcome-side">
            <p className="hint">Scannez le QR code ou entrez le code</p>
            <div className="big-code">{room.code}</div>
            <p className="welcome-host">sur <b>{window.location.host}</b></p>
            <div className="welcome-actions">
              <div className="counter">
                <span className="pf-ping" aria-hidden="true"><i /><i /></span>
                {studentsText} connecté{connectedCount > 1 ? 's' : ''}
              </div>
              <button className="start-button" onClick={startCourse}>Voir les questions →</button>
            </div>
          </div>
        </div>
        {overlays}
      </div>
    )
  }

  const visibleCount = questions.filter((q) => !offTopicIds?.has(q.id)).length
  return (
    <div className={`screen course${tab === 'themes' ? ' tab-themes' : ''}`}>
      <div className="pf-halo pf-halo-course" aria-hidden="true" />
      <header className="session-bar course-bar">
        <button className="mini-qr" onClick={() => setQrOpen(true)} title="Agrandir le QR code" aria-label="Agrandir le QR code">
          <QRCodeSVG value={joinUrl} size={96} marginSize={1} bgColor="transparent" fgColor="currentColor" />
        </button>
        <div className="bar-info">
          {titleLine}
          <p className="bar-meta">
            <span>Code <b className="bar-code">{room.code}</b></span> · <span>{studentsText}</span> ·{' '}
            <span className={`bar-live${live ? '' : ' off'}`}>
              <i className={live ? 'pf-blink' : undefined} aria-hidden="true" />
              {live ? elapsed : 'connexion…'}
            </span>
          </p>
        </div>
        {barRight}
      </header>

      {banners}

      <main className={`course-main${analysing || revealing ? ' is-busy' : ''}`}>
        <aside className="course-ring" aria-label="Étudiants perdus">
          <p className="ring-kicker">Perdus</p>
          <LostRing lost={lost} total={connectedCount} />
          <LostBar lost={lost} total={connectedCount} />
        </aside>
        <nav className="course-tabs" aria-label="Vues">
          <button type="button" aria-pressed={tab === 'questions'} onClick={() => setTab('questions')}>
            Questions · {visibleCount}
          </button>
          <button type="button" aria-pressed={tab === 'themes'} onClick={() => setTab('themes')}>
            Thèmes IA
          </button>
        </nav>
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
          screen={screen}
          labels={reactionSettings.labels}
          action={moderated > 0 && (
            <span className="moderated-note">
              {moderated} message{moderated > 1 ? 's' : ''} retiré{moderated > 1 ? 's' : ''} par la modération
            </span>
          )}
        />
        <ThemesPanel
          key={panelKey}
          ranked={rankedThemes}
          orgQuestions={orgQuestions}
          offQuestions={offQuestions}
          action={aiBlock}
          pending={!panelReady}
          filter={filter}
          onFilter={(f) => { chooseFilter(f); if (f) setTab('questions') }}
          onRestore={restoreQuestion}
        />
      </main>
      {/* Téléphone : « Regrouper avec l'IA » fixé en bas (la colonne de droite cache le sien) */}
      <div className="ai-dock">{aiButton}</div>

      <FloatLayer items={floats} onDone={floatDone} />

      {undo && (
        <div className="undo-toast" role="status">
          Question masquée aux étudiants.
          <button type="button" onClick={undoHide}>Annuler</button>
        </div>
      )}

      {overlays}

      {qrOpen && (
        <div className="qr-overlay" onClick={() => setQrOpen(false)}>
          <div className="qr overlay-qr">
            <QRCodeSVG value={joinUrl} size={512} marginSize={2} bgColor="transparent" fgColor="currentColor" />
          </div>
          <div className="big-code">{room.code}</div>
          <p className="pf-muted">Cliquer pour fermer</p>
        </div>
      )}
    </div>
  )
}

const POP_TITLES = {
  reactions: 'Réactions et écran projeté',
  sound: 'Son',
  subject: 'Sujet du jour',
  trial: 'Salle d’essai',
}

// ---------- Sujet du jour (facultatif, 120 caractères au plus, vérifié par le serveur) ----------
function SubjectForm({ subject, onSave, onDone }) {
  const [draft, setDraft] = useState(subject ?? '')
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    const ok = await onSave(draft)
    setSaving(false)
    if (ok) onDone()
  }

  return (
    <form className="subject-form" onSubmit={submit}>
      <input
        type="text"
        dir="auto"
        maxLength={120}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Ex. : Récursivité et pile d’appels"
        aria-label="Sujet du jour"
        disabled={saving}
      />
      <p className="pf-help">Visible par les étudiants. Aide l’IA à repérer le hors sujet.</p>
      <button type="submit" className="pf-btn-ghost" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  )
}

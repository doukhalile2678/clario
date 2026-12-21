import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useNavigate } from 'react-router-dom'
import { supabase } from './supabase.js'
import LostRing, { lostPercent } from './LostRing.jsx'
import QuestionWall from './QuestionWall.jsx'
import SessionThemes from './SessionThemes.jsx'
import SessionActions, { SessionBarButtons } from './SessionActions.jsx'
import ProfShell, { BackButton } from './ProfShell.jsx'
import { QrFull } from './RoomDialogs.jsx'
import { ClarioLoader } from './ClarioLogo.jsx'
import { Dialog } from './ui.jsx'
import { profRoomPath, sessionNumber } from './profRooms.js'
import FloatLayer, { useFloats, newReactionEmojis } from './FloatLayer.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import { useRoomPresence } from './presence.js'
import { logStatus } from './realtime.js'
import { rankThemes, questionTags, splitThemes, kindOf, KIND_OFF } from './themeUtils.js'
import * as sound from './sound.js'
import { MIN_SCAN_MS } from './analysisTiming.js'
import useAnalysisStatus from './useAnalysisStatus.js'
import { ReactionEditor } from './ReactionSettings.jsx'
import { DEFAULT_SETTINGS } from './reactions.js'

const REFRESH_MS = 15000
const QUESTIONS_POLL_MS = 3000
const MODERATION_POLL_MS = 10000
const MAX_FLOATS_PER_UPDATE = 15
const UNDO_MS = 6000
const END_WARNING_MS = 10 * 60 * 1000   // bandeau « La séance se terminera à … »
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Refus du serveur dont le message se suffit (sans « Analyse impossible : »)
const CLEAR_REFUSALS = new Set(['busy', 'prof_daily', 'global_daily', 'trial_limit', 'trial_daily', 'trial_expired'])
// Questions et thèmes côte à côte à partir de 1280 px ; en dessous, des onglets
const SIDE_BY_SIDE = '(min-width: 1280px)'
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/**
 * Écran de la séance (prof) : jauge « perdus » et code, questions et thèmes, « Analyser avec l'IA »,
 * « Actions de séance ». La séance démarre quand le QR s'affiche en grand (« Commencer le cours »
 * ferme seulement le QR). Quitter propose : mettre en pause, terminer, ou rester.
 */
export default function ProfRoom({
  room, session, sessions = [], onEndSession, onPause, onResume, onExtend, nudge,
  reactionSettings = DEFAULT_SETTINGS, onSaveReactions,
}) {
  // Réactions sur l'écran projeté : 'animees' (flottants), 'discretes' (compteurs), 'masquees'
  const screen = reactionSettings.screen
  const screenRef = useRef(screen)
  screenRef.current = screen
  const navigate = useNavigate()
  const paused = !!session.paused_at
  const [actions, setActions] = useState({ open: false, sub: null, sub2: null })
  const [rxEditor, setRxEditor] = useState(false) // éditeur complet des réactions, par-dessus l'écran
  const [tab, setTab] = useState('questions')     // sous 1280 px : 'questions' | 'themes'
  const tabTouched = useRef(false)
  // Sujet du jour : affiché sous le titre, modifiable depuis « Actions de séance »
  const [subject, setSubject] = useState(session.subject ?? null)
  useEffect(() => { setSubject(session.subject ?? null) }, [session.subject])
  // QR en grand au démarrage (« Commencer le cours » le ferme), gardé par séance
  const phaseKey = `clario_phase_${session.id}`
  const [phase, setPhase] = useState(() => localStorage.getItem(phaseKey) || 'accueil')
  const [members, setMembers] = useState(0)
  const [lost, setLost] = useState(0)
  const [live, setLive] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [leaveTo, setLeaveTo] = useState(null) // « Quitter la séance ? » : adresse demandée
  const { questions: roomQuestions, reactions, loaded, error: questionsError, reload: reloadQuestions } =
    useRoomQuestions(room.id, QUESTIONS_POLL_MS)
  // Mises à jour optimistes (masquer, ✓) : { [questionId]: { hidden_at?, answered_at? } }
  const [overrides, setOverrides] = useState({})
  // L'écran ne montre que les questions visibles de la séance en cours
  const sessionQuestions = useMemo(
    () => roomQuestions
      .filter((q) => q.session_id === session.id)
      .map((q) => (overrides[q.id] ? { ...q, ...overrides[q.id] } : q)),
    [roomQuestions, session.id, overrides])
  const questions = useMemo(() => sessionQuestions.filter((q) => !q.hidden_at), [sessionQuestions])
  const hiddenQuestions = useMemo(() => sessionQuestions.filter((q) => q.hidden_at), [sessionQuestions])
  const questionsById = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions])
  const [undo, setUndo] = useState(null) // { text, run } : message en bas avec « Annuler »
  const undoTimer = useRef(null)
  const [notice, setNotice] = useState(null) // erreur hors analyse (masquer, sujet…)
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
  const [analysing, setAnalysing] = useState(false)
  const [enterKey, setEnterKey] = useState(0)          // nouvelle analyse : les thèmes entrent
  const [aiNote, setAiNote] = useState(null)           // { type: 'error' | 'info', text } à côté du bouton
  // Délai avant la prochaine analyse, analyses restantes, fin de l'essai (vérifiés par le serveur)
  const quota = useAnalysisStatus(room.id)

  const [soundOn, setSoundOn] = useState(sound.isEnabled())
  const [volume, setVolume] = useState(sound.getVolume())
  const { items: floats, spawn, done: floatDone } = useFloats()

  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const spawnRef = useRef(spawn)
  spawnRef.current = spawn
  const prevReactions = useRef(null)

  const joinUrl = `${window.location.origin}/?code=${room.code}`
  const number = sessionNumber(sessions, roomQuestions, session.id)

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

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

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
  // Pause ou reprise : la jauge se relit tout de suite (vide pendant la pause)
  useEffect(() => { loadLost() }, [paused, loadLost])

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

  // Questions ouvert par défaut tant qu'aucune analyse n'a été faite ; ensuite, les thèmes
  useEffect(() => {
    if (themes.length > 0 && !tabTouched.current) setTab('themes')
  }, [themes.length])
  const chooseTab = (next) => { tabTouched.current = true; setTab(next) }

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

  // Filtre des questions (« Voir dans les questions » d'un thème ou d'un bloc). Après une nouvelle
  // analyse, un thème garde son filtre s'il existe encore (même titre) ; sinon toutes les questions.
  const [filter, setFilter] = useState(null)
  useEffect(() => {
    if (!filter) return
    if (filter.type === 'theme' && !rankedThemes.some((t) => t.id === filter.id)) {
      const same = rankedThemes.find((t) => t.titre.toLowerCase() === filter.titre?.toLowerCase())
      setFilter(same ? { type: 'theme', id: same.id, titre: same.titre } : null)
    } else if (filter.type === 'organisation' && orgQuestions.length === 0) setFilter(null)
  }, [filter, rankedThemes, orgQuestions.length])
  const filterTheme = filter?.type === 'theme' ? rankedThemes.find((t) => t.id === filter.id) : null
  const filterIds = useMemo(() => {
    if (filter?.type === 'theme') return filterTheme ? new Set(filterTheme.question_ids ?? []) : null
    if (filter?.type === 'organisation') return new Set(split.organisation)
    return null
  }, [filter, filterTheme, split])
  const filterLabel = filterTheme?.titre ?? (filter?.type === 'organisation' ? 'Organisation' : '')
  const chooseFilter = useCallback((f) => {
    if (f?.type === 'theme') {
      const t = rankedThemes.find((x) => x.id === f.id)
      setFilter(t ? { ...f, titre: t.titre } : null)
    } else setFilter(f)
    if (f) chooseTab('questions')
  }, [rankedThemes])

  // « Remettre dans les questions » : la question quitte le bloc Hors sujet (jusqu'à la
  // prochaine analyse). Retirée tout de suite à l'écran ; relue si le serveur refuse.
  async function restoreQuestion(question) {
    setThemes((list) => list
      .map((t) => (kindOf(t) === KIND_OFF ? { ...t, question_ids: (t.question_ids ?? []).filter((id) => id !== question.id) } : t))
      .filter((t) => kindOf(t) !== KIND_OFF || t.question_ids.length > 0))
    const { error } = await supabase.rpc('unmark_off_topic', { p_question_id: question.id })
    if (error) setNotice(`Impossible de remettre la question : ${error.message}`)
    loadThemes()
  }

  // ---------- Analyser avec l'IA (réponse réelle de l'Edge Function ; l'animation s'arrête avec elle) ----------
  const waitSeconds = quota.waitSeconds
  const remaining = quota.status?.remaining
  const minQuestions = quota.status?.min_questions ?? 3
  const noneLeft = remaining === 0
  const tooFew = questions.length < minQuestions
  const aiDisabled = analysing || waitSeconds > 0 || quota.expired || noneLeft || tooFew

  async function analyse() {
    if (aiDisabled) return
    sound.unlock()
    setAiNote(null)
    setAnalysing(true)
    const startedAt = performance.now()

    const { data, error } = await supabase.functions.invoke('analyze-questions', { body: { room_id: room.id } })
    let errorText = null
    let errorCode = null
    if (error) {
      errorText = error.message
      try {
        const payload = await error.context?.json()
        if (payload?.error) errorText = payload.error
        errorCode = payload?.code ?? null
        // Délai imposé (séance, IA très sollicitée) : compte à rebours à côté du bouton
        if (payload?.retry_after) quota.delay(payload.retry_after)
      } catch { /* réponse non JSON */ }
    } else {
      // Animation au moins MIN_SCAN_MS quand tout va bien ; un échec l'arrête tout de suite
      await wait(Math.max(0, MIN_SCAN_MS - (performance.now() - startedAt)))
      // Le mur va se réordonner d'un coup : pas de cascade de notes pendant 4 s
      sound.quietRanks(4000)
      // L'IA a pu cacher des questions : tout le monde relit tout de suite
      await Promise.all([loadThemes(), reloadQuestions(), loadModerated()])
      nudge?.('questions')
    }
    setAnalysing(false)
    quota.refresh()

    if (errorText) {
      if (errorCode === 'cooldown') return // le compte à rebours à côté du bouton suffit
      setAiNote({ type: 'error', text: CLEAR_REFUSALS.has(errorCode) ? errorText : `Analyse impossible : ${errorText}` })
      return
    }
    if (data?.message) {
      setAiNote({ type: 'info', text: data.message })
      return
    }
    sound.play(sound.ANALYSIS_SOUND)
    setEnterKey((k) => k + 1)
    // Sous 1280 px : les thèmes dès qu'ils sont prêts
    if (!window.matchMedia?.(SIDE_BY_SIDE).matches) chooseTab('themes')
  }

  function startCourse() {
    sound.unlock()
    localStorage.setItem(phaseKey, 'cours')
    setPhase('cours')
  }

  // QR du démarrage : il se ferme tout seul à la première question qui arrive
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
  function changeVolume(v, preview) {
    setVolume(v)
    sound.setVolume(v)
    if (preview) sound.play('👍')
  }
  function testSound() {
    sound.unlock()
    sound.play('test', { force: true })
  }
  const [ending, setEnding] = useState(false)
  // « Terminer » (barre de séance) : même choix que pour quitter (pause / terminer / rester)
  const [endAsk, setEndAsk] = useState(false)
  async function endSession() {
    setEnding(true)
    const problem = await onEndSession()
    setEnding(false)
    if (problem) {
      setActions({ open: false, sub: null, sub2: null })
      setNotice(problem)
    }
  }
  const [pausing, setPausing] = useState(false)
  async function pause(then) {
    setPausing(true)
    const problem = await onPause()
    setPausing(false)
    if (problem) return setNotice(problem)
    showUndo('Séance en pause, tout est enregistré.', null)
    if (then) navigate(then)
  }
  async function resume() {
    setPausing(true)
    const problem = await onResume()
    setPausing(false)
    if (problem) setNotice(problem)
  }

  // Fin automatique (migration-duree-seance.sql) : bandeau 10 min avant, prolongeable d'1 h
  // (pas en essai : l'essai a sa propre fin)
  const [extending, setExtending] = useState(false)
  const autoEnd = session.auto_end_at ? new Date(session.auto_end_at).getTime() : null
  const endingSoon = !room.is_trial && !!onExtend && autoEnd !== null && autoEnd - now <= END_WARNING_MS
  async function extend() {
    setExtending(true)
    const problem = await onExtend()
    setExtending(false)
    if (problem) setNotice(problem)
  }

  // Quitter la séance (retour, fil d'Ariane, logo) : en direct, on demande ; en pause, on part
  const requestLeave = (to) => {
    if (paused) navigate(to)
    else setLeaveTo(to)
  }

  // Sujet du jour (facultatif, 120 caractères au plus, vérifié par le serveur). Renvoie true si enregistré.
  async function saveSubject(draft) {
    const next = draft.replace(/\s+/g, ' ').trim() || null
    if (next === subject) return true
    const { data, error } = await supabase.rpc('set_session_subject', { p_session_id: session.id, p_subject: next })
    if (error) {
      setNotice(`Impossible de modifier le sujet du jour : ${error.message}`)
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

  function showUndo(text, run) {
    clearTimeout(undoTimer.current)
    setUndo({ text, run, stamp: Date.now() })
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS)
  }
  useEffect(() => () => clearTimeout(undoTimer.current), [])

  async function setAnswered(question, answered) {
    applyOverride(question.id, { answered_at: answered ? new Date().toISOString() : null })
    const { error } = await supabase.rpc('set_answered', { p_question_id: question.id, p_answered: answered })
    if (error) {
      dropOverride(question.id, 'answered_at')
      setNotice(`Impossible de marquer la question : ${error.message}`)
      return false
    }
    nudge?.('questions')
    reloadQuestions()
    return true
  }

  function toggleAnswered(question) {
    const answered = !question.answered_at
    showUndo(answered ? 'Question marquée « Répondue ».' : '« Répondue » retiré.', () => setAnswered(question, !answered))
    setAnswered(question, answered).then((ok) => { if (!ok) setUndo(null) })
  }

  async function setHidden(question, hidden) {
    applyOverride(question.id, { hidden_at: hidden ? new Date().toISOString() : null })
    const { error } = await supabase.rpc('set_hidden', { p_question_id: question.id, p_hidden: hidden })
    if (error) {
      dropOverride(question.id, 'hidden_at')
      setNotice(`Impossible de ${hidden ? 'masquer' : 'réafficher'} la question : ${error.message}`)
      return false
    }
    nudge?.('questions')
    reloadQuestions()
    return true
  }

  function hideQuestion(question) {
    // Le message « Annuler » s'affiche tout de suite ; il disparaît si le serveur refuse
    showUndo('Question masquée · à retrouver dans Actions de séance.', () => setHidden(question, false))
    setHidden(question, true).then((ok) => { if (!ok) setUndo(null) })
  }

  // ---------- Texte court à côté du bouton IA (jamais de fenêtre bloquante) ----------
  const lastAt = themes.reduce((max, t) => Math.max(max, new Date(t.created_at).getTime() || 0), 0)
  const lastMin = lastAt ? Math.max(0, Math.floor((now - lastAt) / 60000)) : null
  const left = remaining == null ? null
    : quota.status?.trial ? `${plural(remaining, 'analyse')} pendant l’essai`
    : `${plural(remaining, 'analyse')} restante${remaining > 1 ? 's' : ''} aujourd’hui`
  const aiText = analysing ? 'Analyse en cours…'
    : aiNote ? aiNote.text
    : quota.expired ? 'Essai terminé : enregistrez la salle avec Google pour continuer.'
    : noneLeft ? (quota.status?.trial ? 'Plus d’analyse pendant l’essai.' : 'Plus d’analyse aujourd’hui : le compteur repart demain.')
    : waitSeconds > 0 ? `Prochaine analyse dans ${waitSeconds} s`
    : tooFew ? `Il faut au moins ${minQuestions} questions.`
    : [lastMin !== null && (lastMin < 1 ? 'Dernière analyse à l’instant' : `Dernière analyse il y a ${lastMin} min`), left]
      .filter(Boolean).join(' · ')
  // Un seul bouton vert citron : « Analyser avec l'IA », sauf en pause (c'est « Reprendre »)
  const aiButton = (
    <button
      type="button"
      className={`btn pv-analyze${paused ? '' : ' primary'}`}
      onClick={analyse}
      disabled={aiDisabled}
      aria-busy={analysing}
      aria-describedby="pv-ai-text"
    >
      <span aria-hidden="true">✦</span> Analyser avec l’IA
    </button>
  )

  const visibleCount = questions.filter((q) => !offTopicIds?.has(q.id)).length
  const n = questions.length

  return (
    <ProfShell
      crumbs={[{ label: 'Mes salles', to: '/prof' }, { label: room.titre, to: profRoomPath(room.id) }, { label: 'Séance' }]}
      live={{ session }}
      onNavigate={requestLeave}
      trialExpired={quota.expired}
      page="session"
    >
      <main className={`pv-main pv-session${paused ? ' is-paused' : ''}`}>
        <div className="pv-session-head">
          <div className="pv-session-title">
            <BackButton onClick={() => requestLeave(profRoomPath(room.id))} label="Quitter la séance" />
            <div>
              <p className="eyebrow">
                {paused ? 'Séance en pause' : 'Cours en direct'}
                {!live && <span className="pv-conn"> · connexion…</span>}
              </p>
              <h1><bdi>{room.titre}</bdi> · Séance {number}</h1>
              <button
                type="button"
                className="pv-topic"
                onClick={() => setActions({ open: true, sub: 'topic', sub2: null })}
                title="Modifier le sujet du jour"
              >
                {subject ? <bdi>{subject}</bdi> : '+ Sujet du jour'}
              </button>
            </div>
          </div>
          <SessionActions
            state={actions}
            setState={setActions}
            reactionSettings={reactionSettings}
            onSaveReactions={onSaveReactions}
            onCustomizeReactions={() => setRxEditor(true)}
            onError={setNotice}
            soundOn={soundOn}
            volume={volume}
            onToggleSound={toggleSound}
            onVolume={changeVolume}
            onTestSound={testSound}
            subject={subject}
            onSaveSubject={saveSubject}
            hiddenQuestions={hiddenQuestions}
            moderated={moderated}
            onUnhide={(q) => setHidden(q, false)}
            paused={paused}
            onPause={() => pause(null)}
            onResume={resume}
          />
          <div className="pv-session-tools">
            <SessionBarButtons onEnd={() => { setActions({ open: false, sub: null, sub2: null }); setEndAsk(true) }} ending={ending} />
          </div>
        </div>

        {paused && (
          <div className="pv-paused" role="status">
            <p><b>Séance en pause.</b> Les étudiants voient « Séance en pause » : ni questions, ni signaux, ni réactions. Tout est enregistré.</p>
            <button type="button" className="btn primary" onClick={resume} disabled={pausing}>{pausing ? 'Reprise…' : 'Reprendre la séance'}</button>
          </div>
        )}
        {endingSoon && (
          <div className="pv-ending" role="status">
            <p>La séance se terminera à {new Date(autoEnd).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
            <button type="button" className="btn" onClick={extend} disabled={extending}>
              {extending ? 'Prolongation…' : 'Prolonger d’1 h'}
            </button>
          </div>
        )}
        {(questionsError || notice) && (
          <p className="pv-error pv-notice" role="alert">
            {notice ?? questionsError}
            {notice && <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">×</button>}
          </p>
        )}

        <div className="pv-live">
          <aside className="surface pv-gauge" aria-label="Compréhension">
            <p className="pv-panel-label">Compréhension</p>
            <LostRing lost={lost} total={connectedCount} />
            <div className="pv-qr-mini">
              <button type="button" className="pv-qr-preview" onClick={() => setQrOpen(true)} aria-label="Agrandir le QR code de la salle">
                <QRCodeSVG value={joinUrl} size={96} marginSize={1} bgColor="#ffffff" fgColor="#17251f" />
              </button>
              <div className="pv-qr-mini-info">
                <p className="eyebrow">Code étudiant</p>
                <strong>{room.code}</strong>
                <p className="pv-qr-note">Scannez ou entrez ce code.</p>
              </div>
            </div>
          </aside>

          <section className="surface pv-panel" aria-labelledby="pv-q-heading">
            <div className="pv-qhead">
              <h2 id="pv-q-heading">
                {n} question{n > 1 ? 's' : ''} reçue{n > 1 ? 's' : ''}
                {offQuestions.length > 0 && <span className="pv-q-off"> · {offQuestions.length} hors sujet</span>}
              </h2>
              <span className="pv-grow" />
              <span id="pv-ai-text" className={`pv-ai-text${aiNote?.type === 'error' ? ' is-error' : ''}`} role="status" aria-live="polite">
                {aiText}
              </span>
              {aiButton}
            </div>

            <div className="pv-tabs" role="tablist" aria-label="Vues">
              <button type="button" role="tab" id="pv-tab-q" aria-controls="pv-col-q" aria-selected={tab === 'questions'} onClick={() => chooseTab('questions')}>
                Questions · {visibleCount}
              </button>
              <button type="button" role="tab" id="pv-tab-t" aria-controls="pv-col-t" aria-selected={tab === 'themes'} onClick={() => chooseTab('themes')}>
                Thèmes · {rankedThemes.length}
              </button>
            </div>

            <div className={`pv-zone show-${tab}`}>
              <div className="pv-col pv-col-q" id="pv-col-q" role="tabpanel" aria-labelledby="pv-tab-q">
                <QuestionWall
                  questions={questions}
                  reactions={reactions}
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
                />
              </div>
              <div className="pv-col pv-col-t" id="pv-col-t" role="tabpanel" aria-labelledby="pv-tab-t">
                <h3 className="pv-col-title">Thèmes{rankedThemes.length > 0 && ` · ${rankedThemes.length}`}</h3>
                <SessionThemes
                  ranked={rankedThemes}
                  orgQuestions={orgQuestions}
                  offQuestions={offQuestions}
                  questionsById={questionsById}
                  onFilter={chooseFilter}
                  onRestore={restoreQuestion}
                  enterKey={enterKey}
                />
              </div>
              {analysing && (
                <div className="pv-ia-loader" role="status" aria-live="polite">
                  <div className="pv-ia-inner">
                    <ClarioLoader />
                    <b>Clario analyse les questions<span className="pv-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></b>
                    <small>Regroupement des thèmes et des points à reprendre</small>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      <FloatLayer items={floats} onDone={floatDone} />

      {undo && (
        <div key={undo.stamp} className="pv-toast" role="status">
          <span>{undo.text}</span>
          {undo.run && (
            <button type="button" onClick={() => { clearTimeout(undoTimer.current); setUndo(null); undo.run() }}>Annuler</button>
          )}
        </div>
      )}

      {rxEditor && (
        <Dialog open={rxEditor} onClose={() => setRxEditor(false)} title="Réactions" labelId="pv-rx-title">
          <ReactionEditor settings={reactionSettings} onSave={onSaveReactions} compact />
        </Dialog>
      )}

      <Dialog open={!!leaveTo} onClose={() => setLeaveTo(null)} title="Quitter la séance ?" labelId="pv-leave-title" className="pv-leave">
        <p className="pv-dlg-text">
          {plural(n, 'question')} · {connectedCount} étudiant{connectedCount > 1 ? 's' : ''} connecté{connectedCount > 1 ? 's' : ''}. Que voulez-vous faire de la séance ?
        </p>
        <div className="pv-leave-actions">
          <button type="button" className="btn primary" onClick={() => { const to = leaveTo; setLeaveTo(null); pause(to) }} disabled={pausing}>
            Mettre en pause<small>Tout est enregistré, vous reprenez quand vous voulez</small>
          </button>
          <button type="button" className="btn danger" onClick={() => { setLeaveTo(null); endSession() }} disabled={ending}>
            Terminer la séance<small>Elle est rangée dans l’historique de la salle</small>
          </button>
          <button type="button" className="btn flat" onClick={() => setLeaveTo(null)}>Rester dans la séance</button>
        </div>
      </Dialog>

      <Dialog open={endAsk} onClose={() => setEndAsk(false)} title="Terminer la séance ?" labelId="pv-end-title" className="pv-leave">
        <p className="pv-dlg-text">
          {plural(n, 'question')} · {connectedCount} étudiant{connectedCount > 1 ? 's' : ''} connecté{connectedCount > 1 ? 's' : ''}. Les étudiants ne pourront plus envoyer de questions ni réagir.
        </p>
        <div className="pv-leave-actions">
          {!paused && (
            <button type="button" className="btn primary" onClick={() => { setEndAsk(false); pause(null) }} disabled={pausing}>
              Mettre en pause plutôt<small>Tout est enregistré, vous reprenez quand vous voulez</small>
            </button>
          )}
          <button type="button" className="btn danger" onClick={() => { setEndAsk(false); endSession() }} disabled={ending}>
            Terminer la séance<small>Elle est rangée dans l’historique de la salle</small>
          </button>
          <button type="button" className="btn flat" onClick={() => setEndAsk(false)}>Annuler</button>
        </div>
      </Dialog>

      {phase === 'accueil' && (
        <QrFull code={room.code} count={connectedCount} fresh onStart={startCourse} />
      )}
      {phase !== 'accueil' && qrOpen && (
        <QrFull code={room.code} count={connectedCount} onClose={() => setQrOpen(false)} />
      )}
    </ProfShell>
  )
}

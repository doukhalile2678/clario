// Faux Supabase pour les tests dans Chrome : données inventées, aucune requête vers le vrai serveur.
//   - fakeSupabase(state).onRequest : réponses REST, RPC et auth (à donner à page({ onRequest }))
//   - REALTIME_STUB : script à injecter (page.addInitScript) qui remplace le WebSocket de Realtime
//   - sessionFor(user) : session à mettre dans localStorage (clé AUTH_KEY)
// Personnes et adresses inventées : jamais de vraies données.

export const PROJECT = 'ijkkfhhwvceojdwfalit'
export const AUTH_KEY = `sb-${PROJECT}-auth-token`

const min = (n) => new Date(Date.now() - n * 60000).toISOString()
const day = (n, h = 10) => { const d = new Date(Date.now() - n * 86400000); d.setHours(h, 0, 0, 0); return d.toISOString() }

export const PROF = {
  id: 'aaaaaaaa-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated',
  email: 'prof.test@clario.invalid', is_anonymous: false,
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: { full_name: 'Prof. Test', email: 'prof.test@clario.invalid' },
  identities: [], created_at: day(40),
}
export const STUDENT = {
  id: 'bbbbbbbb-0000-4000-8000-000000000002', aud: 'authenticated', role: 'authenticated',
  is_anonymous: true, app_metadata: { provider: 'anonymous', providers: ['anonymous'] }, user_metadata: {},
  identities: [], created_at: day(3),
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
export function sessionFor(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24
  const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp, is_anonymous: user.is_anonymous })}.fake`
  return { access_token, refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }
}

export const R1 = 'cccccccc-0000-4000-8000-000000000001'
const R2 = 'cccccccc-0000-4000-8000-000000000002'
const R3 = 'cccccccc-0000-4000-8000-000000000003'
export const S1 = 'dddddddd-0000-4000-8000-000000000001'
export { R2, R3 }

const QUESTIONS = [
  'Pourquoi une matrice symétrique est-elle toujours diagonalisable ?',
  'Est-ce que les valeurs propres peuvent être complexes ici ?',
  'Je n’ai pas compris le passage du polynôme caractéristique aux vecteurs propres.',
  'Comment savoir si deux matrices sont semblables ?',
  'La multiplicité géométrique, c’est la dimension de quoi exactement ?',
  'Est-ce que l’examen portera sur la réduction de Jordan ?',
  'Pouvez-vous refaire l’exemple 3 plus lentement ?',
  'Le TD de jeudi est-il maintenu ?',
]

/** État de départ : 3 salles, une séance en cours avec questions et analyse. */
export function defaultState() {
  const rooms = [
    { id: R1, code: 'ALG7Q2', titre: 'Algèbre linéaire — L1', created_at: day(30), is_trial: false, trial_expires_at: null, prof_id: PROF.id, reaction_choices: null, reaction_labels: null, reaction_screen: null },
    { id: R2, code: 'THERM4', titre: 'Thermodynamique', created_at: day(20), is_trial: false, trial_expires_at: null, prof_id: PROF.id, reaction_choices: null, reaction_labels: null, reaction_screen: null },
    { id: R3, code: 'HIST9K', titre: 'Histoire moderne, TD 2', created_at: day(5), is_trial: false, trial_expires_at: null, prof_id: PROF.id, reaction_choices: null, reaction_labels: null, reaction_screen: null },
  ]
  const sessions = [
    { id: S1, room_id: R1, started_at: min(25), ended_at: null, peak_lost_pct: 18, subject: 'Diagonalisation', paused_at: null, resumed_at: null },
    // Séance terminée sans aucune question : cachée de l'historique et des chiffres
    { id: 'dddddddd-0000-4000-8000-000000000009', room_id: R1, started_at: day(10), ended_at: day(10, 11), peak_lost_pct: 0, subject: null },
    { id: 'dddddddd-0000-4000-8000-000000000002', room_id: R1, started_at: day(7), ended_at: day(7, 12), peak_lost_pct: 32, subject: 'Valeurs propres' },
    { id: 'dddddddd-0000-4000-8000-000000000003', room_id: R1, started_at: day(14), ended_at: day(14, 12), peak_lost_pct: 9, subject: null },
    { id: 'dddddddd-0000-4000-8000-000000000004', room_id: R2, started_at: day(2), ended_at: day(2, 12), peak_lost_pct: 21, subject: 'Premier principe' },
  ]
  const questions = QUESTIONS.map((texte, i) => ({
    id: `eeeeeeee-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, room_id: R1, session_id: S1, texte,
    created_at: min(22 - i * 2), answered_at: i === 1 ? min(5) : null, hidden_at: null,
  }))
  // Questions des séances passées (historique, chiffres des cartes)
  const PAST = [
    ['dddddddd-0000-4000-8000-000000000002', R1, 'Une valeur propre peut-elle être nulle ?', true],
    ['dddddddd-0000-4000-8000-000000000002', R1, 'Pourquoi le déterminant de A − λI ?', false],
    ['dddddddd-0000-4000-8000-000000000003', R1, 'Rappel sur le rang d’une matrice ?', true],
    ['dddddddd-0000-4000-8000-000000000004', R2, 'Différence entre chaleur et travail ?', true],
    ['dddddddd-0000-4000-8000-000000000004', R2, 'Le premier principe vaut-il pour un système ouvert ?', false],
  ]
  PAST.forEach(([sid, rid, texte, done], i) => questions.push({
    id: `eeeeeeee-0000-4000-8000-1000000000${String(i).padStart(2, '0')}`, room_id: rid, session_id: sid, texte,
    created_at: day(7 + i), answered_at: done ? day(7 + i, 11) : null, hidden_at: null,
  }))
  const q = (i) => questions[i].id
  const themes = [
    { id: 'ffffffff-0000-4000-8000-000000000001', room_id: R1, session_id: S1, titre: 'Diagonalisation des matrices symétriques', resume: 'Les étudiants ne voient pas pourquoi la symétrie garantit une base de vecteurs propres.', question_ids: [q(0), q(3), q(4)], kind: 'sujet', created_at: min(6) },
    { id: 'ffffffff-0000-4000-8000-000000000002', room_id: R1, session_id: S1, titre: 'Du polynôme caractéristique aux vecteurs propres', resume: 'Le passage entre les deux étapes reste flou ; un exemple refait lentement est demandé.', question_ids: [q(1), q(2), q(6)], kind: 'sujet', created_at: min(6) },
    { id: 'ffffffff-0000-4000-8000-000000000003', room_id: R1, session_id: S1, titre: 'Organisation', resume: 'Examen et TD.', question_ids: [q(5), q(7)], kind: 'organisation', created_at: min(6) },
  ]
  const reactions = [
    { question_id: q(0), emoji: '🤯', total: 7, is_mine: false },
    { question_id: q(2), emoji: '👍', total: 4, is_mine: true },
    { question_id: q(3), emoji: '🔥', total: 2, is_mine: false },
  ]
  return { rooms, sessions, questions, themes, reactions, members: 34, signals: 3, analyses: 1, used: 3, analyzeDelay: 0, deleteDeployed: false }
}

/** Variantes de l'état : séance en pause, aucune analyse encore, beaucoup de salles. */
export function pausedState() {
  const st = defaultState()
  st.sessions[0].paused_at = min(21)
  st.signals = 0
  return st
}
export function freshState() {
  const st = defaultState()
  st.themes = []
  return st
}
/** Séance du jour terminée (questions gardées) : l'étudiant voit « Séance terminée ». */
export function endedState() {
  const st = defaultState()
  st.sessions[0].ended_at = min(2)
  st.signals = 0
  return st
}
export function manyRoomsState() {
  const st = defaultState()
  const names = ['Analyse numérique', 'Probabilités L2', 'Mécanique du point', 'Chimie organique', 'Programmation C', 'Anglais scientifique']
  names.forEach((titre, i) => st.rooms.push({
    id: `cccccccc-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`, code: ['ANUM5X', 'PROB2L', 'MECA7P', 'CHIM3O', 'PRGC8Z', 'ANGL4S'][i],
    titre, created_at: day(40 + i * 3), is_trial: false, trial_expires_at: null, prof_id: PROF.id,
    reaction_choices: null, reaction_labels: null, reaction_screen: null,
  }))
  st.sessions.push({ id: 'dddddddd-0000-4000-8000-000000000020', room_id: st.rooms[4].id, started_at: min(48), ended_at: null, paused_at: min(9), peak_lost_pct: 0, subject: null })
  return st
}

// --- PostgREST minimal : filtres eq / in / is, tri, objet seul, comptage -------------------------
function filterRows(rows, params) {
  let out = rows
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue
    const [op, ...rest] = v.split('.')
    const val = rest.join('.')
    if (op === 'eq') out = out.filter((r) => String(r[k]) === val)
    else if (op === 'neq') out = out.filter((r) => String(r[k]) !== val)
    else if (op === 'is') out = out.filter((r) => (val === 'null' ? r[k] == null : String(r[k]) === val))
    else if (op === 'not' && rest[0] === 'is') out = out.filter((r) => r[k] != null)
    else if (op === 'in') { const set = new Set(val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/"/g, ''))); out = out.filter((r) => set.has(String(r[k]))) }
  }
  const order = params.get('order')
  if (order) {
    const [col, dir] = order.split('.')
    out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (dir === 'desc' ? -1 : 1))
  }
  return out
}

const TABLES = { rooms: 'rooms', sessions: 'sessions', questions: 'questions', themes: 'themes' }

export function fakeSupabase(state = defaultState(), { user = PROF, log } = {}) {
  const unknown = new Set()
  async function onRequest(req) {
    const url = new URL(req.url)
    const path = url.pathname
    const method = req.method
    const headers = Object.fromEntries(Object.entries(req.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range, content-profile' }
    if (method === 'OPTIONS') return { status: 204, body: '', headers: cors }
    const body = req.postData ? JSON.parse(req.postData) : null
    log?.(`${method} ${path}${url.search}`)

    if (path.startsWith('/auth/v1/')) {
      if (path.endsWith('/user')) {
        if (method === 'PUT' && body?.data) user.user_metadata = { ...user.user_metadata, ...body.data }
        return { body: user, headers: cors }
      }
      if (path.endsWith('/token') || path.endsWith('/signup')) return { body: sessionFor(user), headers: cors }
      return { body: {}, headers: cors }
    }
    if (path === '/functions/v1/analyze-questions') {
      if (state.analyzeDelay) await new Promise((r) => setTimeout(r, state.analyzeDelay))
      if (state.analyzeFail) return { status: 503, body: { error: 'Le service d’analyse est momentanément indisponible. Réessayez plus tard.' }, headers: cors }
      state.analyses += 1
      return { body: { themes: state.themes.length }, headers: cors }
    }
    if (path === '/functions/v1/delete-account') {
      if (!state.deleteDeployed) return { status: 404, body: { code: 'NOT_FOUND', message: 'Requested function was not found' }, headers: cors }
      state.rooms = state.rooms.filter((r) => r.prof_id !== user.id)
      return { body: { ok: true }, headers: cors }
    }
    if (path.startsWith('/functions/v1/')) return { body: { error: 'non simulé' }, status: 500, headers: cors }

    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.slice('/rest/v1/rpc/'.length)
      const out = rpc(fn, body ?? {})
      if (out === undefined) { unknown.add(`rpc ${fn}`); return { body: null, headers: cors } }
      return { body: out, headers: cors }
    }

    const table = path.slice('/rest/v1/'.length)
    const single = (headers.accept ?? '').includes('vnd.pgrst.object')
    const prefer = headers.prefer ?? ''
    const counts = { room_members: state.members, active_signals: state.signals }
    if (table === 'signals' && method === 'POST') { state.signals += 1; return { status: 201, body: '', headers: cors } }
    if (table in counts) return { body: method === 'HEAD' ? '' : [], headers: { ...cors, 'content-range': `*/${counts[table]}` } }
    if (!TABLES[table]) { unknown.add(`table ${table}`); return { body: [], headers: cors } }
    const rows = state[table]
    if (method === 'GET' || method === 'HEAD') {
      const found = filterRows(rows, url.searchParams)
      const extra = prefer.includes('count=') ? { 'content-range': `0-${Math.max(0, found.length - 1)}/${found.length}` } : {}
      if (single) return found[0] ? { body: found[0], headers: { ...cors, ...extra } } : { status: 406, body: { code: 'PGRST116', message: 'aucune ligne' }, headers: cors }
      return { body: method === 'HEAD' ? '' : found, headers: { ...cors, ...extra } }
    }
    if (method === 'POST') {
      const added = (Array.isArray(body) ? body : [body]).map((r, i) => ({ id: `99999999-0000-4000-8000-${String(Date.now() + i).slice(-12)}`, created_at: new Date().toISOString(),
        ...(table === 'rooms' ? { code: 'NOUV3A', prof_id: user.id, is_trial: false, trial_expires_at: null } : {}), ...r }))
      rows.unshift(...added)
      return { status: 201, body: single ? added[0] : added, headers: cors }
    }
    if (method === 'PATCH') {
      const hit = filterRows(rows, url.searchParams)
      hit.forEach((r) => Object.assign(r, body))
      return { body: single ? hit[0] : hit, headers: cors }
    }
    if (method === 'DELETE') {
      const hit = new Set(filterRows(rows, url.searchParams))
      state[table] = rows.filter((r) => !hit.has(r))
      return { status: 204, body: '', headers: cors }
    }
    return { body: [], headers: cors }
  }

  function rpc(fn, a) {
    const room = (id) => state.rooms.find((r) => r.id === id)
    switch (fn) {
      case 'get_analysis_status': return { now: new Date().toISOString(), next_at: null, trial: false, trial_expires_at: null, trial_expired: false, remaining: 20 - state.used, limit: 20, min_questions: 3 }
      case 'get_my_usage': return { used: state.used, limit: 20, now: new Date().toISOString() }
      case 'pause_session': case 'resume_session': {
        const se = state.sessions.find((x) => x.room_id === a.p_room_id && !x.ended_at)
        if (!se) return null
        if (fn === 'pause_session' && !se.paused_at) se.paused_at = new Date().toISOString()
        if (fn === 'resume_session' && se.paused_at) { se.paused_at = null; se.resumed_at = new Date().toISOString() }
        return se
      }
      case 'get_moderation_count': return 0
      case 'get_room_reactions': return state.reactions
      case 'record_peak_lost': return null
      case 'join_room': { const r = state.rooms.find((x) => x.code === String(a.p_code).toUpperCase()); return r ? [{ id: r.id, titre: r.titre }] : [] }
      case 'get_my_questions': return state.questions.slice(0, 2).map((q) => ({ id: q.id, texte: q.texte, created_at: q.created_at, answered_at: q.answered_at, session_started_at: state.sessions[0].started_at, reactions: 3 }))
      case 'start_session': {
        const open = state.sessions.find((x) => x.room_id === a.p_room_id && !x.ended_at)
        if (open) { open.paused_at = null; return open }
        const se = { id: `dddddddd-0000-4000-8000-${String(Date.now()).slice(-12)}`, room_id: a.p_room_id, started_at: new Date().toISOString(), ended_at: null, paused_at: null, resumed_at: null, peak_lost_pct: 0, subject: a.p_subject ?? null }
        state.sessions.unshift(se)
        return se
      }
      case 'extend_session': {
        const se = state.sessions.find((x) => x.room_id === a.p_room_id && !x.ended_at)
        if (!se) return null
        state.extended = (state.extended ?? 0) + 1
        se.auto_end_at = new Date(Math.max(new Date(se.auto_end_at ?? Date.now()).getTime(), Date.now()) + 3600e3).toISOString()
        return se
      }
      case 'end_session': {
        const se = state.sessions.find((x) => x.room_id === a.p_room_id && !x.ended_at)
        if (se) { se.ended_at = new Date().toISOString(); se.paused_at = null }
        return null
      }
      case 'set_reaction': {
        // Une réaction par question et par appareil : la mienne change, ou disparaît si c'est la même
        const q = a.p_question_id
        const mine = state.reactions.find((r) => r.question_id === q && r.is_mine)
        if (mine) { mine.total -= 1; mine.is_mine = false }
        if (mine?.emoji !== a.p_emoji) {
          const row = state.reactions.find((r) => r.question_id === q && r.emoji === a.p_emoji)
          if (row) { row.total += 1; row.is_mine = true } else state.reactions.push({ question_id: q, emoji: a.p_emoji, total: 1, is_mine: true })
        }
        state.reactions = state.reactions.filter((r) => r.total > 0)
        return null
      }
      case 'set_answered': case 'set_hidden': case 'unmark_off_topic': case 'set_room_reactions': case 'set_session_subject': return null
      case 'post_question': {
        // Comme la base : un texte refusé n'est jamais enregistré ni visible ; sinon la question s'ajoute en tête
        const texte = String(a.p_texte ?? '').trim()
        if ((state.rejectWords ?? []).some((w) => texte.toLowerCase().includes(w))) { state.rejected = (state.rejected ?? 0) + 1; return JSON.stringify('rejected') }
        const live = state.sessions.find((x) => x.room_id === a.p_room_id && !x.ended_at)
        state.questions.unshift({ id: state.nextQuestionId ?? `eeeeeeee-0000-4000-8000-9${String(Date.now()).slice(-11)}`, room_id: a.p_room_id, session_id: live?.id ?? null, texte, created_at: new Date().toISOString(), answered_at: null, hidden_at: null })
        delete state.nextQuestionId
        return JSON.stringify('sent')
      }
      default: return room(a.p_room_id) ? null : undefined
    }
  }

  return { onRequest, unknown, state }
}

/** Remplace le WebSocket de Realtime : rejoindre un canal réussit, aucun événement n'arrive. */
export const REALTIME_STUB = `(() => {
  const Real = window.WebSocket
  class FakeSocket extends EventTarget {
    constructor(url) {
      super(); this.url = url; this.readyState = 0; this.binaryType = 'blob'; this.protocol = ''; this.bufferedAmount = 0
      setTimeout(() => { this.readyState = 1; this._fire('open', new Event('open')) }, 10)
    }
    _fire(type, ev) { this['on' + type]?.(ev); this.dispatchEvent(ev) }
    _reply(arr, msg, payload) {
      const out = arr ? [msg[0], msg[1], msg[2], 'phx_reply', payload] : { topic: msg.topic, event: 'phx_reply', payload, ref: msg.ref, join_ref: msg.join_ref }
      setTimeout(() => { if (this.readyState === 1) this._fire('message', new MessageEvent('message', { data: JSON.stringify(out) })) }, 5)
    }
    send(data) {
      if (typeof data !== 'string') return
      let m; try { m = JSON.parse(data) } catch { return }
      const arr = Array.isArray(m)
      const event = arr ? m[3] : m.event, payload = arr ? m[4] : m.payload
      if (event === 'phx_join') {
        const pc = (payload?.config?.postgres_changes ?? []).map((b, i) => ({ ...b, id: i + 1 }))
        this._reply(arr, m, { status: 'ok', response: { postgres_changes: pc } })
      } else this._reply(arr, m, { status: 'ok', response: {} })
    }
    close(code = 1000, reason = '') {
      if (this.readyState === 3) return
      this.readyState = 3
      this._fire('close', new CloseEvent('close', { code, reason, wasClean: true }))
    }
  }
  function Socket(url, protocols) { return String(url).includes('supabase.co') ? new FakeSocket(url) : new Real(url, protocols) }
  Object.assign(Socket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 })
  Object.assign(FakeSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 })
  Socket.prototype = Real.prototype
  window.WebSocket = Socket
})()`

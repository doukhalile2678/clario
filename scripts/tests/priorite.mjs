// « Priorité » et mise en avant de la 1re question : seulement pour une question dans le sujet
// (ou pas encore analysée). Organisation et Hors sujet ne sont jamais mises en avant.
//   node scripts/tests/priorite.mjs --unit                  (règle seule, sans navigateur)
//   npm.cmd run dev, puis : node scripts/tests/priorite.mjs [http://localhost:5173]
// Supabase est simulé : aucune requête réelle.
import assert from 'node:assert/strict'
import { canLead, leadIdOf, KIND_OFF, KIND_ORG, KIND_SUBJECT } from '../../src/themeUtils.js'

let failed = 0
const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${text}`) }

// ---------- 1. La règle (fonction pure) ----------
const q = (id, answered = false) => ({ id, answered_at: answered ? '2026-12-20T10:00:00Z' : null })
const tags = { org: { kind: KIND_ORG }, off: { kind: KIND_OFF }, suj: { kind: KIND_SUBJECT } }
const unit = [
  ['Organisation en tête : la priorité va à la 1re question dans le sujet', () => assert.equal(leadIdOf([q('org'), q('suj')], tags), 'suj')],
  ['Hors sujet en tête : jamais mise en avant', () => assert.equal(leadIdOf([q('off'), q('org'), q('suj')], tags), 'suj')],
  ['Pas encore analysée : peut être mise en avant', () => assert.equal(leadIdOf([q('org'), q('new'), q('suj')], tags), 'new')],
  ['Aucune analyse : la 1re non répondue', () => assert.equal(leadIdOf([q('a', true), q('b')], undefined), 'b')],
  ['Répondue : jamais mise en avant', () => assert.equal(canLead(q('suj', true), tags), false)],
  ['Seulement Organisation / Hors sujet : personne', () => assert.equal(leadIdOf([q('org'), q('off')], tags), null)],
]
for (const [name, fn] of unit) {
  try { fn(); check(true, name) } catch (e) { check(false, `${name} : ${e.message.split('\n')[0]}`) }
}

// ---------- 2. Dans le mur du prof (navigateur, faux Supabase) ----------
if (!process.argv.includes('--unit')) {
  const { createAudit } = await import('./audit.mjs')
  const { PROF, R1, S1, defaultState, freshState } = await import('./fake-supabase.mjs')
  const a = await createAudit({ out: 'docs/audit-ux/v3/priorite' })
  const SEANCE = `/prof/salles/${R1}/seance`
  const errors = []
  const storage = { 'clario-theme-prof': 'light', [`clario_phase_${S1}`]: 'cours' }
  // La question d'organisation « examen » (q5) a le plus de réactions : elle passe en tête du mur
  const boost = (st) => { st.reactions.push({ question_id: st.questions[5].id, emoji: '👍', total: 20, is_mine: false }); return st }
  const wall = async (p) => {
    for (let t = 0; t < 60000 && !(await p.eval(`document.querySelectorAll('.wall-item').length >= 5`)); t += 300) await new Promise((r) => setTimeout(r, 300))
    await p.settle()
    return readWall(p)
  }
  const readWall = (p) => p.eval(`[...document.querySelectorAll('.wall-item')].map((e) => ({
    text: e.querySelector('.wall-text')?.textContent ?? '', first: e.classList.contains('first'),
    prio: !!e.querySelector('.badge.prio'), crown: !!e.querySelector('.crown') }))`)
  const ORG_Q = 'Est-ce que l’examen portera sur la réduction de Jordan ?'
  const SUBJ_Q = 'Pourquoi une matrice symétrique est-elle toujours diagonalisable ?'

  for (const [screen, label] of [[null, 'animées'], ['discretes', 'discrètes']]) {
    const st = boost(defaultState())
    st.rooms[0].reaction_screen = screen
    const p = await a.open(SEANCE, { width: 1280, user: PROF, storage, state: st })
    const w = await wall(p)
    const marked = w.filter((c) => c.first || c.prio || c.crown)
    check(w[0]?.text === ORG_Q, `[${label}] la question Organisation garde sa place (1re du mur) : « ${w[0]?.text} »`)
    check(!w[0]?.first && !w[0]?.prio && !w[0]?.crown, `[${label}] elle n'a ni « Priorité », ni mise en avant, ni couronne`)
    check(marked.length === 1 && marked[0].text === SUBJ_Q, `[${label}] la mise en avant va à la 1re question dans le sujet : « ${marked.map((c) => c.text).join(' | ')} »`)
    await p.shot(`docs/audit-ux/v3/priorite/${label}.png`)
    errors.push(...p.errors)
    await p.close()
  }

  // Avant toute analyse : la question la plus réactée est mise en avant, quelle qu'elle soit
  const p = await a.open(SEANCE, { width: 1280, user: PROF, storage, state: boost(freshState()) })
  const w = await wall(p)
  check(w[0]?.text === ORG_Q && w[0].prio && w[0].first, `[sans analyse] la 1re question reste mise en avant (« ${w[0]?.text} »)`)
  const errs = [...new Set([...errors, ...p.errors])]
  check(errs.length === 0, `Erreurs console : ${errs.length ? errs.join(' | ') : 'aucune'}`)
  await a.close()
}

console.log(failed ? `\n${failed} échec(s)` : '\nTout est réussi')
process.exit(failed ? 1 : 0)

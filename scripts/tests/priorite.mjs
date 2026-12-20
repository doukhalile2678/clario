// Classement du mur et mise en avant de la 1re question.
// Ordre : dans le sujet (ou pas encore analysées), puis Organisation, puis Hors sujet, puis répondues ;
// dans chaque groupe : réactions, puis ancienneté. « Priorité » ne va qu'à une question dans le sujet
// (ou pas encore analysée), qui est donc toujours la n° 1.
//   node scripts/tests/priorite.mjs --unit                  (règles seules, sans navigateur)
//   npm.cmd run dev, puis : node scripts/tests/priorite.mjs [http://localhost:5173]
// Supabase est simulé : aucune requête réelle.
import assert from 'node:assert/strict'
import { canLead, leadIdOf, wallGroupOf, KIND_OFF, KIND_ORG, KIND_SUBJECT } from '../../src/themeUtils.js'

let failed = 0
const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${text}`) }

// ---------- 1. Les règles (fonctions pures) ----------
const q = (id, { answered = false, score = 0, at = 0 } = {}) => ({ id, score, created_at: new Date(Date.UTC(2026, 11, 20, 10, at)).toISOString(), answered_at: answered ? '2026-12-20T11:00:00Z' : null })
const tags = { org: { kind: KIND_ORG }, org2: { kind: KIND_ORG }, off: { kind: KIND_OFF }, suj: { kind: KIND_SUBJECT }, suj2: { kind: KIND_SUBJECT }, rep: { kind: KIND_SUBJECT } }
// Même tri que QuestionWall.jsx
const sortWall = (list, t) => [...list].sort((a, b) => wallGroupOf(a, t) - wallGroupOf(b, t)
  || b.score - a.score || new Date(a.created_at) - new Date(b.created_at))
const ids = (list) => list.map((x) => x.id).join(' ')
const unit = [
  ['Groupes : sujet / pas analysée, Organisation, Hors sujet, répondues', () => assert.equal(
    ids(sortWall([q('rep', { answered: true, score: 50 }), q('off', { score: 40 }), q('org', { score: 30 }), q('suj', { score: 1 }), q('new', { score: 0 })], tags)),
    'suj new org off rep')],
  ['Dans un groupe : réactions puis ancienneté', () => assert.equal(
    ids(sortWall([q('suj2', { score: 2, at: 5 }), q('new', { score: 2, at: 1 }), q('suj', { score: 9, at: 9 }), q('org2', { score: 0, at: 1 }), q('org', { score: 3, at: 8 })], tags)),
    'suj new suj2 org org2')],
  ['Organisation répondue : avec les répondues', () => assert.equal(wallGroupOf(q('org', { answered: true }), tags), 3)],
  ['La mise en avant est la n° 1 après le tri', () => {
    const sorted = sortWall([q('org', { score: 30 }), q('suj', { score: 1 })], tags)
    assert.equal(leadIdOf(sorted, tags), sorted[0].id)
  }],
  ['Aucune analyse : la 1re non répondue', () => assert.equal(leadIdOf(sortWall([q('a', { answered: true, score: 9 }), q('b')], undefined), undefined), 'b')],
  ['Répondue : jamais mise en avant', () => assert.equal(canLead(q('suj', { answered: true }), tags), false)],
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
  // La question d'organisation « examen » (q5) a le plus de réactions (20 points, contre 14 pour q0)
  const boost = (st) => { st.reactions.push({ question_id: st.questions[5].id, emoji: '👍', total: 20, is_mine: false }); return st }
  const wall = async (p) => {
    for (let t = 0; t < 60000 && !(await p.eval(`document.querySelectorAll('.wall-item').length >= 5`)); t += 300) await new Promise((r) => setTimeout(r, 300))
    await p.settle()
    return p.eval(`[...document.querySelectorAll('.wall-item')].map((e) => ({
      text: e.querySelector('.wall-text')?.textContent ?? '', first: e.classList.contains('first'),
      prio: !!e.querySelector('.badge.prio'), crown: !!e.querySelector('.crown') }))`)
  }
  const st0 = defaultState()
  const T = (i) => st0.questions[i].texte
  // Sujet : q0 (🤯 7 = 14), q2 (👍 4), q3 (🔥 2), q4 puis q6 (0, la plus ancienne devant) ;
  // Organisation : q5 (20), q7 (0) ; répondue : q1
  const EXPECTED = [0, 2, 3, 4, 6, 5, 7, 1].map(T)
  const short = (t) => t.slice(0, 28)

  for (const [screen, label] of [[null, 'animées'], ['discretes', 'discrètes']]) {
    const st = boost(defaultState())
    st.rooms[0].reaction_screen = screen
    const p = await a.open(SEANCE, { width: 1280, user: PROF, storage, state: st })
    const w = await wall(p)
    const marked = w.filter((c) => c.first || c.prio || c.crown)
    const got = w.map((c) => c.text)
    check(got.join('|') === EXPECTED.join('|'), `[${label}] ordre : sujet, puis Organisation, puis répondues (${got.map(short).join(' / ')})`)
    check(marked.length === 1 && marked[0].text === got[0] && got[0] === T(0), `[${label}] la mise en avant est la n° 1, dans le sujet : « ${marked.map((c) => c.text).join(' | ')} »`)
    check(!w.find((c) => c.text === T(5))?.prio, `[${label}] la question Organisation la plus réactée n'a pas « Priorité »`)
    await p.shot(`docs/audit-ux/v3/priorite/${label}.png`)
    errors.push(...p.errors)
    await p.close()
  }

  // Avant toute analyse : un seul groupe, la plus réactée est n° 1 et mise en avant
  const p = await a.open(SEANCE, { width: 1280, user: PROF, storage, state: boost(freshState()) })
  const w = await wall(p)
  check(w[0]?.text === T(5) && w[0].prio && w[0].first, `[sans analyse] la plus réactée est n° 1 et mise en avant (« ${w[0]?.text} »)`)
  const errs = [...new Set([...errors, ...p.errors])]
  check(errs.length === 0, `Erreurs console : ${errs.length ? errs.join(' | ') : 'aucune'}`)
  await a.close()
}

console.log(failed ? `\n${failed} échec(s)` : '\nTout est réussi')
process.exit(failed ? 1 : 0)

// Réaction 💡 « Presque » retirée (migration-sans-presque.sql) : côté étudiant et prof, 1280 et 390 px.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/sans-presque.mjs [http://localhost:5173]
// Vérifie : 💡 n'est plus proposée (même dans une salle qui l'avait encore), Classique = 👍 🤯 🔥 🙋,
// le mode Personnalisé ne la liste plus ; les 💡 déjà envoyées restent affichées (« Presque » en Sobre)
// et comptées. Captures : docs/audit-ux/v3/sans-presque/
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, S1, STUDENT, defaultState } from './fake-supabase.mjs'

const OUT = 'docs/audit-ux/v3/sans-presque'
const a = await createAudit({ out: OUT })
const { check, tap } = a
const SEANCE = `/prof/salles/${R1}/seance`
const ROOMS = [{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]
const studentStorage = { 'clario-theme-etudiant': 'light', clario_student_rooms: JSON.stringify(ROOMS) }
const profStorage = { 'clario-theme-prof': 'light', [`clario_phase_${S1}`]: 'cours' }
const waitFor = async (p, expr, ms = 8000) => { for (let t = 0; t < ms && !(await p.eval(expr)); t += 200) await sleep(200) }

/** État : une 💡 déjà envoyée (avant la migration) sur la 2e question ; réglages de la salle au choix. */
function state(room = {}) {
  const st = defaultState()
  Object.assign(st.rooms.find((r) => r.id === R1), room)
  const q = st.questions.find((x) => x.session_id === S1 && !x.answered_at && !st.reactions.some((r) => r.question_id === x.id))
  st.reactions.push({ question_id: q.id, emoji: '💡', total: 3, is_mine: false })
  return { st }
}
const LIST = (sel, attr) => `[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => ${attr}).join(' ')`

for (const width of [1280, 390]) {
  // --- Étudiant : salle par défaut (Classique)
  {
    const { st } = state()
    const p = await a.open('/s/ALG7Q2', { width, user: STUDENT, state: st, storage: studentStorage })
    await waitFor(p, `!!document.querySelector('.q-item .react-btn')`)
    const chip = await p.eval(`document.querySelector('[data-chip="💡"]')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`)
    check(chip === '💡 3', `${width} étudiant : 💡 déjà envoyées toujours affichées (« ${chip} »)`)
    await tap(p, '.q-item .react-btn', 700)
    const offered = await p.eval(LIST('.react-opt', 'e.dataset.emoji'))
    check(offered === '👍 🤯 🔥 🙋', `${width} étudiant : réactions proposées ${offered}`)
    await a.audit(p, `etudiant-${width}`, width)
    await a.shoot(p, `etudiant-${width}`, { width, full: false })
    // Envoyer 🙋 : accepté, compteur affiché
    await tap(p, '.react-opt[data-emoji="🙋"]', 1200); await p.settle()
    check(await p.eval(`!!document.querySelector('[data-chip="🙋"]')`), `${width} étudiant : 🙋 envoyée et comptée`)
    await p.close()
  }
  // --- Étudiant : salle pas encore migrée (💡 encore dans sa liste) et en Sobre
  {
    const { st } = state({ reaction_choices: ['👍', '💡', '🔁'], reaction_labels: 'mot' })
    const p = await a.open('/s/ALG7Q2', { width, user: STUDENT, state: st, storage: studentStorage })
    await waitFor(p, `!!document.querySelector('.q-item .react-btn')`)
    const chip = await p.eval(`document.querySelector('[data-chip="💡"]')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`)
    check(chip === 'Presque 3', `${width} étudiant Sobre : ancienne 💡 affichée « ${chip} »`)
    await tap(p, '.q-item .react-btn', 700)
    const offered = await p.eval(LIST('.react-opt', 'e.dataset.emoji'))
    check(offered === '👍 🔁', `${width} étudiant, salle non migrée : 💡 n'est plus proposée (${offered})`)
    await a.audit(p, `etudiant-sobre-${width}`, width)
    await p.close()
  }
  // --- Prof : mur et menu « Réactions »
  {
    const { st } = state()
    const p = await a.open(SEANCE, { width, user: PROF, state: st, storage: profStorage })
    await waitFor(p, `!!document.querySelector('.pv-actions-btn')`)
    if (await p.eval(`!!document.querySelector('#pv-tab-q:not([aria-selected="true"])') && getComputedStyle(document.querySelector('.pv-tabs')).display !== 'none'`)) { await tap(p, '#pv-tab-q', 600); await p.settle() }
    await waitFor(p, `!!document.querySelector('.wall-text')`)
    const chip = await p.eval(`[...document.querySelectorAll('.chip')].some((c) => c.textContent.includes('💡'))`)
    check(chip, `${width} prof : 💡 déjà envoyées visibles sur le mur`)
    await p.click('.pv-actions-btn'); await sleep(300)
    await p.click('[aria-controls="pv-am-reactions"]'); await sleep(300)
    const styleOn = await p.eval(`[...document.querySelectorAll('#pv-am-reactions .pv-am-row.on')].map((e) => e.textContent.trim()).join(' | ')`)
    check(/^Classique/.test(styleOn), `${width} prof : style reconnu « ${styleOn.split(/[A-Z][a-z]+ /)[0] || styleOn} »`)
    await p.click('[aria-controls="pv-am-choices"]'); await sleep(400); await p.settle()
    const list = await p.eval(LIST('#pv-am-choices .pv-emoji', 'e.textContent'))
    const on = await p.eval(LIST('#pv-am-choices .pv-am-row.on .pv-emoji', 'e.textContent'))
    check(list === '👍 🤯 🔥 🙋 🔁', `${width} prof Personnalisé : liste ${list}`)
    check(on === '👍 🤯 🔥 🙋', `${width} prof : cochées ${on}`)
    await a.audit(p, `prof-${width}`, width)
    await a.shoot(p, `prof-${width}`, { width, full: false })
    await p.close()
  }
}

await a.close()
console.log(a.writeReport('Réaction 💡 « Presque » retirée'))

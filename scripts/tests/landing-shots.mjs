// Images de la landing, prises sur l'appli finie (jamais sur les maquettes) avec une salle de test
// inventée : « Introduction à l'algorithmique », Prof. Test, aucune vraie personne ni adresse.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/landing-shots.mjs [http://localhost:5173]
// Écrit public/landing/*.webp et réécrit src/landingShots.js (tailles, recadrages, points touchés).
import { mkdirSync, writeFileSync } from 'node:fs'
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, S1, STUDENT, defaultState } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const OUT = 'public/landing'
const TMP = process.env.TEMP ? `${process.env.TEMP}/clario-landing-shots` : 'docs/audit-ux/v3/lot5/tmp'
mkdirSync(OUT, { recursive: true })
mkdirSync(TMP, { recursive: true })
const a = await createAudit({ out: TMP, base: BASE })
const QUALITY = 82
const SEANCE = `/prof/salles/${R1}/seance`
const min = (n) => new Date(Date.now() - n * 60000).toISOString()
const qid = (i) => `eeeeeeee-0000-4000-8000-${String(900 + i).padStart(12, '0')}`
const MINE = 'eeeeeeee-0000-4000-8000-000000000999'
const MY_TEXT = 'Pourquoi la pile d’appels déborde avec une récursion infinie ?'

// Questions de la séance (inventées), de la plus ancienne à la plus récente
const QUESTIONS = [
  'C’est quoi exactement la pile d’appels ?',
  'Je ne comprends pas quand la fonction s’arrête de s’appeler.',
  'Pourquoi factorielle(0) renvoie 1 ?',
  'Le cas de base, il faut toujours le mettre en premier ?',
  'Est-ce que la récursion est plus lente qu’une boucle ?',
  'Peut-on refaire la trace de fibonacci(4) au tableau ?',
  'Le partiel portera-t-il sur la récursivité ?',
  'Les slides seront-ils sur Moodle ce soir ?',
]

/** Salle de test : 28 connectés, 12 perdus (43 %), questions inventées ; withThemes : analyse faite. */
function demoState({ withThemes = true, count = QUESTIONS.length, mine = null } = {}) {
  const st = defaultState()
  st.rooms[0] = { ...st.rooms[0], titre: 'Introduction à l’algorithmique', code: 'PRG4KX' }
  st.sessions[0] = { ...st.sessions[0], subject: 'Récursivité', started_at: min(32), peak_lost_pct: 43 }
  st.members = 28
  st.signals = 12
  const qs = QUESTIONS.slice(0, count).map((texte, i) => ({
    id: qid(i), room_id: R1, session_id: S1, texte, created_at: min(26 - i * 3), answered_at: null, hidden_at: null,
  }))
  if (mine) qs.push({ id: MINE, room_id: R1, session_id: S1, texte: MY_TEXT, created_at: min(1), answered_at: mine.answered ? min(0) : null, hidden_at: null })
  // Les questions d'autres séances restent (historique), celles de la séance en cours sont remplacées
  st.questions = [...qs, ...st.questions.filter((q) => q.session_id !== S1)]
  st.reactions = [
    { question_id: qid(0), emoji: '🤯', total: 9, is_mine: false },
    { question_id: qid(1), emoji: '👍', total: 6, is_mine: false },
    { question_id: qid(5), emoji: '👍', total: 4, is_mine: false },
    { question_id: qid(2), emoji: '💡', total: 2, is_mine: false },
    ...(mine?.reactions ? [{ question_id: MINE, emoji: '👍', total: 7, is_mine: false }] : []),
  ].filter((r) => qs.some((q) => q.id === r.question_id))
  st.themes = withThemes ? [
    { id: 'ffffffff-0000-4000-8000-000000000101', room_id: R1, session_id: S1, titre: 'La pile d’appels', resume: 'Comment les appels s’empilent puis se dépilent reste flou ; une trace pas à pas est demandée.', question_ids: [qid(0), qid(5)], kind: 'sujet', created_at: min(4) },
    { id: 'ffffffff-0000-4000-8000-000000000102', room_id: R1, session_id: S1, titre: 'Le cas de base', resume: 'Les étudiants ne voient pas quand la récursion s’arrête, ni pourquoi factorielle(0) vaut 1.', question_ids: [qid(1), qid(2), qid(3)], kind: 'sujet', created_at: min(4) },
    { id: 'ffffffff-0000-4000-8000-000000000103', room_id: R1, session_id: S1, titre: 'Récursion ou boucle', resume: 'Une question sur le coût de la récursion par rapport à une boucle.', question_ids: [qid(4)], kind: 'sujet', created_at: min(4) },
    { id: 'ffffffff-0000-4000-8000-000000000104', room_id: R1, session_id: S1, titre: 'Organisation', resume: 'Partiel et slides.', question_ids: [qid(6), qid(7)], kind: 'organisation', created_at: min(4) },
  ] : []
  return st
}

const profStorage = (phase = 'cours') => ({ 'clario-theme-prof': 'light', ...(phase ? { [`clario_phase_${S1}`]: phase } : {}) })
const studentStorage = { 'clario-theme-etudiant': 'light', clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Introduction à l’algorithmique', code: 'PRG4KX' }]) }
async function waitFor(p, sel) {
  for (let i = 0; i < 50 && !(await p.eval(`!!document.querySelector(${JSON.stringify(sel)})`)); i++) await sleep(200)
}
async function rect(p, sel) {
  return p.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height } })()`)
}
const webp = (p, name, opt = {}) => p.shot(`${OUT}/${name}.webp`, { format: 'webp', quality: QUALITY, ...opt })
const sizes = {}

// ---------- Écrans du prof (1440 × 900) ----------
async function prof(name, { state, phase = 'cours', act } = {}) {
  const p = await a.open(SEANCE, { width: 1440, height: 900, user: PROF, state, storage: profStorage(phase) })
  await waitFor(p, phase ? '.pv-gauge' : '.pv-actions-btn')
  await sleep(1500); await p.settle()
  if (act) await act(p)
  await webp(p, name)
  sizes[name] = [1440, 900]
  return p
}
let p = await prof('prof-analyse', { state: demoState() })
// Gros plans (densité 2) : la jauge et les thèmes
await p.close()
p = await a.open(SEANCE, { width: 1440, height: 900, scale: 2, user: PROF, state: demoState(), storage: profStorage() })
await waitFor(p, '.pv-gauge'); await sleep(1500); await p.settle()
for (const [name, sel] of [['zoom-jauge', '.pv-gauge'], ['zoom-themes', '.pv-col-t']]) {
  const r = await rect(p, sel)
  const clip = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.min(Math.round(r.height), 900 - Math.round(r.y)), scale: 1 }
  await webp(p, name, { clip })
  sizes[name] = [clip.width * 2, clip.height * 2]
}
await p.close()
p = await prof('prof-qr', { state: demoState(), phase: null }); await p.close()
p = await prof('prof-perdus', { state: demoState({ withThemes: false, count: 5 }) }); await p.close()
p = await prof('prof-ia', {
  state: Object.assign(demoState({ withThemes: false }), { analyzeDelay: 30000 }),
  act: async (q) => { await q.click('.pv-analyze', 1600); await q.settle() },
})
await p.close()
console.log('✓ écrans du prof')

// ---------- Téléphone de l'étudiant (390 × 844, densité 1,59 → 620 × 1342) ----------
const PHONE = { width: 390, height: 844, scale: 620 / 390, user: STUDENT, storage: studentStorage }
const taps = {}
const pct = (r) => [Math.round(((r.x + r.width / 2) / 390) * 1000) / 10, Math.round(((r.y + r.height / 2) / 844) * 1000) / 10]
async function phone(path, state) {
  const q = await a.open(path, { ...PHONE, state })
  await waitFor(q, '.st-top'); await sleep(1200); await q.settle()
  return q
}
// 1. La salle ; 2. « Je suis perdu » touché
p = await phone('/s/PRG4KX', demoState({ withThemes: false, count: 6 }))
await webp(p, 'etudiant-1')
taps['etudiant-2'] = pct(await rect(p, '.st-lost'))
await a.tap(p, '.st-lost', 900); await p.settle()
await webp(p, 'etudiant-2')
// 3. La question écrite ; 4. envoyée, elle apparaît dans la liste
await p.eval(`document.querySelector('.ask-form textarea').focus()`)
await p.send('Input.insertText', { text: MY_TEXT }); await sleep(1200); await p.settle()
await webp(p, 'etudiant-3')
taps['etudiant-4'] = pct(await rect(p, '.ask-form button'))
p.fake.state.nextQuestionId = MINE
await a.tap(p, '.ask-form button', 1200)
await p.eval('document.activeElement?.blur()'); await sleep(900)
await p.eval('scrollTo(0, 0)'); await sleep(400); await p.settle()
if (await p.eval(`!!document.querySelector('.st-toast')`)) throw new Error('message d’erreur visible sur etudiant-4')
await webp(p, 'etudiant-4')
await p.close()
// 5. Sept étudiants ont la même question
const withMine = (extra) => { const st = demoState({ withThemes: false, count: 6, mine: extra }); const m = st.questions.findIndex((q) => q.id === MINE); st.questions.unshift(...st.questions.splice(m, 1)); return st }
p = await phone('/s/PRG4KX', withMine({ reactions: true }))
await p.eval(`document.querySelector('.q-list')?.scrollIntoView({ block: 'center' })`); await sleep(500); await p.settle()
await webp(p, 'etudiant-5')
await p.close()
// 6. Le prof a répondu (message + « ✓ Répondue ») ; 7. Mes questions
p = await phone('/s/PRG4KX', withMine({ reactions: true }))
p.fake.state.questions.find((q) => q.id === MINE).answered_at = new Date().toISOString()
await p.send('Network.enable', {})
await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await sleep(400)
await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
await waitFor(p, '.st-answer-toast'); await sleep(600)
await p.eval(`document.querySelector('.q-list')?.scrollIntoView({ block: 'center' })`); await sleep(500)
await webp(p, 'etudiant-6')
await p.eval('scrollTo(0, 0)'); await sleep(300)
const tab = await p.eval(`(() => { const b = [...document.querySelectorAll('.st-tabs button')].find((x) => /Mes questions/.test(x.textContent)); const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height } })()`)
taps['etudiant-7'] = pct(tab)
await p.close()
p = await phone('/s/PRG4KX?onglet=mes-questions', withMine({ reactions: true, answered: true }))
await webp(p, 'etudiant-7')
await p.close()
console.log('✓ téléphone de l’étudiant')
await a.close()

// ---------- src/landingShots.js ----------
const q = (s) => `'${s.replace(/'/g, '’')}'`
const hero = [
  ['prof-analyse', '74%', 'Écran prof de Clario : 43 % de perdus et quatre thèmes regroupés par l’IA'],
  ['prof-qr', '50%', 'Écran prof de Clario : le QR code et le code de la salle'],
  ['prof-perdus', '0%', 'Écran prof de Clario : 12 étudiants sur 28 sont perdus, cinq questions reçues'],
  ['prof-ia', '78%', 'Écran prof de Clario : l’IA analyse les questions'],
]
const zooms = [
  ['zoom-jauge', 'Jauge de compréhension : 43 % de perdus, 12 étudiants sur 28'],
  ['zoom-themes', 'Thèmes regroupés par l’IA, du plus urgent au moins urgent'],
]
const phoneFrames = [
  ['etudiant-1', 'Écran étudiant de Clario avec le grand bouton Je suis perdu', 'L’écran d’un étudiant pendant le cours', 1900],
  ['etudiant-2', 'Le signal est envoyé, le prof est prévenu', 'Un appui : le prof est prévenu', 2600],
  ['etudiant-3', 'L’étudiant écrit sa question anonyme', 'Il écrit sa question, sans son nom', 1900],
  ['etudiant-4', 'Sa question apparaît dans la liste', 'Il écrit sa question, sans son nom', 1300],
  ['etudiant-5', 'Sept étudiants ont la même question', '7 étudiants avaient la même question', 2600],
  ['etudiant-6', 'Le prof a répondu à la question', 'Le prof y a répondu', 2600],
  ['etudiant-7', 'L’onglet Mes questions : question répondue', 'Il retrouve toutes ses questions', 3200],
]
const src = `// Images de la landing (public/landing/), prises sur l'appli finie avec une salle de test inventée.
// Fichier réécrit par scripts/tests/landing-shots.mjs (tailles, recadrages, points touchés) : ne pas modifier à la main.

export const HERO_FRAMES = [
${hero.map(([n, pos, alt]) => `  { src: '/landing/${n}.webp', width: ${sizes[n][0]}, height: ${sizes[n][1]}, pos: '${pos}', alt: ${q(alt)} },`).join('\n')}
]

export const ZOOMS = [
${zooms.map(([n, alt]) => `  { src: '/landing/${n}.webp', width: ${sizes[n][0]}, height: ${sizes[n][1]}, alt: ${q(alt)} },`).join('\n')}
]

// tap : point touché avant d'afficher l'image (en % de l'écran), caption : légende sous le téléphone
export const PHONE_FRAMES = [
${phoneFrames.map(([n, alt, caption, hold]) => `  { src: '/landing/${n}.webp', width: 620, height: 1342, alt: ${q(alt)}, caption: ${q(caption)},${taps[n] ? ` tap: [${taps[n].join(', ')}],` : ''} hold: ${hold} },`).join('\n')}
]
`
writeFileSync('src/landingShots.js', src)
console.log('✓ src/landingShots.js', sizes, taps)

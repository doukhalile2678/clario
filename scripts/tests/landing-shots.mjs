// Images de la landing, prises sur l'appli finie (jamais sur les maquettes) avec une salle de test
// inventée : « Introduction à l'algorithmique », Prof. Test, aucune vraie personne ni adresse.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/landing-shots.mjs [http://localhost:5173]
// Écrit public/landing/*.webp et réécrit src/landingShots.js (tailles, recadrages, points touchés).
import { mkdirSync, writeFileSync } from 'node:fs'
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, STUDENT } from './fake-supabase.mjs'
import { MINE, MY_TEXT, demoState, profStorage, studentStorage } from './landing-demo.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const OUT = 'public/landing'
const TMP = process.env.TEMP ? `${process.env.TEMP}/clario-landing-shots` : 'docs/audit-ux/v3/lot5/tmp'
mkdirSync(OUT, { recursive: true })
mkdirSync(TMP, { recursive: true })
const a = await createAudit({ out: TMP, base: BASE })
const QUALITY = 82
const SEANCE = `/prof/salles/${R1}/seance`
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

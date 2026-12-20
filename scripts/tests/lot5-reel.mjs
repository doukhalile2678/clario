// Lot 5 : les 10 tests de la consigne, en local (http://localhost:5173) avec la VRAIE base Supabase.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot5-reel.mjs [http://localhost:5173]
// Trois navigateurs séparés (un prof, deux étudiants). Crée UNE salle d'essai « Test Clario lot 5 »
// (supprimée automatiquement 7 jours après l'essai) et lance UNE analyse IA (sur les 3 de l'essai).
// Aucun nom ni e-mail : prof en essai (anonyme), étudiants anonymes, questions inventées.
// Tests 7 et 8 (Google) : impossibles sans votre connexion Google → notés « à faire avec vous ».
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
import { CONTRAST } from './audit.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const OUT = 'docs/audit-ux/v3/lot5/reel'
mkdirSync(OUT, { recursive: true })
const T0 = Date.now()
const now = () => `${Math.round((Date.now() - T0) / 1000)} s`
const results = {}
const note = (n, ok, text) => { (results[n] ??= []).push({ ok, text }); console.log(`${ok === true ? '✓' : ok === false ? '✗' : '•'} [${n}] ${text}`) }

const browsers = []
async function client(width, height, mobile) {
  const b = await launch()
  browsers.push(b)
  const p = await b.page({ width, height, mobile })
  await p.send('Network.enable', {})
  return p
}
const waitFor = async (p, expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 250) { try { if (await p.eval(expr)) return true } catch { /* page en cours de chargement */ } await sleep(250) }
  return false
}
const text = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)})?.innerText ?? ''`).catch(() => '')
/** Vrai clic au centre de l'élément renvoyé par l'expression. */
async function tapJs(p, js, wait = 400) {
  const r = await p.eval(`(() => { const e = ${js}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
  if (!r) throw new Error(`introuvable : ${js}`)
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 })
  await sleep(wait)
}
const tap = (p, sel, wait) => tapJs(p, `document.querySelector(${JSON.stringify(sel)})`, wait)
const byText = (sel, re) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${re}.test(x.textContent))`
async function typeIn(p, sel, value) {
  await p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.scrollIntoView({ block: 'center' }); i.focus() })()`)
  await p.send('Input.insertText', { text: value }); await sleep(500)
}
const offline = (p, off) => p.send('Network.emulateNetworkConditions', { offline: off, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
async function reload(p, ready) {
  await p.send('Page.reload', {}); await sleep(1500)
  return waitFor(p, ready, 20000)
}
async function finishAnimations(p) {
  await sleep(800)
  await p.eval(`document.getAnimations().forEach((a) => { if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish() } catch {} })`)
  await sleep(300)
}
/** Envoie une question depuis un téléphone ; renvoie le message affiché (refus, erreur) ou ''. */
async function ask(p, q) {
  await typeIn(p, '.ask-form textarea', q)
  await tap(p, '.ask-form button', 2500)
  return (await text(p, '.st-toast')).trim()
}
const lastPost = new Map()
async function askSpaced(p, who, q) {
  const wait = 16500 - (Date.now() - (lastPost.get(who) ?? 0))
  if (wait > 0) await sleep(wait) // la base refuse 2 questions du même appareil en moins de 15 s
  const msg = await ask(p, q)
  lastPost.set(who, Date.now())
  return msg
}

const COURSE = 'Test Clario lot 5'
const Q = {
  a1: 'Pourquoi la récursion a besoin d’un cas de base ?',
  b1: 'Est-ce que les diapos seront en ligne ce soir ?',
  a2: 'Comment on calcule la complexité d’une fonction récursive ?',
  b2: 'Quelqu’un a vu le match de foot hier soir ?',
  a3: 'Je ne comprends pas la différence entre récursion et itération.',
  insult: 'Le prof est un connard',
  b3: 'On peut refaire l’exemple de factorielle au tableau ?',
}

const prof = await client(1280, 900, false)
const A = await client(390, 844, true)
const B = await client(390, 844, true)
const PROF_READY = `!!document.querySelector('.pv-gauge') || !!document.querySelector('.pv-qr-full')`
const ST_READY = `!!document.querySelector('.st-top')`

try {
  // ---------- 1. Visiteur → Créer ma salle → QR → un étudiant avec le code, puis avec le lien du QR ----------
  await prof.goto(`${BASE}/`, 2500)
  await waitFor(prof, `!!document.getElementById('lp-matiere')`, 30000)
  await typeIn(prof, '#lp-matiere', COURSE)
  const t1 = Date.now()
  await tap(prof, '.lp-create button', 300)
  const qr = await waitFor(prof, `!!document.querySelector('.pv-qr-full')`, 30000)
  const code = (await text(prof, '.pv-qr-code')).replace(/\s/g, '')
  const seance = await prof.eval('location.pathname')
  note(1, qr && /^[A-HJKMNP-Z2-9]{6}$/.test(code), `1 champ + 1 clic → QR en ${((Date.now() - t1) / 1000).toFixed(1)} s, code ${code}, ${seance}`)
  await finishAnimations(prof); await prof.shot(`${OUT}/01-prof-qr.png`)

  await A.goto(`${BASE}/`, 2500)
  await waitFor(A, `!!document.getElementById('lp-code')`, 30000)
  await typeIn(A, '#lp-code', code)
  await tap(A, '.lp-join button', 300)
  note(1, await waitFor(A, `location.pathname === '/s/${code}' && ${ST_READY}`, 20000), `Étudiant A rejoint avec le code (${await A.eval('location.pathname')})`)
  await A.shot(`${OUT}/01-etudiant-a-arrivee.png`)
  await B.goto(`${BASE}/?code=${code}`, 2500)
  note(1, await waitFor(B, `location.pathname === '/s/${code}' && ${ST_READY}`, 20000), `Étudiant B rejoint avec le lien du QR /?code=${code}`)
  const two = await waitFor(prof, `/2 étudiants connectés/.test(document.querySelector('.pv-qr-host')?.innerText ?? '')`, 25000)
  note(1, two, `Écran du QR : « ${(await text(prof, '.pv-qr-host')).replace(/\n/g, ' ')} »`)
  await tapJs(prof, byText('.pv-qr-full button', '/Commencer/'), 1500)
  note(1, await waitFor(prof, `!document.querySelector('.pv-qr-full') && !!document.querySelector('.pv-gauge')`), '« Commencer le cours » → écran de séance')
  await A.shot(`${OUT}/01-etudiant-a.png`)

  // ---------- 2. « Je suis perdu » : la jauge monte, puis redescend après 2 minutes ----------
  const gauge = async () => { const t = await text(prof, '.pv-gauge'); const m = /(\d+)\s*%/.exec(t); return { pct: m ? Number(m[1]) : null, t: t.replace(/\s+/g, ' ').trim() } }
  const g0 = await gauge()
  await tap(A, '.st-lost', 1200)
  const tLost = Date.now()
  note(2, /Signal envoyé|prévenu/i.test(await A.eval('document.body.innerText')), 'Étudiant A : « Signal envoyé ✓ … prévenu »')
  const up = await waitFor(prof, `/[1-9]\\d*\\s*%/.test(document.querySelector('.pv-gauge')?.innerText ?? '')`, 20000)
  const g1 = await gauge()
  note(2, up, `Jauge du prof : ${g0.pct} % → ${g1.pct} % en ${((Date.now() - tLost) / 1000).toFixed(1)} s (« ${g1.t.slice(0, 60)} »)`)
  await finishAnimations(prof); await prof.shot(`${OUT}/02-prof-jauge.png`)
  // Relevé de la jauge en arrière-plan (la descente est vérifiée plus bas)
  const curve = []
  const poll = setInterval(async () => { try { const g = await gauge(); curve.push([Math.round((Date.now() - tLost) / 1000), g.pct]) } catch { /* rechargement */ } }, 3000)

  // ---------- 3. Question, réaction, « Répondu », notification de l'étudiant ----------
  let m = await askSpaced(A, 'A', Q.a1)
  note(3, !m, `Étudiant A envoie une question${m ? ` : « ${m} »` : ''}`)
  m = await askSpaced(B, 'B', Q.b1)
  note(3, !m, `Étudiant B envoie une question${m ? ` : « ${m} »` : ''}`)
  const seenB = await waitFor(B, `[...document.querySelectorAll('.q-item')].some((q) => q.innerText.includes(${JSON.stringify(Q.a1)}))`, 20000)
  note(3, seenB, 'La question de A apparaît chez B')
  const seenP = await waitFor(prof, `[...document.querySelectorAll('.wall-item')].some((q) => q.innerText.includes(${JSON.stringify(Q.a1)}))`, 20000)
  note(3, seenP, 'La question de A apparaît chez le prof')
  const itemB = `[...document.querySelectorAll('.q-item')].find((q) => q.innerText.includes(${JSON.stringify(Q.a1)}))`
  await tapJs(B, `${itemB}?.querySelector('.react-btn')`, 700)
  await tapJs(B, `document.querySelector('.react-opt')`, 1500)
  const wallA1 = `[...document.querySelectorAll('.wall-item')].find((q) => q.innerText.includes(${JSON.stringify(Q.a1)}))`
  const reacted = await waitFor(prof, `/\\b1\\b/.test(${wallA1}?.innerText.replace(${JSON.stringify(Q.a1)}, '') ?? '')`, 20000)
  note(3, reacted, `Réaction de B visible chez le prof (« ${(await prof.eval(`${wallA1}?.innerText ?? ''`)).replace(/\s+/g, ' ').slice(0, 90)} »)`)
  await tapJs(prof, `[...(${wallA1}?.querySelectorAll('button') ?? [])].find((b) => /Répondu/.test(b.textContent))`, 1200)
  const toast = await waitFor(A, `!!document.querySelector('.st-answer-toast')`, 30000)
  note(3, toast, `Étudiant A prévenu : « ${(await text(A, '.st-answer-toast')).replace(/\s+/g, ' ')} »`)
  await A.shot(`${OUT}/03-etudiant-a-repondu.png`)

  // ---------- 4. Question insultante : jamais visible par le prof ni par les autres ----------
  m = await askSpaced(A, 'A', Q.a2)
  note(3, !m, `A : 2e question${m ? ` : « ${m} »` : ''}`)
  m = await askSpaced(B, 'B', Q.b2)
  note(3, !m, `B : 2e question${m ? ` : « ${m} »` : ''}`)
  const refused = await askSpaced(B, 'B', Q.insult)
  note(4, /pas été publiée/.test(refused), `B envoie une insulte : « ${refused} »`)
  await B.shot(`${OUT}/04-etudiant-b-refus.png`)
  m = await askSpaced(A, 'A', Q.a3)
  note(3, !m, `A : 3e question${m ? ` : « ${m} »` : ''}`)
  await sleep(6000)
  for (const [who, p, sel] of [['le prof', prof, '.wall-item'], ['A', A, '.q-item'], ['B (son auteur, dans la liste)', B, '.q-item']]) {
    const leaks = await p.eval(`[...document.querySelectorAll('${sel}')].filter((q) => /connard/i.test(q.innerText)).length`)
    note(4, leaks === 0, `Insulte absente chez ${who} (${leaks})`)
  }

  // ---------- 5. Analyse IA : thèmes, Organisation, Hors sujet, délai entre deux analyses ----------
  await waitFor(prof, `document.querySelectorAll('.wall-item').length >= 5`, 20000)
  const nQ = await prof.eval(`document.querySelectorAll('.wall-item').length`)
  await tap(prof, '.pv-analyze', 1000)
  const tA = Date.now()
  const done = await waitFor(prof, `!/Analyse en cours/.test(document.getElementById('pv-ai-text')?.innerText ?? '') && /Thèmes · \\d/.test(document.querySelector('.pv-col-t')?.innerText ?? '')`, 120000)
  const col = (await text(prof, '.pv-col-t')).replace(/\s+/g, ' ')
  note(5, done, `Analyse de ${nQ} questions en ${((Date.now() - tA) / 1000).toFixed(1)} s : « ${col.slice(0, 160)}… »`)
  note(5, /Organisation · [1-9]/.test(col), `Organisation : ${/Organisation · \d+/.exec(col)?.[0] ?? 'absent'}`)
  note(5, /Hors sujet · [1-9]/.test(col), `Hors sujet : ${/Hors sujet · \d+/.exec(col)?.[0] ?? 'absent'}`)
  await finishAnimations(prof); await prof.shot(`${OUT}/05-prof-analyse.png`)
  const ai = await prof.eval(`({ t: document.getElementById('pv-ai-text')?.innerText ?? '', off: document.querySelector('.pv-analyze')?.disabled })`)
  note(5, /Prochaine analyse dans \d+ s/.test(ai.t) && ai.off, `Juste après : « ${ai.t} », bouton ${ai.off ? 'désactivé' : 'ACTIF'}`)

  // ---------- 2 (suite) : la jauge redescend après 2 minutes ----------
  const left = tLost + 140000 - Date.now()
  if (left > 0) await sleep(left)
  clearInterval(poll)
  const g2 = await gauge()
  const firstZero = curve.find(([, v]) => v === 0)
  note(2, g2.pct === 0 && firstZero && firstZero[0] >= 110, `Jauge revenue à ${g2.pct} % après ${firstZero?.[0] ?? '?'} s (relevés : ${curve.filter((_, i) => i % 5 === 0).map(([s, v]) => `${s}s=${v}%`).join(' ')})`)

  // ---------- 10. Clair et sombre, ordinateur et téléphone ----------
  const look = async (p, name, width, theme, key) => {
    await p.eval(`localStorage.setItem('${key}', '${theme}')`)
    await reload(p, key.includes('prof') ? PROF_READY : ST_READY)
    await sleep(2500); await finishAnimations(p)
    const r = await p.eval(`(async () => ({ theme: document.documentElement.dataset.theme, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, contrast: (${CONTRAST}).length }))()`)
    await p.shot(`${OUT}/10-${name}.png`)
    note(10, r.theme === theme && r.over <= 0 && r.contrast === 0, `${name} : thème ${r.theme}, débordement ${r.over} px, ${r.contrast} texte(s) peu lisible(s)`)
  }
  await look(prof, 'prof-sombre-1280', 1280, 'dark', 'clario-theme-prof')
  await look(prof, 'prof-clair-1280', 1280, 'light', 'clario-theme-prof')
  await prof.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await look(prof, 'prof-sombre-390', 390, 'dark', 'clario-theme-prof')
  await look(prof, 'prof-clair-390', 390, 'light', 'clario-theme-prof')
  await prof.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await look(A, 'etudiant-sombre-390', 390, 'dark', 'clario-theme-etudiant')
  await look(A, 'etudiant-clair-390', 390, 'light', 'clario-theme-etudiant')
  await B.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await look(B, 'etudiant-sombre-1280', 1280, 'dark', 'clario-theme-etudiant')
  await look(B, 'etudiant-clair-1280', 1280, 'light', 'clario-theme-etudiant')
  await B.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })

  // ---------- 9. Recharger à chaque étape ; couper puis rétablir le réseau ----------
  note(9, await reload(prof, `!!document.querySelector('.pv-gauge') && document.querySelectorAll('.wall-item').length >= 4 && /Thèmes · \\d/.test(document.querySelector('.pv-col-t')?.innerText ?? '')`), 'Prof rechargé : séance, questions et thèmes toujours là (pas de retour au QR)')
  note(9, await reload(A, `${ST_READY} && document.querySelectorAll('.q-item').length >= 4`), 'Étudiant A rechargé : toujours dans la salle, questions là')
  await offline(A, true); await sleep(1500)
  const wallA2 = `[...document.querySelectorAll('.wall-item')].find((q) => q.innerText.includes(${JSON.stringify(Q.a2)}))`
  await tapJs(prof, `[...(${wallA2}?.querySelectorAll('button') ?? [])].find((b) => /Répondu/.test(b.textContent))`, 1500)
  await sleep(3000)
  await offline(A, false)
  const back = await waitFor(A, `!!document.querySelector('.st-answer-toast') || /Répondue/.test(document.body.innerText)`, 45000)
  note(9, back, 'Étudiant A coupé du réseau pendant que le prof répond, puis rétabli : la réponse arrive')
  await offline(prof, true); await sleep(1500)
  m = await askSpaced(B, 'B', Q.b3)
  await sleep(2000)
  await offline(prof, false)
  const caught = await waitFor(prof, `[...document.querySelectorAll('.wall-item')].some((q) => q.innerText.includes(${JSON.stringify(Q.b3)}))`, 45000)
  note(9, !m && caught, `Prof coupé du réseau pendant une nouvelle question, puis rétabli : la question arrive${m ? ` (envoi : « ${m} »)` : ''}`)

  // ---------- 6. Pause, reprise, fin de séance, historique ----------
  await tap(prof, '.pv-actions-btn', 600)
  await tapJs(prof, byText('.pv-am-row', '/Mettre en pause/'), 3000)
  const afterPause = (await prof.eval(`document.body.innerText`)).replace(/\s+/g, ' ')
  const paused = await waitFor(prof, `!!document.querySelector('.pv-paused')`, 15000)
  const pauseMsg = /pas encore disponible|introuvable|Could not find|erreur|impossible/i.exec(afterPause)?.[0]
  note(6, paused, `Pause : ${paused ? 'séance en pause' : `pas de pause (migration-pause.sql pas encore collée${pauseMsg ? `, message « ${pauseMsg} »` : ''})`}`)
  await prof.shot(`${OUT}/06-prof-pause.png`)
  if (paused) {
    note(6, await waitFor(A, `!!document.querySelector('.st-state.is-paused')`, 20000), 'Étudiant : « Séance en pause » en direct')
    await A.shot(`${OUT}/06-etudiant-pause.png`)
    await tap(prof, '.pv-paused .btn.primary', 2000)
    note(6, await waitFor(prof, `!document.querySelector('.pv-paused') && /cours en direct/i.test(document.querySelector('main')?.innerText ?? '')`, 20000), 'Prof : « Reprendre la séance » → « Cours en direct »')
    note(6, await waitFor(A, `!document.querySelector('.st-state.is-paused') && !!document.querySelector('.ask-form')`, 20000), 'Étudiant : la pause disparaît en direct, il peut de nouveau écrire')
  }
  if (await prof.eval(`!!document.querySelector('.pv-am-row')`)) await prof.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(500)
  await tap(prof, '.pv-actions-btn', 600)
  await tap(prof, '[aria-controls="pv-am-end"]', 600)
  await tap(prof, '.pv-am-pad .btn.stop', 3000)
  const ended = await waitFor(prof, `!location.pathname.endsWith('/seance')`, 20000)
  const room = (await prof.eval(`document.querySelector('main')?.innerText ?? ''`)).replace(/\s+/g, ' ')
  note(6, ended, `Fin de séance → page de la salle (${await prof.eval('location.pathname')})`)
  note(6, /question/i.test(room), `Historique : « ${room.slice(0, 200)}… »`)
  await finishAnimations(prof); await prof.shot(`${OUT}/06-prof-historique.png`)
  note(6, await waitFor(A, `/terminée/i.test(document.body.innerText)`, 30000), `Étudiant : « ${(/[^.\n]*terminée[^.\n]*/i.exec(await A.eval('document.body.innerText')) ?? ['?'])[0].trim()} »`)
  await A.shot(`${OUT}/06-etudiant-fin.png`)
  note(9, await reload(prof, `/question/i.test(document.querySelector('main')?.innerText ?? '')`), 'Prof rechargé après la fin : historique toujours là')
  note(9, await reload(A, `/terminée/i.test(document.body.innerText)`), 'Étudiant rechargé après la fin : « terminée » toujours affiché')

  // ---------- 7. Essai → Google (vérifiable seulement jusqu'au bouton) ----------
  const banner = await prof.eval(`(() => { const b = document.querySelector('.google-btn'); return b ? b.innerText.trim() : null })()`)
  note(7, null, `Bannière d'essai : bouton officiel « ${banner ?? 'absent'} » ; la connexion Google elle-même demande votre compte : à faire avec vous`)
  note(8, null, 'Compte Google (renommer, réglages, suppression d’un compte de test) : demande une connexion Google, migration-compte.sql et delete-account (pas déployée) : à faire avec vous à la mise en ligne')

  const errs = [['prof', prof], ['A', A], ['B', B]].flatMap(([n, p]) => [...new Set(p.errors)].map((e) => `${n} : ${String(e).slice(0, 220)}`))
  note(9, errs.length === 0 ? true : null, `Erreurs console : ${errs.length ? errs.join(' | ') : 'aucune'}`)
  const http = errs.filter((e) => /status of (400|404)/.test(e))
  note(6, http.length === 0, `Erreurs 400/404 dans la console : ${http.length ? http.join(' | ') : 'aucune'}`)
} catch (e) {
  note('!', false, `Arrêt : ${e.message}`)
} finally {
  const lines = [`# Lot 5 — 10 tests sur la vraie base (${new Date().toISOString().slice(0, 16)}, ${now()})`, '']
  for (const n of Object.keys(results)) lines.push(`## Test ${n}`, ...results[n].map((r) => `${r.ok === true ? '✓' : r.ok === false ? '✗' : '•'} ${r.text}`), '')
  writeFileSync(`${OUT}/rapport.md`, lines.join('\n'))
  for (const b of browsers) await b.close()
  console.log(`\nRapport : ${OUT}/rapport.md (${now()})`)
}

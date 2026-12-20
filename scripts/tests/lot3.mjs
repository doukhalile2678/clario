// Lot 3 (refonte v3) : écran étudiant (salle, états, « Mes cours », saisie du code) — captures et contrôles.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot3.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste (animations terminées), cartes rognées,
// cibles tactiles, animations réduites ; aucun son, vibrations gardées ; champ de question visible
// (petit téléphone, clavier ouvert) ; un étudiant anonyme n'arrive jamais sur « Mes salles ».
import { sleep } from './chrome.mjs'
import { createAudit, WIDTHS as ALL } from './audit.mjs'
import { R1, R2, STUDENT, defaultState, endedState, pausedState } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const WIDTHS = process.argv.includes('--quick') ? [1280, 390] : ALL
const OUT = 'docs/audit-ux/v3/lot3'
const a = await createAudit({ out: OUT, base: BASE })
const { open, shoot, audit, check, tap } = a

const T = (theme) => (theme === 'dark' ? 'sombre' : 'clair')
const ROOMS = [{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }, { id: R2, titre: 'Thermodynamique', code: 'THERM4' }]
const student = (theme, rooms = ROOMS.slice(0, 1)) => ({ 'clario-theme-etudiant': theme, clario_student_rooms: JSON.stringify(rooms) })
// Sons et vibrations comptés : aucun son ne doit être créé côté étudiant
const SPY = `window.__audio = 0; window.__vib = 0;
  for (const k of ['AudioContext', 'webkitAudioContext']) if (window[k]) { const C = window[k]; window[k] = class extends C { constructor(...x) { super(...x); window.__audio++ } } }
  navigator.vibrate = () => { window.__vib++; return true }`

async function clickText(p, sel, re, wait = 450) {
  const ok = await p.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${re}.test(x.textContent)); if (!e) return false; e.click(); return true })()`)
  if (!ok) throw new Error(`introuvable : ${sel} ${re}`)
  await sleep(wait); await p.settle()
}
async function waitFor(p, sel) {
  for (let i = 0; i < 40 && !(await p.eval(`!!document.querySelector(${JSON.stringify(sel)})`)); i++) await sleep(200)
}

// --- Pages, clair et sombre, toutes les largeurs -------------------------------------------------
const PAGES = [
  { name: 'salle-en-cours', path: '/s/ALG7Q2' },
  { name: 'salle-en-pause', path: '/s/ALG7Q2', state: pausedState },
  { name: 'salle-terminee', path: '/s/ALG7Q2?onglet=historique', state: endedState },
  { name: 'salle-pas-commencee', path: '/s/HIST9K' },
  { name: 'mes-questions', path: '/s/ALG7Q2?onglet=mes-questions' },
  { name: 'mes-cours', path: '/cours', rooms: ROOMS },
  { name: 'rejoindre', path: '/cours', rooms: [] },
  { name: 'code-inconnu', path: '/s/ZZZ999', rooms: [] },
]
for (const pg of PAGES) {
  for (const theme of ['light', 'dark']) {
    for (const width of WIDTHS) {
      const name = `${pg.name}-${T(theme)}-${width}`
      const p = await open(pg.path, { width, user: STUDENT, state: (pg.state ?? defaultState)(), storage: student(theme, pg.rooms) })
      await audit(p, name, width)
      await shoot(p, name, { width })
      await p.close()
    }
  }
  console.log('✓', pg.name)
}

// --- États passagers, à 1280 et 390 ---------------------------------------------------------------
const SCENES = [
  ['menu', '/s/ALG7Q2', {}, (p) => p.click('.st-menu .menu-button')],
  ['menu-vibration', '/s/ALG7Q2', {}, async (p) => { await tap(p, '.st-menu .menu-button'); await tap(p, 'button.st-mrow'); await p.settle() }],
  ['terminee-aujourdhui', '/s/ALG7Q2?onglet=historique', { state: endedState }, (p) => clickText(p, '.st-tabs button', /Aujourd/)],
  ['signal-envoye', '/s/ALG7Q2', {}, async (p) => { await tap(p, '.st-lost', 900); await p.settle() }],
  ['reactions', '/s/ALG7Q2', {}, async (p) => { await tap(p, '.q-item .react-btn', 700); await p.settle() }],
  ['saisie', '/s/ALG7Q2', {}, async (p) => {
    await p.eval(`(() => { const i = document.querySelector('.ask-form textarea'); i.focus(); i.value = ''; })()`)
    await p.send('Input.insertText', { text: 'Pourquoi la matrice doit-elle être carrée ?' }); await sleep(500)
  }],
  ['hors-ligne', '/s/ALG7Q2', {}, async (p) => {
    await p.send('Network.enable', {})
    await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await sleep(800)
  }],
  ['retirer-cours', '/cours', { rooms: ROOMS }, (p) => clickText(p, '.st-course .btn', /Retirer/)],
  ['reponse-du-prof', '/s/ALG7Q2', { state: () => { const st = defaultState(); st.questions[1].answered_at = null; return st } }, async (p) => {
    // Le prof répond ; le Realtime simulé n'envoie rien : coupure puis retour du réseau = relecture
    p.fake.state.questions[1].answered_at = new Date().toISOString()
    await p.send('Network.enable', {})
    await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await sleep(400)
    await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    for (let i = 0; i < 40 && !(await p.eval(`!!document.querySelector('.st-answer-toast')`)); i++) await sleep(250)
  }],
]
for (const [scene, path, opt, act] of SCENES) {
  for (const width of [1280, 390]) {
    for (const theme of ['light', 'dark']) {
      const name = `${scene}-${T(theme)}-${width}`
      const p = await open(path, { width, user: STUDENT, state: (opt.state ?? defaultState)(), storage: student(theme, opt.rooms) })
      await waitFor(p, '.st-top')
      try { await act(p) } catch (e) { check(false, `${name} : ${e.message}`) }
      // Réseau coupé : les requêtes refusées sont attendues (y compris celles d'un antivirus de la machine)
      const ignore = /hors-ligne|reponse-du-prof/.test(scene) ? /ERR_INTERNET_DISCONNECTED|Failed to fetch|NetworkError|net::|kaspersky/i : null
      await audit(p, name, width, { ignore })
      await shoot(p, name, { width, full: false })
      if (scene === 'hors-ligne') check(await p.eval(`/Connexion perdue/.test(document.body.innerText)`), `${name} : « Connexion perdue » affiché`)
      if (scene === 'reponse-du-prof') check(await p.eval(`/Le prof a répondu/.test(document.querySelector('.st-answer-toast')?.textContent ?? '')`), `${name} : message « Le prof a répondu à ta question »`)
      await p.close()
    }
  }
  console.log('✓', scene)
}

// --- Contrôles ------------------------------------------------------------------------------------
{
  // Aucun son, vibrations gardées : signal, question, réaction
  let p = await open('/s/ALG7Q2', { width: 390, user: STUDENT, storage: student('light') })
  await p.addInitScript(SPY)
  await p.goto(BASE + '/s/ALG7Q2', 1500); await p.settle()
  await tap(p, '.st-lost', 600)
  await p.eval(`document.querySelector('.ask-form textarea').focus()`)
  await p.send('Input.insertText', { text: 'Une question de test ?' }); await sleep(900) // le champ finit de se placer
  await tap(p, '.ask-form button', 600)
  await tap(p, '.q-item .react-btn', 600)
  await tap(p, '.react-opt', 900)
  const fx = await p.eval(`({ audio: window.__audio, vib: window.__vib, bell: /🔔|🔕/.test(document.body.innerText) })`)
  check(fx.audio === 0 && !fx.bell, `Aucun son côté étudiant (AudioContext créés : ${fx.audio}, bouton 🔔 : ${fx.bell ? 'oui' : 'non'})`)
  check(fx.vib >= 3, `Vibrations gardées (${fx.vib} appels : signal, question, réaction)`)
  // « Je suis perdu » : corail, texte blanc en gras
  const lost = await p.eval(`(() => { const s = getComputedStyle(document.querySelector('.st-lost')); return [s.backgroundColor, s.color, s.fontWeight] })()`)
  check(lost[0] === 'rgb(255, 90, 69)' && lost[1] === 'rgb(255, 255, 255)' && Number(lost[2]) >= 700, `« Je suis perdu » corail, blanc, gras (${lost.join(', ')})`)
  await p.close()

  // Champ de question visible sans défiler sur petit téléphone, et clavier ouvert
  for (const [w, h] of [[320, 568], [360, 640], [390, 844]]) {
    p = await open('/s/ALG7Q2', { width: w, height: h, user: STUDENT, storage: student('light') })
    await waitFor(p, '.ask-form')
    const r = await p.eval(`(() => { const f = document.querySelector('.ask-form').getBoundingClientRect(); return { bottom: Math.round(f.bottom), h: innerHeight } })()`)
    check(r.bottom <= r.h, `Champ de question visible sans défiler à ${w}×${h} (bas du champ ${r.bottom} / ${r.h})`)
    // Clavier ouvert : l'écran visible n'a plus que ~45 % de sa hauteur
    await p.eval(`document.querySelector('.ask-form textarea').focus()`)
    await sleep(300)
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: Math.round(h * 0.45), deviceScaleFactor: 1, mobile: true })
    await sleep(500)
    await p.eval(`document.activeElement.scrollIntoView({ block: 'nearest' })`); await sleep(300)
    const k = await p.eval(`(() => { const f = document.querySelector('.ask-form').getBoundingClientRect(); return { top: Math.round(f.top), bottom: Math.round(f.bottom), h: innerHeight, typing: document.querySelector('.st').classList.contains('is-typing'), lost: Math.round(document.querySelector('.st-lost').getBoundingClientRect().height) } })()`)
    check(k.top >= 0 && k.bottom <= k.h && k.typing, `Clavier ouvert à ${w}×${Math.round(h * 0.45)} : champ visible (${k.top}–${k.bottom} / ${k.h}), bouton réduit à ${k.lost} px`)
    if (w === 320) await p.shot(`${OUT}/clavier-ouvert-clair-320.png`)
    await p.close()
  }

  // Un étudiant anonyme n'est jamais envoyé vers « Mes salles »
  for (const path of ['/', '/prof', '/prof/salles/' + R1]) {
    p = await open(path, { width: 390, user: STUDENT, storage: student('light') })
    const where = await p.eval(`({ path: location.pathname, salles: !!document.querySelector('.pv-page-dashboard, .pv-room-grid') })`)
    check(!where.salles && where.path !== '/prof', `Étudiant sur ${path} → ${where.path} (jamais « Mes salles »)`)
    await p.close()
  }
  p = await open('/cours', { width: 390, user: STUDENT, storage: student('light', []) })
  const teacher = await p.eval(`document.querySelector('.st-teacher')?.getAttribute('href')`)
  check(teacher === '/prof/connexion', `Lien « Vous êtes enseignant·e ? » → ${teacher}`)
  await p.close()

  // Animations réduites
  for (const [path, act, label] of [
    ['/s/ALG7Q2', null, 'salle'],
    ['/s/ALG7Q2', async (q) => {
      // Démarrage à froid : le menu peut arriver après l'ouverture de la page
      for (let i = 0; i < 100 && !(await q.eval(`!!document.querySelector('.st-menu .menu-button')`)); i++) await sleep(100)
      await q.click('.st-menu .menu-button')
    }, 'menu ☰'],
    ['/cours', null, 'Mes cours'],
  ]) {
    p = await open(path, { reducedMotion: true, width: 390, user: STUDENT, storage: student('light', ROOMS) })
    if (act) { await act(p); await sleep(300) }
    const moving = await p.eval(`[...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.02 && s.animationIterationCount !== '0' }).map((e) => e.className.baseVal ?? e.className).slice(0, 6)`)
    check(moving.length === 0, `Animations réduites : ${label} (${moving.length ? moving.join(', ') : 'aucune animation'})`)
    await p.close()
  }
}

await a.close()
console.log(a.writeReport('Lot 3'))

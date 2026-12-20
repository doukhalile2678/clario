// Transition « Créer ma salle » → QR (et « Démarrer », « Créer une salle » dans Mes salles, « Démarrer la séance »
// dans une salle), filmée image par image.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/transition.mjs [http://localhost:5173]
// Pour chaque parcours, en 1280 et 390 px, réseau normal puis lent (chaque réponse du serveur retardée de
// 600 ms, et le reste du réseau bridé) :
//  - à CHAQUE image rendue (requestAnimationFrame), l'opacité réelle de l'écran de transition et du QR et la page
//    présente sont relevées : une fois l'écran de transition affiché, chaque image doit être l'écran de transition
//    opaque ou le QR opaque ; avant lui, rien que la page de départ (bouton « Création… ») ;
//  - le film (screencast du navigateur) est gardé toutes les 100 ms et assemblé en planche :
//    docs/audit-ux/v3/transition/<parcours>-<largeur>-<réseau>.png
// Échec d'une étape (limite d'essai) : l'écran de transition disparaît, la landing montre le message sous le champ.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, endedState } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const OUT = 'docs/audit-ux/v3/transition'
const FRAMES = `${OUT}/images`
if (!process.argv.some((x) => x.startsWith('--seul='))) rmSync(OUT, { recursive: true, force: true })
mkdirSync(FRAMES, { recursive: true })
const a = await createAudit({ out: OUT, base: BASE })
const { check } = a
const SLOW_MS = 600
const LIMIT = 'Limite atteinte : une seule salle d’essai à la fois.'

const waitFor = async (p, expr, ms = 20000) => {
  for (let t = 0; t < ms; t += 100) { if (await p.eval(expr)) return true; await sleep(100) }
  return false
}
const typeInto = (p, sel, v) => p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
async function tap(p, sel) {
  const r = await p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 })
}

/** Relevé à chaque image rendue : opacités réelles (parents compris) et page présente. */
const LOGGER = `(() => {
  window.__frames = []; window.__stop = false
  const t0 = performance.now()
  // Page de départ (landing, Mes salles, salle) : marquée avant le toucher
  document.querySelector('.route-page')?.setAttribute('data-origin', '')
  const op = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return Math.round(o * 1000) / 1000 }
  const loop = () => {
    const c = document.querySelector('.cover-screen'), q = document.querySelector('.pv-qr-full')
    const boot = document.querySelector('.boot:not(.cover-screen)')
    window.__frames.push({
      t: Math.round(performance.now() - t0), path: location.pathname,
      cover: c ? op(c) : 0, qr: q ? op(q) : 0,
      landing: !!document.querySelector('.lp'), salles: !!document.querySelector('.pv-page-rooms'),
      dialog: !!document.querySelector('dialog[open]'), boot: !!boot,
      origin: !!document.querySelector('.route-page[data-origin]') && document.querySelectorAll('.route-page').length === 1,
      other: !c && !q && !document.querySelector('.lp') ? (document.querySelector('main, .page')?.className ?? '?') : '',
    })
    if (!window.__stop) requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
})()`

/** Film du navigateur : chaque image peinte, avec son heure. */
async function film(p) {
  const shots = []
  const off = p.onEvent((m) => {
    if (m.method !== 'Page.screencastFrame') return
    shots.push({ at: m.params.metadata.timestamp * 1000, data: m.params.data })
    p.send('Page.screencastFrameAck', { sessionId: m.params.sessionId }).catch(() => {})
  })
  await p.send('Page.startScreencast', { format: 'jpeg', quality: 72, everyNthFrame: 1 })
  return async () => { await p.send('Page.stopScreencast', {}); off(); return shots }
}

/** Réseau lent : chaque réponse du faux serveur retardée, le reste du réseau bridé. */
async function slowDown(p) {
  const fast = p.fake.onRequest
  p.fake.onRequest = async (req) => { await sleep(SLOW_MS); return fast(req) }
  await p.send('Network.enable', {})
  await p.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 200000, uploadThroughput: 100000 })
}

/**
 * Un parcours : page de départ, action, puis relevés jusqu'à l'arrivée (ou au retour sur la landing si échec).
 * `done` : expression vraie à l'arrivée ; `start` : déclenche l'action (après le début du film).
 */
async function run({ name, width, slow, path, user, state, prepare, start, done, failing = null, reduced = false }) {
  const height = width === 390 ? 844 : 800
  const p = await a.open(path, { width, height, user, state: state?.(), reducedMotion: reduced })   // état neuf à chaque passage
  await waitFor(p, prepare.ready)
  await sleep(700); await p.settle()
  if (prepare.act) { await prepare.act(p); await sleep(500); await p.settle() }
  if (failing) {
    const before = p.fake.onRequest
    p.fake.onRequest = async (req) => (req.method === 'POST' && /\/rest\/v1\/rooms(\?|$)/.test(req.url)
      ? { status: 400, body: { code: 'P0001', message: LIMIT, details: null, hint: null } } : before(req))
  }
  if (slow) await slowDown(p)
  await p.eval(LOGGER)
  const stopFilm = await film(p)
  await sleep(150)
  const t0 = Date.now()
  await start(p)
  const ok = await waitFor(p, done, slow ? 40000 : 15000)
  await sleep(700) // le temps que l'écran de transition finisse de s'effacer, et un peu après
  await p.eval('window.__stop = true')
  const shots = await stopFilm()
  const frames = await p.eval('window.__frames')
  const label = `${name} ${width} px, réseau ${slow ? 'lent' : 'normal'}${reduced ? ', animations réduites' : ''}`

  // --- Vérification image par image ---
  const firstCover = frames.findIndex((f) => f.cover >= 1)
  const bad = []
  frames.forEach((f, i) => {
    if (f.boot) bad.push(`${f.t} ms : écran de chargement de l'appli`)
    if (firstCover < 0 || i < firstCover) {
      // Avant l'écran de transition : seulement la page de départ
      if (f.path !== frames[0].path || !f.origin) bad.push(`${f.t} ms : ${f.path} ${f.other || ''} avant l'écran de transition`)
    } else if (!failing && f.cover < 1 && f.qr < 1) {
      bad.push(`${f.t} ms : écran de transition à ${f.cover}, QR à ${f.qr} (${f.landing ? 'landing' : f.salles ? 'Mes salles' : f.other || f.path} visible)`)
    } else if (failing && f.cover < 1 && !(f.landing && f.path === '/')) {
      bad.push(`${f.t} ms : ${f.path} visible`)
    }
  })
  // Suite des états vus (images consécutives identiques regroupées)
  const look = (f) => (f.cover >= 1 ? 'transition' : f.cover > 0 ? (f.qr >= 1 ? 'transition→QR' : 'transition→page') : f.qr >= 1 ? 'QR' : f.qr > 0 ? 'QR (fondu)' : f.landing ? 'landing' : f.dialog ? 'fenêtre' : f.salles ? 'Mes salles' : f.other || f.path)
  const seq = []
  for (const f of frames) { const s = look(f); if (seq.at(-1)?.s !== s) seq.push({ s, t: f.t, n: 1 }); else seq.at(-1).n += 1 }
  const story = seq.map((x) => `${x.s} (${x.t} ms, ${x.n} img.)`).join(' → ')
  // Échec très rapide (avant les 150 ms de « Création… ») : l'écran de transition n'a pas à paraître
  check(ok && (firstCover >= 0 || failing) && bad.length === 0,
    `${label} : ${frames.length} images relevées, aucune ne montre la page précédente ni une page intermédiaire${bad.length ? ` — ${bad.slice(0, 4).join(' ; ')}` : ''}\n    ${story}`)
  if (reduced) {
    const fades = frames.filter((f) => (f.cover > 0 && f.cover < 1) || (f.qr > 0 && f.qr < 1)).length
    check(fades === 0, `${label} : aucun fondu, l'écran de transition laisse place au QR d'un coup (${fades} image en fondu)`)
  }
  if (failing) {
    const after = await p.eval(`({ msg: document.getElementById('lp-create-msg')?.textContent, path: location.pathname, cover: !!document.querySelector('.cover-screen'), value: document.getElementById('lp-matiere')?.value, busy: document.querySelector('#lp-matiere')?.disabled })`)
    check(after.path === '/' && !after.cover && after.msg?.includes(LIMIT) && after.value && !after.busy,
      `${label} : l'écran de transition disparaît, la landing montre « ${after.msg} » sous le champ (nom gardé : « ${after.value} »)`)
  }

  // --- Planche : une image toutes les 100 ms ---
  const startAt = t0
  const lastAt = shots.at(-1)?.at ?? startAt
  const tiles = []
  for (let t = -100, i = 0; startAt + t <= lastAt + 1 && tiles.length < 90; t += 100) {
    const frame = shots.filter((s) => s.at <= startAt + t).at(-1)
    if (!frame) continue
    const file = `${name}-${width}-${slow ? 'lent' : 'normal'}-${String(tiles.length).padStart(3, '0')}.jpg`
    writeFileSync(`${FRAMES}/${file}`, Buffer.from(frame.data, 'base64'))
    tiles.push({ file, t })
    i += 1
  }
  await p.close()
  return { label, tiles, width, height }
}

async function sheet({ label, tiles, width, height }, file) {
  const w = width === 390 ? 150 : 300
  const html = `<!doctype html><meta charset="utf-8"><style>
    body { margin: 16px; font: 14px system-ui, sans-serif; background: #fff; color: #111 }
    h1 { font-size: 18px; margin: 0 0 12px } .g { display: flex; flex-wrap: wrap; gap: 10px }
    figure { margin: 0; width: ${w}px } img { display: block; width: 100%; border: 1px solid #999 } figcaption { text-align: center; margin-top: 3px }
  </style><h1>${label} — une image toutes les 100 ms (0 ms = toucher)</h1><div class="g">${tiles.map((x) => `<figure><img src="images/${x.file}"><figcaption>${x.t} ms</figcaption></figure>`).join('')}</div>`
  const path = `${OUT}/${file}.html`
  writeFileSync(path, html)
  const p = await a.browser.page({ width: 1400, height: 900 })
  await p.goto(pathToFileURL(resolve(path)).href, 1200)
  const h = await p.eval('document.documentElement.scrollHeight')
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: Math.min(h, 16000), deviceScaleFactor: 1, mobile: false })
  await sleep(400)
  await p.shot(`${OUT}/${file}.png`)
  await p.close()
}

const LANDING = {
  path: '/', user: null,
  prepare: { ready: `!!document.querySelector('#lp-matiere')`, act: (p) => typeInto(p, '#lp-matiere', 'Biologie L1') },
  start: (p) => tap(p, '.lp-create button, .lpm-create button'),
  done: `!!document.querySelector('.pv-qr-full') && !document.querySelector('.cover-screen')`,
}
const DEMARRER = {
  path: '/prof', user: PROF, state: endedState,
  prepare: { ready: `!![...document.querySelectorAll('button')].find((b) => /^Démarrer$/.test(b.textContent.trim()))` },
  start: async (p) => { await p.eval(`[...document.querySelectorAll('button')].find((b) => /^Démarrer$/.test(b.textContent.trim())).setAttribute('data-go', '')`); await tap(p, '[data-go]') },
  done: `!!document.querySelector('.pv-qr-full') && !document.querySelector('.cover-screen')`,
}
const CREER = {
  path: '/prof', user: PROF, state: endedState,
  prepare: {
    ready: `!![...document.querySelectorAll('button')].find((b) => /Créer une salle/.test(b.textContent))`,
    act: async (p) => {
      await p.eval(`[...document.querySelectorAll('button')].find((b) => /Créer une salle/.test(b.textContent)).click()`)
      await waitFor(p, `!!document.querySelector('dialog[open] input')`)
      await typeInto(p, 'dialog[open] input', 'Chimie organique')
    },
  },
  start: (p) => tap(p, 'dialog[open] .pv-create-go'),
  done: `!!document.querySelector('.pv-qr-full') && !document.querySelector('.cover-screen')`,
}
const SALLE = {
  path: `/prof/salles/${R1}`, user: PROF, state: endedState,
  prepare: { ready: `!![...document.querySelectorAll('button[type=submit]')].find((b) => /Démarrer la séance/.test(b.textContent))` },
  start: async (p) => { await p.eval(`[...document.querySelectorAll('button[type=submit]')].find((b) => /Démarrer la séance/.test(b.textContent)).setAttribute('data-go', '')`); await tap(p, '[data-go]') },
  done: `!!document.querySelector('.pv-qr-full') && !document.querySelector('.cover-screen')`,
}
const ECHEC = { ...LANDING, failing: true, done: `!!document.getElementById('lp-create-msg')?.textContent.includes(${JSON.stringify(LIMIT)}) && !document.querySelector('.cover-screen')` }

// --seul=salle-demarrer : un seul parcours (mise au point)
const ONLY = process.argv.find((x) => x.startsWith('--seul='))?.slice(7)
for (const width of [1280, 390]) {
  for (const slow of [false, true]) {
    for (const [name, flow] of [['landing', LANDING], ['demarrer', DEMARRER], ['creer-une-salle', CREER], ['salle-demarrer', SALLE], ['landing-echec', ECHEC]]) {
      if (ONLY && name !== ONLY) continue
      const r = await run({ name, width, slow, ...flow })
      await sheet(r, `${name}-${width}-${slow ? 'lent' : 'normal'}`)
      console.log('✓', r.label)
    }
  }
}

// Animations réduites : même parcours, sans aucun fondu
if (!ONLY || ONLY === 'reduit') {
  for (const width of [1280, 390]) {
    const r = await run({ name: 'landing-reduit', width, slow: false, reduced: true, ...LANDING })
    await sheet(r, `landing-reduit-${width}`)
    console.log('✓', r.label)
  }
}

await a.close()
console.log(a.writeReport('Transition vers le QR'))

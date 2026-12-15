// Lot 1 (refonte v3) : captures clair/sombre à toutes les largeurs + vérifications.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot1.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste du texte, cibles tactiles,
// thème posé avant le premier rendu (pas d'éclair), choix Clair/Sombre/Auto gardé, animations réduites.
// Supabase est simulé (scripts/tests/fake-supabase.mjs) : aucune requête vers le vrai serveur.
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
import { AUTH_KEY, PROF, R1, REALTIME_STUB, S1, STUDENT, defaultState, fakeSupabase, sessionFor } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const QUICK = process.argv.includes('--quick')
const OUT = 'docs/audit-ux/v3/lot1'
mkdirSync(OUT, { recursive: true })
const WIDTHS = QUICK ? [1280, 390] : [1440, 1280, 1024, 768, 390, 360, 320]
const HEIGHT = (w) => (w <= 390 ? 844 : w <= 768 ? 1024 : 900)

const report = { overflow: [], errors: [], contrast: [], targets: [], checks: [], unknown: new Set() }

// Contraste du texte visible (WCAG : 4,5 ; 3 pour le grand texte). Couleurs composées avec la transparence.
const CONTRAST = `(() => {
  const parse = (s) => {
    let m = s.match(/^rgba?\\(([^)]+)\\)/)
    if (m) { const p = m[1].split(/[\\s,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1] }
    m = s.match(/^color\\(srgb ([^)]+)\\)/)
    if (m) { const p = m[1].split(/[\\s\\/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1] }
    return null
  }
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1) }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const out = []
  for (const el of document.body.querySelectorAll('*')) {
    if (!['#text'].some(() => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))) continue
    if (el.closest('[aria-hidden=true],[disabled],svg,.sr-only,option')) continue
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue
    let op = 1, layers = [], unknown = false
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e); op *= Number(s.opacity)
      if (s.backgroundImage !== 'none') { unknown = true; break }
      const bg = parse(s.backgroundColor); if (!bg) { unknown = true; break }
      if (bg[3] > 0) layers.push(bg)
      if (bg[3] >= 1) break
    }
    if (unknown || op < 0.95) continue
    let bg = [255, 255, 255, 1]
    for (const l of layers.reverse()) bg = over(l, bg)
    const fg0 = parse(cs.color); if (!fg0) continue
    const fg = over(fg0, bg)
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700
    const min = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
    if (ratio < min) out.push({ text: el.textContent.trim().slice(0, 50), ratio: Math.round(ratio * 100) / 100, min, cls: (el.className?.baseVal ?? el.className ?? '').toString().slice(0, 40), tag: el.tagName.toLowerCase() })
  }
  return out
})()`

// Cibles tactiles trop petites (téléphone) : boutons, liens hors texte, champs, onglets.
const TARGETS = `(() => [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=tab], summary')]
  .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('p, li > span, .legal, footer p') && !e.matches('.pf-room-link') })
  .map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), cls: String(e.className).slice(0, 30) } })
  .filter((x) => Math.min(x.w, x.h) < 44))()`

const browser = await launch()

/** Attend la fin des animations d'entrée (au plus 4 s) ; les boucles infinies sont ignorées. */
async function settle(p) {
  for (let i = 0; i < 20; i++) {
    const busy = await p.eval(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity).length`)
    if (!busy) break
    await sleep(200)
  }
  await sleep(250)
}

/** Ouvre une page avec un état de départ (session, stockage) et le faux Supabase. */
async function open(path, { width = 1280, user = null, storage = {}, colorScheme, reducedMotion, state } = {}) {
  const fake = fakeSupabase(state ?? defaultState(), { user: user ?? STUDENT })
  const p = await browser.page({ width, height: HEIGHT(width), mobile: width <= 768, colorScheme, reducedMotion, onRequest: fake.onRequest })
  const init = { ...(user ? { [AUTH_KEY]: JSON.stringify(sessionFor(user)) } : {}), ...storage }
  await p.addInitScript(`if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
    for (const [k, v] of Object.entries(${JSON.stringify(init)})) localStorage.setItem(k, v) }
    window.__first = null; document.addEventListener('DOMContentLoaded', () => { window.__first = { theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), boot: !!document.querySelector('.boot') } })`)
  await p.addInitScript(REALTIME_STUB)
  await p.goto(BASE + path, 1200)
  await settle(p)
  p.fake = fake
  return p
}

async function shoot(p, name, { width, full = true, steps = false } = {}) {
  // Page dont les sections s'animent à l'écran (landing) : une capture par écran, comme un visiteur
  if (steps) {
    const total = await p.eval('document.documentElement.scrollHeight')
    const vh = HEIGHT(width)
    for (let i = 0, y = 0; y < total && i < 10; i++, y += vh) {
      await p.eval(`scrollTo(0, ${y})`); await sleep(900); await settle(p)
      await p.shot(`${OUT}/${name}-${String.fromCharCode(97 + i)}.png`)
    }
    await p.eval('scrollTo(0, 0)')
    return
  }
  // Sections qui apparaissent au défilement : on parcourt la page avant la capture
  if (full) {
    await p.eval(`(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)) } scrollTo(0, 0) })()`)
    await settle(p)
  }
  const h = full ? Math.min(await p.eval('Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)'), 5000) : HEIGHT(width)
  await p.shot(`${OUT}/${name}.png`, { fullPage: full, clip: { x: 0, y: 0, width, height: h, scale: 1 } })
}

async function audit(p, name, width) {
  const over = await p.overflowX()
  if (over > 0) report.overflow.push(`${name} : ${over} px`)
  if (p.errors.length) report.errors.push(`${name} : ${[...new Set(p.errors)].join(' | ').slice(0, 400)}`)
  p.fake.unknown.forEach((u) => report.unknown.add(u))
  if (width === 1280 || width === 390) {
    const c = await p.eval(CONTRAST)
    if (c.length) report.contrast.push(`${name} : ` + c.slice(0, 8).map((x) => `« ${x.text} » ${x.ratio} (<${x.min}, ${x.tag}.${x.cls})`).join(' ; '))
  }
  if (width === 390 || width === 320) {
    const t = await p.eval(TARGETS)
    if (t.length) report.targets.push(`${name} : ` + t.slice(0, 10).map((x) => `${x.t} ${x.w}×${x.h}`).join(' ; '))
  }
}

const profTheme = (theme) => ({ 'clario-theme-prof': theme, [`clario_phase_${S1}`]: 'cours' })
const studentTheme = (theme) => ({ 'clario-theme-etudiant': theme, clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]) })

const PAGES = [
  { name: 'landing', path: '/', themes: ['light'], steps: true },
  { name: 'connexion', path: '/prof/connexion', themes: ['light'] },
  { name: 'confidentialite', path: '/confidentialite', themes: ['light'] },
  { name: 'qr-imprimable', path: `/prof/qr?code=ALG7Q2&titre=${encodeURIComponent('Algèbre linéaire — L1')}`, themes: ['light'] },
  { name: 'mes-salles', path: '/prof', user: PROF, storage: profTheme, themes: ['light', 'dark'] },
  { name: 'salle', path: `/prof/salles/${R1}`, user: PROF, storage: profTheme, themes: ['light', 'dark'] },
  { name: 'seance', path: `/prof/salles/${R1}/seance`, user: PROF, storage: profTheme, themes: ['light', 'dark'] },
  { name: 'etudiant-salle', path: '/s/ALG7Q2', user: STUDENT, storage: studentTheme, themes: ['light', 'dark'] },
  { name: 'etudiant-cours', path: '/cours', user: STUDENT, storage: studentTheme, themes: ['light', 'dark'] },
]

for (const pg of PAGES) {
  for (const theme of pg.themes) {
    for (const width of WIDTHS) {
      const name = `${pg.name}-${theme === 'dark' ? 'sombre' : 'clair'}-${width}`
      const p = await open(pg.path, { width, user: pg.user, storage: pg.storage?.(theme) ?? {} })
      await audit(p, name, width)
      await shoot(p, name, { width, steps: pg.steps })
      await p.close()
    }
  }
  console.log('✓', pg.name)
}

// --- États particuliers -----------------------------------------------------------------------
// Séance au moment du QR projeté (phase « accueil »)
for (const width of [1440, 390]) {
  for (const theme of ['light', 'dark']) {
    const name = `seance-qr-${theme === 'dark' ? 'sombre' : 'clair'}-${width}`
    const p = await open(`/prof/salles/${R1}/seance`, { width, user: PROF, storage: { 'clario-theme-prof': theme } })
    await audit(p, name, width); await shoot(p, name, { width, full: false }); await p.close()
  }
}
// Menus ouverts (prof : Apparence dans le menu du compte ; étudiant : bouton thème)
for (const width of [1280, 390]) {
  for (const theme of ['light', 'dark']) {
    const t = theme === 'dark' ? 'sombre' : 'clair'
    let p = await open('/prof', { width, user: PROF, storage: profTheme(theme) })
    await p.click('.menu-button', 300); await settle(p); await audit(p, `menu-prof-${t}-${width}`, width); await shoot(p, `menu-prof-${t}-${width}`, { width, full: false }); await p.close()
    p = await open('/s/ALG7Q2', { width, user: STUDENT, storage: studentTheme(theme) })
    await p.click('.menu-button', 300); await settle(p); await audit(p, `menu-etudiant-${t}-${width}`, width); await shoot(p, `menu-etudiant-${t}-${width}`, { width, full: false }); await p.close()
  }
}
// Écran de chargement (HTML seul, avant le JavaScript)
{
  const p = await browser.page({ width: 390, height: 844, mobile: true })
  await p.send('Emulation.setScriptExecutionDisabled', { value: true })
  await p.goto(BASE + '/prof', 800)
  await p.shot(`${OUT}/chargement-390.png`); await p.close()
}

// --- Vérifications du thème -------------------------------------------------------------------
const check = (ok, text) => report.checks.push(`${ok ? '✓' : '✗'} ${text}`)
{
  // Pas d'éclair : le thème sombre est posé avant le premier rendu (DOMContentLoaded, avant React)
  let p = await open('/prof', { user: PROF, storage: profTheme('dark') })
  let first = await p.eval('window.__first')
  check(first?.theme === 'dark' && first?.boot, `Prof sombre posé avant React (thème au 1er rendu : ${first?.theme}, --bg ${first?.bg})`)
  await p.close()
  p = await open('/s/ALG7Q2', { user: STUDENT, storage: studentTheme('dark') })
  first = await p.eval('window.__first')
  check(first?.theme === 'dark', `Étudiant sombre posé avant React (${first?.theme})`)
  await p.close()
  // Auto suit le système
  p = await open('/prof', { user: PROF, storage: profTheme('auto'), colorScheme: 'dark' })
  first = await p.eval('window.__first')
  check(first?.theme === 'dark', `Auto + système sombre → sombre dès le 1er rendu (${first?.theme})`)
  await p.close()
  // Accueil toujours clair, même si le prof a choisi sombre
  p = await open('/', { storage: profTheme('dark') })
  check(await p.eval('document.documentElement.dataset.theme') === 'light', 'Accueil reste clair avec un prof en sombre')
  await p.close()
  // Choix dans le menu, gardé après rechargement, indépendant entre prof et étudiant
  p = await open('/prof', { user: PROF, storage: profTheme('light') })
  await p.click('.menu-button', 400)
  await p.eval(`[...document.querySelectorAll('.look button')].find((b) => /sombre/i.test(b.textContent)).click()`)
  await sleep(300)
  const afterClick = await p.eval('[document.documentElement.dataset.theme, localStorage.getItem("clario-theme-prof"), document.querySelector(\'meta[name="theme-color"]\').content]')
  await p.goto(BASE + '/prof', 1500)
  const afterReload = await p.eval('window.__first?.theme')
  await p.goto(BASE + '/s/ALG7Q2', 1500)
  const studentSide = await p.eval('document.documentElement.dataset.theme')
  check(afterClick[0] === 'dark' && afterClick[1] === 'dark' && afterReload === 'dark',
    `Menu prof → Sombre : ${afterClick.join(', ')} ; après rechargement : ${afterReload}`)
  check(studentSide === 'light', `Côté étudiant non touché par le choix du prof (${studentSide})`)
  await p.close()
  // Animations réduites : aucune animation CSS qui dure
  p = await open('/', { reducedMotion: true })
  const moving = await p.eval(`[...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.02 && s.animationIterationCount !== '0' }).map((e) => e.className.baseVal ?? e.className).slice(0, 6)`)
  check(moving.length === 0, `Animations réduites sur l'accueil (${moving.length ? moving.join(', ') : 'aucune animation'})`)
  await p.close()
}

await browser.close()
const lines = [
  `# Lot 1 — vérifications (${new Date().toISOString().slice(0, 16)})`, '',
  '## Thème', ...report.checks, '',
  `## Défilement horizontal (${report.overflow.length})`, ...report.overflow, '',
  `## Erreurs console (${report.errors.length})`, ...report.errors, '',
  `## Contraste insuffisant (${report.contrast.length} écrans)`, ...report.contrast, '',
  `## Cibles < 44 px au téléphone (${report.targets.length} écrans)`, ...report.targets, '',
  `## Requêtes non simulées`, ...report.unknown,
]
writeFileSync(`${OUT}/rapport.md`, lines.join('\n'))
console.log(lines.join('\n'))

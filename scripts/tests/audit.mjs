// Outils communs des tests de la refonte : ouvrir une page avec le faux Supabase, attendre qu'elle
// soit stable, capturer, mesurer (débordement, erreurs console, contraste, cibles tactiles).
//   const a = await createAudit({ out: 'docs/audit-ux/v3/lot2' })
//   const p = await a.open('/prof', { width: 390, user: PROF, storage: {...} })
//   await a.audit(p, 'mes-salles-390', 390); await a.shoot(p, 'mes-salles-390', { width: 390 })
//   a.check(ok, 'texte') ; a.writeReport('Lot 2') ; await a.close()
// Règle : jamais de capture ni de mesure pendant une animation (un texte à moitié transparent
// passerait inaperçu). settle() attend la fin des chargements et des animations, puis termine
// celles qui restent ; le contraste compte l'opacité réelle du texte.
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
import { AUTH_KEY, REALTIME_STUB, STUDENT, defaultState, fakeSupabase, sessionFor } from './fake-supabase.mjs'

export const WIDTHS = [1440, 1280, 1024, 768, 390, 360, 320]
export const HEIGHT = (w) => (w <= 390 ? 844 : w <= 768 ? 1024 : 900)

// Contraste du texte visible (WCAG : 4,5 ; 3 pour le grand texte). Couleurs composées avec la
// transparence ; l'opacité des parents est appliquée au texte (rien n'est ignoré).
export const CONTRAST = `(() => {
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
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    if (el.closest('[aria-hidden=true],[disabled],[inert],svg,.sr-only,option')) continue
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue
    let op = 1, layers = [], unknown = false, done = false
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e); op *= Number(s.opacity)
      if (done) continue
      if (s.backgroundImage !== 'none') { unknown = true; done = true; continue }
      const bg = parse(s.backgroundColor); if (!bg) { unknown = true; done = true; continue }
      if (bg[3] > 0) layers.push(bg)
      if (bg[3] >= 1) done = true
    }
    if (unknown || op < 0.02) continue
    let bg = [255, 255, 255, 1]
    for (const l of layers.reverse()) bg = over(l, bg)
    const fg0 = parse(cs.color); if (!fg0) continue
    const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg)
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700
    const min = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
    if (ratio < min) out.push({ text: el.textContent.trim().slice(0, 50), ratio: Math.round(ratio * 100) / 100, min, op: Math.round(op * 100) / 100, cls: (el.className?.baseVal ?? el.className ?? '').toString().slice(0, 40), tag: el.tagName.toLowerCase() })
  }
  return out
})()`

// Texte coupé par un bord (parent qui rogne) : repère les cartes en partie hors de leur liste.
export const CLIPPED = `(() => {
  const out = []
  for (const el of document.querySelectorAll('.theme-card, .wall-item, .pf-room, .card, .tile, .surface')) {
    const r = el.getBoundingClientRect(); if (!r.width) continue
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.overflowX === 'visible' && s.overflow === 'visible') continue
      const q = p.getBoundingClientRect()
      if (r.left < q.left - 1 || r.right > q.right + 1) out.push((el.className + '').slice(0, 40) + ' dépasse ' + (p.className + '').slice(0, 30))
      break
    }
  }
  return out
})()`

// Cibles tactiles trop petites (téléphone) : boutons, liens hors texte, champs, onglets.
export const TARGETS = `(() => [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=tab], summary')]
  .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('p, li > span, .legal, footer p, [inert]') && !e.matches('.pf-room-link, .card-link') })
  .map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), cls: String(e.className).slice(0, 30) } })
  .filter((x) => Math.min(x.w, x.h) < 44))()`

export async function createAudit({ out, base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173' }) {
  mkdirSync(out, { recursive: true })
  const browser = await launch()
  const report = { overflow: [], errors: [], contrast: [], clipped: [], targets: [], checks: [], unknown: new Set() }

  /**
   * Page stable : plus de requête depuis 500 ms, DOM immobile depuis 600 ms, aucune animation
   * finie en cours (au plus 10 s). Puis les animations finies restantes sont terminées.
   */
  async function settle(p) {
    const t0 = Date.now()
    while (Date.now() - t0 < 10000) {
      const s = await p.eval(`({ quiet: Date.now() - (window.__lastMutation ?? 0), busy: document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity).length })`)
      const net = Date.now() - (p.lastRequest ?? 0)
      if (s.quiet > 600 && !s.busy && net > 500) break
      await sleep(150)
    }
    await p.eval(`document.getAnimations().forEach((a) => { if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish() } catch {} })`)
    await sleep(100)
  }

  /** Ouvre une page avec un état de départ (session, stockage) et le faux Supabase. */
  async function open(path, { width = 1280, height, scale, user = null, storage = {}, colorScheme, reducedMotion, state, fake: given } = {}) {
    const fake = given ?? fakeSupabase(state ?? defaultState(), { user: user ?? STUDENT })
    let p
    const onRequest = (req) => { if (p) p.lastRequest = Date.now(); return fake.onRequest(req) }
    p = await browser.page({ width, height: height ?? HEIGHT(width), scale, mobile: width <= 768, colorScheme, reducedMotion, onRequest })
    const init = { ...(user ? { [AUTH_KEY]: JSON.stringify(sessionFor(user)) } : {}), ...storage }
    await p.addInitScript(`if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
      for (const [k, v] of Object.entries(${JSON.stringify(init)})) localStorage.setItem(k, v) }
      window.__first = null; document.addEventListener('DOMContentLoaded', () => { window.__first = { theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), boot: !!document.querySelector('.boot') } })
      window.__lastMutation = Date.now(); new MutationObserver(() => { window.__lastMutation = Date.now() }).observe(document, { childList: true, subtree: true, characterData: true })`)
    await p.addInitScript(REALTIME_STUB)
    p.lastRequest = Date.now()
    await p.goto(base + path, 800)
    await settle(p)
    p.fake = fake
    p.settle = () => settle(p)
    return p
  }

  /**
   * Capture fidèle à l'écran : jamais « captureBeyondViewport » (Chrome y repeint les animations
   * dans leur état de départ) ni fenêtre agrandie (les tailles en vh seraient faussées).
   * Page plus haute que l'écran : une capture par écran, nom-a.png, nom-b.png… (au plus 8).
   */
  async function shoot(p, name, { width, full = true } = {}) {
    const vh = HEIGHT(width)
    const total = full ? await p.eval('document.documentElement.scrollHeight') : vh
    if (total <= vh + 4) {
      await settle(p)
      await p.shot(`${out}/${name}.png`)
      return
    }
    for (let i = 0, y = 0; y < total - 4 && i < 8; i++, y += vh) {
      await p.eval(`scrollTo(0, ${y})`); await sleep(400); await settle(p)
      await p.shot(`${out}/${name}-${String.fromCharCode(97 + i)}.png`)
    }
    await p.eval('scrollTo(0, 0)')
  }

  async function audit(p, name, width, { contrast = width === 1280 || width === 390, ignore = null } = {}) {
    await settle(p)
    const over = await p.overflowX()
    if (over > 0) report.overflow.push(`${name} : ${over} px`)
    if (ignore) p.errors.splice(0, p.errors.length, ...p.errors.filter((x) => !ignore.test(x)))
    if (p.errors.length) report.errors.push(`${name} : ${[...new Set(p.errors)].join(' | ').slice(0, 400)}`)
    p.fake.unknown.forEach((u) => report.unknown.add(u))
    const clip = await p.eval(CLIPPED)
    if (clip.length) report.clipped.push(`${name} : ${clip.slice(0, 5).join(' ; ')}`)
    if (contrast) {
      const c = await p.eval(CONTRAST)
      if (c.length) report.contrast.push(`${name} : ` + c.slice(0, 8).map((x) => `« ${x.text} » ${x.ratio} (<${x.min}${x.op < 1 ? `, opacité ${x.op}` : ''}, ${x.tag}.${x.cls})`).join(' ; '))
    }
    if (width <= 390) {
      const t = await p.eval(TARGETS)
      if (t.length) report.targets.push(`${name} : ` + t.slice(0, 10).map((x) => `${x.t} ${x.w}×${x.h}`).join(' ; '))
    }
  }

  /** Vrai clic (geste de l'utilisateur, comme un doigt) au centre de l'élément. */
  async function tap(p, selector, wait = 400) {
    const r = await p.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
    if (!r) throw new Error(`introuvable : ${selector}`)
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 })
    await new Promise((res) => setTimeout(res, wait))
  }

  const check = (ok, text) => report.checks.push(`${ok ? '✓' : '✗'} ${text}`)

  function writeReport(title) {
    const lines = [
      `# ${title} — vérifications (${new Date().toISOString().slice(0, 16)})`, '',
      '## Contrôles', ...report.checks, '',
      `## Défilement horizontal (${report.overflow.length})`, ...report.overflow, '',
      `## Erreurs console (${report.errors.length})`, ...report.errors, '',
      `## Cartes rognées par leur conteneur (${report.clipped.length})`, ...report.clipped, '',
      `## Contraste insuffisant (${report.contrast.length} écrans)`, ...report.contrast, '',
      `## Cibles < 44 px au téléphone (${report.targets.length} écrans)`, ...report.targets, '',
      '## Requêtes non simulées', ...report.unknown,
    ]
    writeFileSync(`${out}/rapport.md`, lines.join('\n'))
    return lines.join('\n')
  }

  return { browser, open, shoot, audit, settle, check, tap, report, writeReport, close: () => browser.close() }
}

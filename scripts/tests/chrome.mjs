// Pilote Chrome minimal (DevTools Protocol), sans dépendance : captures, clics, mesures.
// Utilisé par les tests de la refonte et par scripts/brand-icons.mjs.
//   const b = await launch(); const p = await b.page({ width: 390, height: 844, mobile: true })
//   await p.goto(url); await p.shot('x.png'); await b.close()
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function launch({ port = 9300 + Math.floor(Math.random() * 500) } = {}) {
  const exe = CANDIDATES.find((p) => existsSync(p))
  if (!exe) throw new Error('Chrome introuvable (variable CHROME_PATH)')
  const profile = mkdtempSync(join(tmpdir(), 'clario-chrome-'))
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' })
  let ver
  for (let i = 0; i < 80 && !ver; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() } catch { await sleep(150) }
  }
  if (!ver) throw new Error('Chrome ne répond pas')
  const ws = new WebSocket(ver.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r))
  let id = 0
  const pending = new Map()
  const listeners = new Set()
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } else listeners.forEach((f) => f(m))
  })
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const i = ++id
    pending.set(i, (m) => (m.error ? rej(new Error(`${method} : ${m.error.message}`)) : res(m.result)))
    ws.send(JSON.stringify({ id: i, method, params, sessionId }))
  })

  async function page({ width = 1280, height = 800, mobile = false, scale = 1, colorScheme, reducedMotion, onRequest } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true })
    const errors = []
    const onMsg = async (m) => {
      if (m.sessionId !== s) return
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '))
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`)
      // Requêtes interceptées : réponse inventée (aucun appel au vrai serveur)
      if (m.method === 'Fetch.requestPaused' && onRequest) {
        const r = m.params
        let out
        try { out = await onRequest(r.request) } catch (e) { out = { status: 500, body: { message: String(e) } } }
        if (!out) return send('Fetch.continueRequest', { requestId: r.requestId }, s).catch(() => {})
        const body = typeof out.body === 'string' ? out.body : JSON.stringify(out.body ?? null)
        const headers = Object.entries({ 'content-type': 'application/json', 'access-control-allow-origin': '*', ...(out.headers ?? {}) })
          .map(([name, value]) => ({ name, value: String(value) }))
        send('Fetch.fulfillRequest', { requestId: r.requestId, responseCode: out.status ?? 200, responseHeaders: headers,
          body: Buffer.from(body).toString('base64') }, s).catch(() => {})
      }
    }
    listeners.add(onMsg)
    await send('Runtime.enable', {}, s)
    await send('Log.enable', {}, s)
    await send('Page.enable', {}, s)
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile }, s)
    if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, s)
    const features = []
    if (colorScheme) features.push({ name: 'prefers-color-scheme', value: colorScheme })
    if (reducedMotion) features.push({ name: 'prefers-reduced-motion', value: 'reduce' })
    if (features.length) await send('Emulation.setEmulatedMedia', { features }, s)
    if (onRequest) await send('Fetch.enable', { patterns: [{ urlPattern: '*supabase.co*' }] }, s)

    const evaluate = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, s)
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result?.value
    }
    return {
      errors,
      send: (method, params) => send(method, params, s),
      eval: evaluate,
      /** Événements du navigateur pour cette page (ex. Page.screencastFrame) ; renvoie le désabonnement. */
      onEvent(fn) { const h = (m) => { if (m.sessionId === s && m.method) fn(m) }; listeners.add(h); return () => listeners.delete(h) },
      async goto(url, wait = 1500) { await send('Page.navigate', { url }, s); await sleep(wait) },
      async addInitScript(source) { await send('Page.addScriptToEvaluateOnNewDocument', { source }, s) },
      async click(selector, wait = 400) {
        const ok = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.click();return true})()`)
        if (!ok) throw new Error(`introuvable : ${selector}`)
        await sleep(wait)
      },
      /** Défilement horizontal de la page (largeur en trop, en px ; 0 = rien ne déborde). */
      overflowX: () => evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'),
      async shot(path, { format = 'png', quality, omitBackground = false, fullPage = false, clip } = {}) {
        if (omitBackground) await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, s)
        const r = await send('Page.captureScreenshot', { format, quality, captureBeyondViewport: fullPage, clip }, s)
        if (omitBackground) await send('Emulation.setDefaultBackgroundColorOverride', {}, s)
        writeFileSync(path, Buffer.from(r.data, 'base64'))
      },
      async close() { listeners.delete(onMsg); await send('Target.closeTarget', { targetId }) },
    }
  }

  return {
    page,
    async close() {
      ws.close()
      proc.kill()
      await sleep(300)
      try { rmSync(profile, { recursive: true, force: true }) } catch { /* Chrome garde parfois un fichier ouvert */ }
    },
  }
}

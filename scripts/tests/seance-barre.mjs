// Écran de séance : « Plein écran » et « Terminer » dans la barre (plus dans le menu), barre du bas
// au téléphone, et sous-menus d'« Actions de séance » au survol, au clavier et au toucher.
//   npm.cmd run dev, puis : node scripts/tests/seance-barre.mjs [http://localhost:5173]
// Supabase est simulé : aucune requête réelle.
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, S1, defaultState, pausedState } from './fake-supabase.mjs'

const OUT = 'docs/audit-ux/v3/seance-barre'
const a = await createAudit({ out: OUT })
const { open, audit, check } = a
const SEANCE = `/prof/salles/${R1}/seance`
const storage = (theme) => ({ 'clario-theme-prof': theme, [`clario_phase_${S1}`]: 'cours' })
const T = (theme) => (theme === 'dark' ? 'sombre' : 'clair')

async function ready(p) {
  for (let t = 0; t < 60000 && !(await p.eval(`!!document.querySelector('.pv-actions-btn')`)); t += 300) await sleep(300)
  await p.settle()
}
const rect = (p, sel) => p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2, shown: s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0, text: e.innerText.replace(/\\s+/g, ' ').trim(), fits: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1 } })()`)
const mouse = async (p, x, y, wait = 0) => { await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); if (wait) await sleep(wait) }
const click = async (p, sel, wait = 500) => {
  const r = await rect(p, sel); if (!r) throw new Error(`introuvable : ${sel}`)
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: r.cx, y: r.cy, button: 'left', clickCount: 1 })
  await sleep(wait)
}
const key = async (p, k, code, vk, wait = 250) => {
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(k === 'Enter' ? { text: '\r' } : {}) })
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk })
  await sleep(wait)
}
const menuText = (p) => p.eval(`document.getElementById('pv-actions-menu')?.innerText ?? ''`)
const isOpen = (p, id) => p.eval(`!!document.getElementById(${JSON.stringify(id)})`)
const dialogButtons = (p) => p.eval(`[...document.querySelectorAll('dialog[open] .pv-leave-actions button')].map((b) => b.innerText.split('\\n')[0].trim())`)

// ---------- 1. Ordinateur : boutons de la barre, menu sans doublon, confirmation, plein écran ----------
for (const [width, theme] of [[1440, 'light'], [1280, 'light'], [1280, 'dark'], [1024, 'light'], [768, 'light']]) {
  const name = `${T(theme)}-${width}`
  const p = await open(SEANCE, { width, user: PROF, storage: storage(theme), state: defaultState() })
  await ready(p)
  const act = await rect(p, '.pv-actions-btn'), full = await rect(p, '.pv-full-btn'), end = await rect(p, '.pv-end-btn')
  check(full?.shown && end?.shown && Math.abs(full.cy - act.cy) < 4 && Math.abs(end.cy - act.cy) < 4 && full.x >= act.r && end.x >= full.r,
    `[${name}] « ${full?.text || 'Plein écran (icône)'} » et « ${end?.text} » sur la même ligne, à droite de « Actions de séance »`)
  const endStyle = await p.eval(`(() => { const s = getComputedStyle(document.querySelector('.pv-end-btn')); return { c: s.color, b: s.borderTopColor, bg: s.backgroundColor } })()`)
  check(endStyle.c === endStyle.b && endStyle.bg !== endStyle.c, `[${name}] « Terminer » : contour et texte rouges, fond neutre (${endStyle.c})`)
  await audit(p, `${name}-barre`, width, { contrast: width === 1280 })
  await p.shot(`${OUT}/${name}-barre.png`)
  await click(p, '.pv-actions-btn', 600)
  const m = await menuText(p)
  check(!/Plein écran|Terminer/.test(m) && /Mettre en pause/.test(m), `[${name}] le menu n'a plus « Plein écran » ni « Terminer » (garde la pause)`)
  await key(p, 'Escape', 'Escape', 27, 400)

  if (width === 1280) {
    await click(p, '.pv-end-btn', 700)
    const b = await dialogButtons(p)
    const title = await p.eval(`document.querySelector('dialog[open] h2, dialog[open] [id="pv-end-title"]')?.innerText ?? ''`)
    check(/Terminer la séance/.test(title) && b.join('|') === 'Mettre en pause plutôt|Terminer la séance|Annuler', `[${name}] « Terminer » → « ${title} » : ${b.join(' / ')}`)
    await audit(p, `${name}-terminer`, width, { contrast: true })
    await p.shot(`${OUT}/${name}-terminer.png`)
    await click(p, 'dialog[open] .btn.flat', 500)
    check(!(await p.eval(`!!document.querySelector('dialog[open]')`)) && /\/seance$/.test(await p.eval('location.pathname')), `[${name}] « Annuler » : la séance continue`)

    // Plein écran (vrai geste de l'utilisateur), puis sortie par le même bouton
    await click(p, '.pv-full-btn', 900)
    for (let t = 0; t < 3000 && !(await p.eval('!!document.fullscreenElement')); t += 200) await sleep(200)
    const inFull = await p.eval(`({ on: !!document.fullscreenElement, text: document.querySelector('.pv-full-btn')?.innerText.trim() })`)
    const fr = await rect(p, '.pv-full-btn')
    check(inFull.on && inFull.text === 'Quitter le plein écran' && fr.shown, `[${name}] plein écran : bouton visible « ${inFull.text} »`)
    await p.shot(`${OUT}/${name}-plein-ecran.png`)
    await click(p, '.pv-full-btn', 900)
    check(!(await p.eval('!!document.fullscreenElement')) && (await rect(p, '.pv-full-btn')).text === 'Plein écran', `[${name}] « Quitter le plein écran » → retour normal`)

    // Terminer pour de bon → page de la salle
    await click(p, '.pv-end-btn', 700)
    await click(p, 'dialog[open] .btn.danger', 2500)
    check(!/\/seance$/.test(await p.eval('location.pathname')), `[${name}] « Terminer la séance » → page de la salle (${await p.eval('location.pathname')})`)
  }
  await p.close()
}

// Séance en pause : pas de « Mettre en pause plutôt »
{
  const p = await open(SEANCE, { width: 1280, user: PROF, storage: storage('light'), state: pausedState() })
  await ready(p)
  await click(p, '.pv-end-btn', 700)
  const b = await dialogButtons(p)
  check(b.join('|') === 'Terminer la séance|Annuler', `[en pause] « Terminer » : ${b.join(' / ')}`)
  await p.close()
}

// ---------- 2. Téléphone : pas de plein écran, « Terminer » dans la barre du bas ----------
for (const [width, height] of [[390, 844], [360, 640], [320, 568]]) {
  for (const theme of ['light', 'dark']) {
    const name = `${T(theme)}-${width}`
    const p = await open(SEANCE, { width, height, user: PROF, storage: storage(theme), state: defaultState() })
    await ready(p)
    const full = await rect(p, '.pv-full-btn'), act = await rect(p, '.pv-actions-btn'), end = await rect(p, '.pv-end-btn'), ai = await rect(p, '.pv-analyze')
    check(!full?.shown, `[${name}] pas de « Plein écran »`)
    const sameBar = [act, end, ai].every((r) => Math.abs(r.b - act.b) < 2 && r.h >= 44)
    const noOverlap = act.r <= end.x && end.r <= ai.x && ai.r <= width && act.x >= 0
    check(sameBar && noOverlap, `[${name}] barre du bas : « ${act.text} » ${Math.round(act.w)} px | « ${end.text} » ${Math.round(end.w)} px | « ${ai.text} » ${Math.round(ai.w)} px, sans chevauchement`)
    check(ai.fits && end.fits, `[${name}] textes de la barre entiers (« Analyser avec l’IA » ${ai.fits ? 'tient' : 'COUPÉ'})`)
    await audit(p, `${name}-barre`, width, { contrast: true })
    await p.shot(`${OUT}/${name}-barre.png`, { full: false })
    // Le menu (feuille du bas) n'a plus ces deux actions ; ouverture au toucher
    await p.eval(`document.querySelector('.pv-actions-btn').click()`); await sleep(500)
    check(!/Plein écran|Terminer/.test(await menuText(p)), `[${name}] feuille « Actions » sans « Plein écran » ni « Terminer »`)
    if (width === 390 && theme === 'light') {
      await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
      await p.eval(`document.querySelector('[aria-controls="pv-am-sound"]').scrollIntoView({ block: 'center' })`); await sleep(300)
      const tapAt = async () => { // la ligne bouge quand le sous-menu s'ouvre : on la remesure
        const row = await rect(p, '[aria-controls="pv-am-sound"]')
        await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: row.cx, y: row.cy }] })
        await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500)
      }
      await tapAt()
      const opened = await isOpen(p, 'pv-am-sound')
      await tapAt()
      check(opened && !(await isOpen(p, 'pv-am-sound')), '[toucher] « Son » : un toucher ouvre, un second ferme')
    }
    await p.close()
    // Bouton « Terminer » du téléphone → même confirmation
    if (width === 390 && theme === 'light') {
      const q = await open(SEANCE, { width, height, user: PROF, storage: storage(theme), state: defaultState() })
      await ready(q)
      await q.eval(`document.querySelector('.pv-end-btn').click()`); await sleep(700)
      check((await dialogButtons(q)).length === 3, `[${name}] « Terminer » → confirmation (${(await dialogButtons(q)).join(' / ')})`)
      await q.shot(`${OUT}/${name}-terminer.png`, { full: false })
      await q.close()
    }
  }
}

// ---------- 3. Sous-menus au survol (souris), au clavier ----------
{
  const p = await open(SEANCE, { width: 1280, user: PROF, storage: storage('light'), state: defaultState() })
  await ready(p)
  await click(p, '.pv-actions-btn', 600)
  const son = await rect(p, '[aria-controls="pv-am-sound"]')
  await mouse(p, son.cx, son.cy, 60)
  const early = await isOpen(p, 'pv-am-sound')
  await sleep(300)
  check(!early && await isOpen(p, 'pv-am-sound'), `[survol] « Son » : fermé à 60 ms, ouvert après ~150 ms`)
  const panel = await rect(p, '#pv-am-sound')
  // Traverse l'espace entre la ligne et le sous-menu, puis reste dessus
  await mouse(p, son.r + 6, son.cy, 40); await mouse(p, panel.cx, panel.y + 20, 700)
  check(await isOpen(p, 'pv-am-sound'), '[survol] la souris passe de la ligne au sous-menu : il reste ouvert')
  await p.shot(`${OUT}/survol-son.png`)
  // Autre ligne : l'autre sous-menu s'ouvre, le premier se ferme
  const look = await rect(p, '[aria-controls="pv-am-look"]')
  await mouse(p, look.cx, look.cy, 600)
  check(await isOpen(p, 'pv-am-look') && !(await isOpen(p, 'pv-am-sound')), '[survol] « Apparence » s\'ouvre, « Son » se ferme')
  // La souris sort du menu : le sous-menu se ferme, le menu reste
  await mouse(p, 40, 860, 700)
  check(!(await isOpen(p, 'pv-am-look')) && await isOpen(p, 'pv-actions-menu'), '[survol] souris hors du menu : sous-menu fermé, menu ouvert')
  // Sous-menu imbriqué (Réactions → Réactions proposées)
  const rx = await rect(p, '[aria-controls="pv-am-reactions"]')
  await mouse(p, rx.cx, rx.cy, 400)
  const ch = await rect(p, '[aria-controls="pv-am-choices"]')
  await mouse(p, rx.r + 6, rx.cy, 30); await mouse(p, ch.cx, ch.cy, 500)
  check(await isOpen(p, 'pv-am-reactions') && await isOpen(p, 'pv-am-choices'), '[survol] « Réactions » puis « Réactions proposées » (imbriqué)')
  await p.shot(`${OUT}/survol-reactions.png`)
  // Sujet du jour : la saisie n'est pas perdue quand la souris s'éloigne
  await mouse(p, 40, 860, 600)
  const topic = await rect(p, '[aria-controls="pv-am-topic"]')
  await mouse(p, topic.cx, topic.cy, 400)
  await p.eval(`(() => { const i = document.getElementById('pv-am-topic-in'); i.focus(); i.select() })()`)
  await p.send('Input.insertText', { text: 'Récursivité' })
  await mouse(p, 40, 860, 700)
  check(await isOpen(p, 'pv-am-topic') && (await p.eval(`document.getElementById('pv-am-topic-in')?.value`)) === 'Récursivité', '[survol] « Sujet du jour » en cours de saisie : reste ouvert quand la souris s\'éloigne')
  await key(p, 'Escape', 'Escape', 27, 300)
  check(!(await isOpen(p, 'pv-am-topic')) && await isOpen(p, 'pv-actions-menu'), '[clavier] Échap dans « Sujet du jour » : ferme le sous-menu seulement')

  // Clavier : flèche droite ouvre (focus dedans), flèche gauche ferme (focus sur la ligne), Échap ferme
  await p.eval(`document.querySelector('[aria-controls="pv-am-look"]').focus()`)
  await key(p, 'ArrowRight', 'ArrowRight', 39, 300)
  const inside = await p.eval(`!!document.getElementById('pv-am-look')?.contains(document.activeElement)`)
  check(await isOpen(p, 'pv-am-look') && inside, '[clavier] flèche droite : « Apparence » s\'ouvre, le focus y entre')
  await key(p, 'ArrowLeft', 'ArrowLeft', 37, 300)
  const back = await p.eval(`document.activeElement?.getAttribute('aria-controls')`)
  check(!(await isOpen(p, 'pv-am-look')) && back === 'pv-am-look', '[clavier] flèche gauche : fermé, focus revenu sur la ligne')
  await key(p, 'ArrowRight', 'ArrowRight', 39, 300)
  await key(p, 'Escape', 'Escape', 27, 300)
  check(!(await isOpen(p, 'pv-am-look')) && await isOpen(p, 'pv-actions-menu'), '[clavier] Échap : ferme le sous-menu, le menu reste')
  await key(p, 'Escape', 'Escape', 27, 300)
  check(!(await isOpen(p, 'pv-actions-menu')), '[clavier] Échap encore : ferme le menu')
  // Entrée sur une ligne : ouvre / ferme comme avant
  await click(p, '.pv-actions-btn', 500)
  await p.eval(`document.querySelector('[aria-controls="pv-am-sound"]').focus()`)
  await key(p, 'Enter', 'Enter', 13, 300)
  const byEnter = await isOpen(p, 'pv-am-sound')
  await p.eval(`document.querySelector('[aria-controls="pv-am-sound"]').focus()`)
  await key(p, 'Enter', 'Enter', 13, 300)
  check(byEnter && !(await isOpen(p, 'pv-am-sound')), '[clavier] Entrée : ouvre puis ferme « Son »')
  if (p.errors.length) check(false, `Erreurs console : ${[...new Set(p.errors)].join(' | ')}`)
  await p.close()
}

await a.close()
const report = a.writeReport('Barre de séance et sous-menus')
console.log(report)

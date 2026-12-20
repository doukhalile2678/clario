// Lot 5 (refonte v3) : landing — captures et contrôles.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/lot5.mjs [http://localhost:5173] [--quick]
// Vérifie : défilement horizontal, erreurs console, contraste (animations terminées), cibles tactiles ;
// titre immobile quand le mot change et mot toujours dans sa colonne ; animations réduites ; liens ;
// menu ☰ ; code étudiant (messages, vrai parcours, lien collé) ; « Créer ma salle » → QR en 1 champ + 1 clic ;
// redirections (prof → Mes salles, étudiant → sa salle, /?code= → la salle) ; images (taille, chargement).
// Sous 600 px, c'est la version téléphone (vérifiée en détail par landing-tel.mjs).
import { sleep } from './chrome.mjs'
import { createAudit, WIDTHS as ALL, HEIGHT } from './audit.mjs'
import { PROF, STUDENT, R1 } from './fake-supabase.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const WIDTHS = process.argv.includes('--quick') ? [1280, 390] : ALL
const OUT = 'docs/audit-ux/v3/lot5'
const a = await createAudit({ out: OUT, base: BASE })
const { open, shoot, audit, check, tap } = a

const waitFor = async (p, expr, ms = 8000) => {
  for (let t = 0; t < ms; t += 150) { if (await p.eval(expr)) return true; await sleep(150) }
  return false
}
/** Fait défiler toute la page pour que chaque bloc apparaisse, puis revient en haut. */
async function revealAll(p, width) {
  await waitFor(p, `!!document.querySelector('.lp [data-rv]')`, 20000)   // démarrage à froid de Vite
  const vh = HEIGHT(width)
  const total = await p.eval('document.documentElement.scrollHeight')
  for (let y = 0; y < total; y += Math.round(vh * 0.6)) { await p.eval(`scrollTo(0, ${y})`); await sleep(160) }
  // La hauteur peut changer pendant le défilement (images) : chaque bloc encore caché est amené à l'écran
  const left = await p.eval(`[...document.querySelectorAll('[data-rv]:not(.in)')].length`)
  for (let i = 0; i < left; i++) { await p.eval(`document.querySelector('[data-rv]:not(.in)')?.scrollIntoView({ block: 'center' })`); await sleep(400) }
  await p.eval('scrollTo(0, 0)'); await sleep(300)
  await p.settle()
}
/** Valeur d'un champ React (comme une saisie). */
const typeInto = (p, id, v) => p.eval(`(() => { const i = document.getElementById(${JSON.stringify(id)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
const text = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? null`)
const path = (p) => p.eval('location.pathname + location.search')

// --- Toutes les largeurs : page entière, toujours claire ---------------------------------------------
for (const scheme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    if (scheme === 'dark' && width !== 1280 && width !== 390) continue
    const name = `landing-${scheme === 'dark' ? 'systeme-sombre' : 'clair'}-${width}`
    const p = await open('/', { width, user: null, colorScheme: scheme })
    await revealAll(p, width)
    const hidden = await p.eval(`[...document.querySelectorAll('[data-rv]')].filter((e) => !e.classList.contains('in')).length`)
    check(hidden === 0, `${name} : tous les blocs apparaissent en faisant défiler (${hidden} restés cachés)`)
    await audit(p, name, width)
    if (scheme === 'dark') check(await p.eval(`document.documentElement.dataset.theme === 'light'`), `${name} : landing claire même si le système est en sombre`)
    // Le mot qui change tient dans la colonne (le plus long compris) et sur une ligne
    const fit = await p.eval(`(() => { const box = document.querySelector('.lp-h1-vis').getBoundingClientRect(), m = document.querySelector('.lp-rot-measure'), rot = document.querySelector('.lp-rot')
      const scale = parseFloat(rot.style.fontSize) || 1
      return { need: Math.round(m.getBoundingClientRect().width * scale), avail: Math.round(box.width), h: Math.round(rot.getBoundingClientRect().height), fs: Math.round(parseFloat(getComputedStyle(rot).fontSize)) } })()`)
    check(fit.need <= fit.avail + 1 && fit.h < fit.fs * 1.4, `${name} : « a une question. » tient dans la colonne (${fit.need} / ${fit.avail} px, ${fit.fs} px)`)
    await shoot(p, name, { width })
    await p.close()
  }
  console.log('✓ landing', scheme)
}

// --- Titre : rien ne bouge quand le mot change ---------------------------------------------------------
for (const width of [1440, 390, 320]) {
  const p = await open('/', { width, user: null })
  const samples = []
  const words = new Set()
  for (let i = 0; i < 12; i++) {
    samples.push(await p.eval(`(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height), Math.round(b.left)] }
      const box = document.querySelector('.lp-h1-vis').getBoundingClientRect()
      const over = [...document.querySelectorAll('.lp-rot-w')].some((w) => w.getBoundingClientRect().right > box.right + 1)
      return { h1: r('.lp-h1-vis'), start: r('.lp-h1-start'), lede: r('.lp-lede, .lpm-lede'), form: r('.lp-create, .lpm-create'), gauge: r('.lp-rot-g'), word: document.querySelector('.lp-rot-w.in, .lp-rot-w:not(.out)')?.textContent, over } })()`))
    words.add(samples.at(-1).word)
    await sleep(900)
  }
  const same = (k) => samples.every((s) => JSON.stringify(s[k]) === JSON.stringify(samples[0][k]))
  check(words.size >= 3, `Titre ${width} px : le mot change (${[...words].join(' / ')})`)
  check(['h1', 'start', 'lede', 'form', 'gauge'].every(same), `Titre ${width} px : rien ne bouge autour du mot (titre, début, texte, champ, jauge immobiles sur ${samples.length} relevés)`)
  check(samples.every((s) => !s.over), `Titre ${width} px : aucun mot ne dépasse de sa colonne`)
  await p.close()
}

// --- Animations réduites ----------------------------------------------------------------------------
for (const width of [1280, 390]) {
  const p = await open('/', { width, user: null, reducedMotion: true })
  const w0 = await text(p, '.lp-rot')
  await sleep(4500)
  const r = await p.eval(`({ running: document.getAnimations().filter((a) => a.playState === 'running').length,
    hidden: [...document.querySelectorAll('[data-rv]')].filter((e) => !e.classList.contains('in')).length,
    motion: document.querySelector('.lp').classList.contains('lp-motion'), hero: document.querySelectorAll('.lp-frames img').length,
    words: document.querySelectorAll('.lp-rot-w').length, placeholder: document.getElementById('lp-matiere').placeholder })`)
  const w1 = await text(p, '.lp-rot')
  check(r.running === 0 && r.hidden === 0 && !r.motion && r.words === 1 && w0 === w1 && r.hero === (width > 600 ? 1 : 0),
    `Animations réduites ${width} px : rien ne bouge (${r.running} animation, mot « ${w1} » fixe, ${r.hidden} bloc caché, ${r.hero} image du prof, exemple « ${r.placeholder} »)`)
  await audit(p, `landing-animations-reduites-${width}`, width)
  await p.shot(`${OUT}/landing-animations-reduites-${width}.png`)
  await p.close()
}

// --- Images : dimensions, chargement au fur et à mesure ------------------------------------------------
{
  const p = await open('/', { width: 1280, user: null })
  const first = await p.eval(`performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/landing/')).map((n) => n.split('/').pop())`)
  check(!first.some((n) => /etudiant-[2-7]|prof-(perdus|ia)/.test(n)), `Images : au chargement, ni les écrans suivants du prof ni ceux de l'étudiant (${first.join(', ')} ; les zooms suivent le chargement différé du navigateur)`)
  const imgs = await p.eval(`[...document.querySelectorAll('.lp img')].map((i) => ({ src: i.getAttribute('src').split('/').pop(), w: i.getAttribute('width'), h: i.getAttribute('height'), lazy: i.loading, webp: /\\.webp$/.test(i.src) }))`)
  check(imgs.length > 0 && imgs.every((i) => i.w && i.h && i.webp), `Images : toutes en WebP avec largeur et hauteur (${imgs.length} images)`)
  const lower = imgs.filter((i) => /zoom|etudiant/.test(i.src))
  check(lower.length > 0 && lower.every((i) => i.lazy === 'lazy'), `Images : celles du bas chargées seulement à l'approche (${lower.map((i) => i.src).join(', ')})`)
  await revealAll(p, 1280)
  await p.eval(`document.getElementById('etudiants').scrollIntoView({ block: 'center' })`); await sleep(9000)
  const later = await p.eval(`document.querySelectorAll('.lp-screen img').length`)
  check(later >= 3, `Images : les écrans de l'étudiant arrivent un par un (${later} chargés après 9 s)`)
  const shots = await p.eval(`performance.getEntriesByType('resource').filter((e) => e.name.includes('/landing/')).map((e) => Math.round(e.encodedBodySize / 1024))`)
  check(shots.every((k) => k < 120), `Images : chacune < 120 Ko (${shots.join(', ')} Ko)`)
  await p.close()
}

// --- Liens, menu ☰ ----------------------------------------------------------------------------------
{
  let p = await open('/', { width: 1280, user: null })
  const links = await p.eval(`[...document.querySelectorAll('.lp a')].map((x) => x.getAttribute('href'))`)
  for (const h of ['/prof/connexion', '/prof', '/confidentialite', 'mailto:mba.clario.ai@gmail.com']) check(links.includes(h), `Lien ${h} présent`)
  const anchors = await p.eval(`[...document.querySelectorAll('.lp a[href^="#"]')].map((x) => x.getAttribute('href')).filter((h) => !document.querySelector(h))`)
  check(anchors.length === 0, `Liens internes : toutes les sections existent${anchors.length ? ` (manquent ${anchors.join(', ')})` : ''}`)
  check(!(await p.eval(`/Rejoindre une salle/.test(document.querySelector('.lp-nav, nav')?.textContent ?? '')`)), 'Barre du haut : pas de « Rejoindre une salle » côté prof')
  // « Créer ma salle ↗ » (barre du haut), champ vide : remonte au champ et le sélectionne
  await p.eval('scrollTo(0, 2000)'); await sleep(300)
  await tap(p, '.lp-nav-cta', 1200)
  check(await p.eval(`document.activeElement?.id === 'lp-matiere'`), 'Barre du haut « Créer ma salle », champ vide : le champ du nom du cours est sélectionné')
  // « Je suis étudiant » : descend au code
  await tap(p, '.lp-login-st', 1200)
  check(await p.eval(`document.activeElement?.id === 'lp-code'`), '« Je suis étudiant » : le champ du code est sélectionné')
  // « Mes salles » sans compte : page de connexion
  await tap(p, '.lp-navright a[href="/prof"]', 1500)
  check(await waitFor(p, `location.pathname === '/prof/connexion'`), `« Mes salles » sans compte → /prof/connexion (${await path(p)})`)
  await p.close()

  p = await open('/', { width: 390, user: null })
  await tap(p, '.lp-burger', 500)
  const m = await p.eval(`({ exp: document.querySelector('.lp-burger').getAttribute('aria-expanded'), vis: !!document.getElementById('lp-menu')?.offsetParent })`)
  check(m.exp === 'true' && m.vis, `Menu ☰ 390 px : s'ouvre (aria-expanded ${m.exp})`)
  await audit(p, 'landing-menu-390', 390)
  await p.shot(`${OUT}/landing-menu-390.png`)
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(400)
  check(await p.eval(`document.querySelector('.lp-burger').getAttribute('aria-expanded') === 'false' && document.activeElement === document.querySelector('.lp-burger')`), 'Menu ☰ : Échap le ferme et rend la main au bouton')
  await tap(p, '.lp-burger', 400)
  await tap(p, '#lp-menu a[href="#prof"]', 1200)
  check(await p.eval(`document.querySelector('.lp-burger').getAttribute('aria-expanded') === 'false' && Math.abs(document.getElementById('prof').getBoundingClientRect().top) < 200`), 'Menu ☰ : un lien ferme le menu et descend à la section')
  await p.close()
}

// --- Code étudiant : messages, vrai parcours, lien collé ----------------------------------------------
for (const width of [390, 1280]) {
  const p = await open('/', { width, user: null })
  await p.eval(`document.getElementById('rejoindre').scrollIntoView({ block: 'center' })`); await sleep(600); await p.settle()
  const tries = [['AB', /Il manque des caractères : le code en a 6\./], ['ABCDE1', /ne contient jamais I, L, O, 0 ni 1/], ['ZZZZZZ', /Code de salle inconnu : ZZZZZZ/]]
  for (const [code, re] of tries) {
    await typeInto(p, 'lp-code', code)
    await tap(p, '.lp-join button', 1500)
    const msg = await text(p, '#lp-join-msg')
    check(re.test(msg ?? '') && (await p.eval(`document.getElementById('lp-code').getAttribute('aria-invalid') === 'true'`)), `Code « ${code} » ${width} px : « ${msg} »`)
    if (code === 'ZZZZZZ' && width === 390) { await audit(p, 'landing-code-inconnu-390', 390); await p.shot(`${OUT}/landing-code-inconnu-390.png`) }
  }
  await p.eval(`(() => { const i = document.getElementById('lp-code'); const dt = new DataTransfer(); dt.setData('text/plain', 'https://clario-plum.vercel.app/?code=therm4')
    i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) })()`)
  await sleep(300)
  const pasted = await p.eval(`document.getElementById('lp-code').value`)
  check(pasted === 'THERM4' && !(await text(p, '#lp-join-msg')).includes('inconnu'), `Lien du QR collé ${width} px : le code est gardé (${pasted}), le message d'erreur s'efface`)
  await tap(p, '.lp-join button', 500)
  const ok = await waitFor(p, `location.pathname === '/s/THERM4' && !!document.querySelector('.st-top')`)
  check(ok, `Code valide ${width} px : la salle de l'étudiant s'ouvre (${await path(p)})`)
  await p.close()
}

// --- « Créer ma salle » : 1 champ + 1 clic jusqu'au QR (vrai parcours) -----------------------------
for (const width of [1280, 390]) {
  const p = await open('/', { width, user: null })
  await tap(p, '.lp-create button, .lpm-create button', 600)
  const empty = await text(p, '#lp-create-msg')
  check(/Écrivez d’abord le nom de votre cours/.test(empty) && (await p.eval(`document.activeElement?.id === 'lp-matiere'`)), `Créer ${width} px, champ vide : « ${empty} », le champ est sélectionné`)
  if (width === 390) { await audit(p, 'landing-creer-vide-390', 390); await p.shot(`${OUT}/landing-creer-vide-390.png`) }
  const fields = await p.eval(`document.querySelectorAll('.lp-create input, .lpm-create input').length`)
  await typeInto(p, 'lp-matiere', 'Test lot 5')
  await tap(p, '.lp-create button, .lpm-create button', 300)
  const qr = await waitFor(p, `!!document.querySelector('.pv-qr-full')`, 10000)
  const room = p.fake.state.rooms.find((r) => r.titre === 'Test lot 5')
  check(fields === 1 && qr && !!room, `Créer ${width} px : 1 champ + 1 clic → QR plein écran (${await path(p)}, salle « ${room?.titre} », code ${room?.code ?? '—'})`)
  if (qr) { await sleep(800); await p.settle(); await audit(p, `landing-creer-qr-${width}`, width); await p.shot(`${OUT}/landing-creer-qr-${width}.png`) }
  await p.close()
}
// Même parcours depuis le bas de page, nom déjà écrit : création tout de suite
{
  const p = await open('/', { width: 1280, user: null })
  await typeInto(p, 'lp-matiere', 'Test bas de page')
  await p.eval(`document.getElementById('creer').scrollIntoView({ block: 'center' })`); await sleep(500)
  await tap(p, '#creer .lp-btn', 300)
  check(await waitFor(p, `!!document.querySelector('.pv-qr-full')`, 10000), `Bouton du bas « Créer ma salle gratuitement », nom écrit : QR directement (${await path(p)})`)
  await p.close()
}

// --- Redirections (inchangées) ---------------------------------------------------------------------
{
  let p = await open('/', { width: 1280, user: PROF })
  check(await waitFor(p, `location.pathname === '/prof'`), `Prof connecté sur / → Mes salles (${await path(p)})`)
  await p.close()
  p = await open('/', { width: 390, user: STUDENT, storage: { clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Algèbre linéaire — L1', code: 'ALG7Q2' }]) } })
  check(await waitFor(p, `location.pathname === '/s/ALG7Q2'`), `Étudiant avec une salle sur / → sa salle (${await path(p)})`)
  await p.close()
  p = await open('/?code=ALG7Q2', { width: 1280, user: PROF })
  check(await waitFor(p, `location.pathname === '/s/ALG7Q2'`), `/?code=ALG7Q2, même pour un prof → la salle (${await path(p)})`)
  await p.close()
  p = await open('/?code=alg7q2', { width: 390, user: null })
  check(await waitFor(p, `location.pathname === '/s/ALG7Q2' && !!document.querySelector('.st-top')`), `Lien du QR sans compte → la salle s'ouvre (${await path(p)})`)
  await p.close()
}

await a.close()
console.log(a.writeReport('Lot 5'))

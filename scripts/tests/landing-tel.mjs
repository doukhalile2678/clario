// Landing TÉLÉPHONE (≤ 600 px) : contrôles et captures en 320, 360, 390 et 430 px (hauteurs de vrais téléphones).
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/landing-tel.mjs [http://localhost:5173]
// Vérifie : un seul bouton principal en haut (rien dans la barre), champ + bouton empilés de 48 px, texte à gauche,
// pas de carte autour ; ordre des sections ; une capture de téléphone par section, entière, sans chevauchement,
// texte lisible une fois affichée ; tailles des titres et du texte ; marges de 20 px ; longueur (≤ 5 écrans) ;
// débordement, contraste, cibles tactiles, erreurs console ; parcours « Créer ma salle » et code étudiant ;
// animations réduites ; la version ordinateur reste rendue au-dessus de 600 px.
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PHONE_SHOTS } from '../../src/landingPhoneShots.js'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const OUT = 'docs/audit-ux/v3/landing-tel'
const PHONES = [[320, 568], [360, 740], [390, 844], [430, 932]]
const a = await createAudit({ out: OUT, base: BASE })
const { open, audit, check, tap } = a

const waitFor = async (p, expr, ms = 10000) => {
  for (let t = 0; t < ms; t += 150) { if (await p.eval(expr)) return true; await sleep(150) }
  return false
}
async function revealAll(p, vh) {
  const total = await p.eval('document.documentElement.scrollHeight')
  for (let y = 0; y < total; y += Math.round(vh * 0.6)) { await p.eval(`scrollTo(0, ${y})`); await sleep(160) }
  const left = await p.eval(`document.querySelectorAll('[data-rv]:not(.in)').length`)
  for (let i = 0; i < left; i++) { await p.eval(`document.querySelector('[data-rv]:not(.in)')?.scrollIntoView({ block: 'center' })`); await sleep(400) }
  await p.eval('scrollTo(0, 0)'); await sleep(300)
  await p.settle()
}
const typeInto = (p, id, v) => p.eval(`(() => { const i = document.getElementById(${JSON.stringify(id)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
const text = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? null`)
const round = (n) => Math.round(n * 10) / 10
/** Capture à un moment immobile : le mot du titre ne change pas pendant la capture. */
const still = (p) => waitFor(p, `!document.getAnimations().some((x) => x.playState === 'running' && x.effect?.getComputedTiming().iterations !== Infinity)`, 5000)

for (const [W, H] of PHONES) {
  const name = `landing-tel-${W}`
  const p = await open('/', { width: W, height: H, user: null })
  await waitFor(p, `!!document.querySelector('.lpm')`)
  await revealAll(p, H)

  // --- Version téléphone, sans les blocs de l'ordinateur ---
  const gone = await p.eval(`['.lp-hero', '.lp-nav-cta', '.lp-strip', '.lp-features', '.lp-demo', '#compte', '.lp-faq', '#creer', 'a[href="#demo"]', '.lp-microproof']
    .filter((s) => document.querySelector(s))`)
  check(gone.length === 0, `${W} px : version téléphone, sans « Voir comment ça marche », chiffres, listes ni blocs en double${gone.length ? ` (restent ${gone.join(', ')})` : ''}`)

  // --- Haut de page : un seul bouton principal, sous le titre ---
  const top = await p.eval(`(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(e).visibility !== 'hidden' }
    const primary = [...document.querySelectorAll('.lp-btn')].filter((b) => vis(b) && !b.matches('.lp-dark, .lp-light'))
    const nav = [...document.querySelectorAll('.lp-nav a, .lp-nav button')].filter(vis).map((e) => e.getAttribute('aria-label') || e.textContent.trim())
    const f = document.querySelector('.lpm-create'), i = f.querySelector('input'), b = f.querySelector('button'), fs = getComputedStyle(f)
    const ri = i.getBoundingClientRect(), rb = b.getBoundingClientRect(), content = innerWidth - 40
    const link = document.querySelector('.lpm-st-link'), rl = link.getBoundingClientRect()
    return { primary: primary.map((x) => x.textContent.trim()), nav, ih: ri.height, bh: rb.height, iw: Math.round(ri.width), bw: Math.round(rb.width), content,
      stacked: rb.top >= ri.bottom, align: getComputedStyle(i).textAlign, ph: i.placeholder, card: fs.backgroundColor !== 'rgba(0, 0, 0, 0)' || fs.borderTopWidth !== '0px' || fs.boxShadow !== 'none',
      link: link.textContent.trim(), linkBelow: rl.top >= rb.bottom, linkFold: rl.bottom <= innerHeight, btnFold: rb.bottom <= innerHeight, ifs: parseFloat(getComputedStyle(i).fontSize) }
  })()`)
  check(top.primary.length === 1 && /Créer ma salle/.test(top.primary[0]), `${W}×${H} : un seul bouton principal à l'écran au chargement (${top.primary.join(', ') || 'aucun'})`)
  check(top.nav.length === 2 && !top.nav.some((t) => /Créer/.test(t)), `${W} px : barre du haut = logo + ☰ seulement (${top.nav.join(' · ')})`)
  check(top.ih === 48 && top.bh === 48 && top.iw === top.content && top.bw === top.content && top.stacked,
    `${W} px : champ et bouton empilés, pleine largeur, 48 px (champ ${top.iw}×${top.ih}, bouton ${top.bw}×${top.bh}, largeur utile ${top.content})`)
  check(top.align === 'left' && top.ph === 'Ex. : Biologie L1' && !top.card && top.ifs >= 16, `${W} px : texte du champ à gauche, exemple « ${top.ph} », pas de carte autour, ${top.ifs} px (pas de zoom iPhone)`)
  check(top.link === 'Étudiant ? Entre ton code' && top.linkBelow, `${W} px : lien discret « ${top.link} » sous le bouton`)
  check(top.btnFold, `${W}×${H} : « Créer ma salle » visible sans faire défiler${top.linkFold ? ', lien étudiant aussi' : ''}`)

  // --- Ordre et contenu des sections ---
  const order = await p.eval(`[...document.querySelectorAll('.lpm main > section')].map((s) => s.id + ':' + s.querySelectorAll('img').length)`)
  check(order.join(' ') === 'haut:0 comment:1 prof:1 etudiants:1 rejoindre:0' && (await p.eval(`!!document.querySelector('.lpm main + footer')`)),
    `${W} px : titre + créer, comment ça marche, côté prof, côté étudiant, code, pied de page — une capture par section (${order.join(' ')})`)
  const steps = await p.eval(`[...document.querySelectorAll('.lpm-steps li b')].map((b) => b.textContent)`)
  check(steps.join(' / ') === 'Vous / Les étudiants / Ensemble', `${W} px : 3 étapes courtes (${steps.join(' / ')})`)

  // --- Texte : titres 32–36 px, texte 16 px, marges de 20 px ---
  const ty = await p.eval(`(() => {
    const fs = (e) => parseFloat(getComputedStyle(e).fontSize), lh = (e) => parseFloat(getComputedStyle(e).lineHeight) / fs(e)
    const h1 = document.querySelector('.lpm h1'), h2 = [...document.querySelectorAll('.lpm h2')]
    const body = [...document.querySelectorAll('.lpm-lede, .lpm-p, .lpm-steps li, .lp-join p:not(#lp-join-msg)')]
    const out = []
    for (const el of document.querySelectorAll('.lpm main *, .lpm footer *')) {
      // Le mot qui change glisse en entrant : on mesure sa ligne (.lp-rot), pas ses lettres en mouvement
      if (el.closest('.lp-sr, .lp-rot-measure, .lp-rot-w') || !el.getClientRects().length) continue
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue
      if (r.left < 19.5 || r.right > innerWidth - 19.5) out.push((el.className || el.tagName) + ' ' + Math.round(r.left) + '–' + Math.round(r.right))
    }
    return { h1: fs(h1), h2: [...new Set(h2.map(fs))], body: [...new Set(body.map(fs))], lh: Math.min(...body.map(lh)), edges: out.slice(0, 4) }
  })()`)
  check(ty.h1 >= 32 && ty.h1 <= 36 && ty.h2.every((s) => s >= 32 && s <= 36), `${W} px : titres de ${round(ty.h1)} px et ${ty.h2.join(', ')} px`)
  check(ty.body.every((s) => s === 16) && ty.lh >= 1.5, `${W} px : texte courant ${ty.body.join(', ')} px, interligne ${round(ty.lh)}`)
  check(ty.edges.length === 0, `${W} px : rien ne touche les bords (marges ≥ 20 px)${ty.edges.length ? ` : ${ty.edges.join(' ; ')}` : ''}`)

  // --- Captures : entières, sans chevauchement, texte lisible une fois affichées ---
  const shots = await p.eval(`(() => {
    const blocks = [...document.querySelectorAll('.lpm main > section > *')].map((e) => e.getBoundingClientRect())
    let overlap = 0
    for (let i = 1; i < blocks.length; i++) if (blocks[i].top < blocks[i - 1].bottom - 0.5 && blocks[i].left < blocks[i - 1].right) overlap++
    return { overlap, imgs: [...document.querySelectorAll('.lpm-frame img')].map((i) => { const r = i.getBoundingClientRect(), f = i.parentElement.getBoundingClientRect()
      return { src: i.getAttribute('src').split('/').pop(), w: r.width, h: r.height, ratio: r.height / r.width, nat: i.naturalHeight / i.naturalWidth, inside: r.left >= f.left - 0.5 && r.right <= f.right + 0.5 && r.bottom <= f.bottom + 0.5, complete: i.complete && i.naturalWidth > 0 } }) }
  })()`)
  const info = Object.values(PHONE_SHOTS)
  const real = shots.imgs.map((s) => { const m = info.find((x) => x.src.endsWith(s.src)); return { ...s, min: round(m.minText * s.w / m.shotWidth), scale: round(s.w / m.shotWidth * 100) / 100 } })
  check(shots.overlap === 0 && real.length === 3 && real.every((s) => s.inside && s.complete && Math.abs(s.ratio - s.nat) < 0.01),
    `${W} px : 3 captures de téléphone entières, sans déformation ni chevauchement (${real.map((s) => `${s.src} ${Math.round(s.w)}×${Math.round(s.h)}`).join(', ')})`)
  check(real.every((s) => s.min >= 12), `${W} px : plus petit texte dans les captures une fois affichées ≥ 12 px réels (${real.map((s) => `${s.src} ×${s.scale} → ${s.min} px`).join(', ')})`)

  // --- Longueur ---
  const total = await p.eval('document.documentElement.scrollHeight')
  check(total / H <= 5, `${W}×${H} : longueur ${total} px = ${round(total / H)} écrans (≤ 5)`)

  await audit(p, name, W, { contrast: true })
  // Captures écran par écran, à la vraie hauteur du téléphone (animations terminées)
  for (let i = 0, y = 0; y < total - 4 && i < 8; i++, y += H) {
    await p.eval(`scrollTo(0, ${y})`); await sleep(400); await p.settle()
    await still(p)
    await p.shot(`${OUT}/${name}-${String.fromCharCode(97 + i)}.png`)
  }
  await p.close()
  console.log('✓', name)
}

// --- Menu ☰ (téléphone) ---
{
  const p = await open('/', { width: 390, height: 844, user: null })
  await tap(p, '.lp-burger', 500)
  const links = await p.eval(`[...document.querySelectorAll('#lp-menu a')].map((a) => a.textContent.trim())`)
  check(links.length === 5 && links.includes('Comment ça marche'), `Menu ☰ : ${links.join(' · ')}`)
  await audit(p, 'landing-tel-menu-390', 390, { contrast: true })
  await p.shot(`${OUT}/landing-tel-menu-390.png`)
  await tap(p, '#lp-menu a[href="#etudiants"]', 1200)
  check(await p.eval(`Math.abs(document.getElementById('etudiants').getBoundingClientRect().top) < 120`), 'Menu ☰ : « Ce que voit l’étudiant » descend à la section')
  await p.close()
}

// --- « Créer ma salle » : champ vide, puis 1 champ + 1 toucher jusqu'au QR ---
for (const W of [320, 430]) {
  const p = await open('/', { width: W, height: W === 320 ? 568 : 932, user: null })
  await waitFor(p, `!!document.querySelector('.lpm-create')`)
  await tap(p, '.lpm-create button', 600)
  const msg = await text(p, '#lp-create-msg')
  check(/Écrivez d’abord le nom de votre cours/.test(msg) && (await p.eval(`document.activeElement?.id === 'lp-matiere'`)), `Créer ${W} px, champ vide : « ${msg} », le champ est sélectionné`)
  await p.settle(); await audit(p, `landing-tel-creer-vide-${W}`, W, { contrast: true }); await p.shot(`${OUT}/landing-tel-creer-vide-${W}.png`)
  await typeInto(p, 'lp-matiere', 'Biologie L1')
  await tap(p, '.lpm-create button', 300)
  const qr = await waitFor(p, `!!document.querySelector('.pv-qr-full')`)
  check(qr && p.fake.state.rooms.some((r) => r.titre === 'Biologie L1'), `Créer ${W} px : 1 champ + 1 toucher → QR plein écran`)
  await p.close()
}

// --- Code étudiant ---
{
  const p = await open('/', { width: 360, height: 740, user: null })
  await tap(p, '.lpm-st-link', 1200)
  check(await p.eval(`document.activeElement?.id === 'lp-code'`), '« Étudiant ? Entre ton code » : descend au champ du code et le sélectionne')
  for (const [code, re] of [['AB', /Il manque des caractères/], ['ABCDE1', /ne contient jamais I, L, O, 0 ni 1/]]) {
    await typeInto(p, 'lp-code', code)
    await tap(p, '.lp-join button', 800)
    const m = await text(p, '#lp-join-msg')
    check(re.test(m ?? ''), `Code « ${code} » 360 px : « ${m} »`)
  }
  await p.settle(); await audit(p, 'landing-tel-code-360', 360, { contrast: true }); await p.shot(`${OUT}/landing-tel-code-360.png`)
  await typeInto(p, 'lp-code', 'THERM4')
  await tap(p, '.lp-join button', 500)
  check(await waitFor(p, `location.pathname === '/s/THERM4' && !!document.querySelector('.st-top')`), 'Code valide 360 px : la salle de l’étudiant s’ouvre')
  await p.close()
}

// --- Animations réduites ---
{
  const p = await open('/', { width: 390, height: 844, user: null, reducedMotion: true })
  await waitFor(p, `!!document.querySelector('.lpm .lp-rot')`)
  const w0 = await text(p, '.lp-rot')
  await sleep(4000)
  const r = await p.eval(`({ running: document.getAnimations().filter((x) => x.playState === 'running').length, hidden: document.querySelectorAll('[data-rv]:not(.in)').length, motion: document.querySelector('.lp').classList.contains('lp-motion') })`)
  check(r.running === 0 && r.hidden === 0 && !r.motion && w0 === (await text(p, '.lp-rot')), `Animations réduites 390 px : rien ne bouge (${r.running} animation, ${r.hidden} bloc caché, mot « ${w0} » fixe)`)
  await p.close()
}

// --- La version ordinateur n'a pas changé de place ---
for (const W of [601, 768, 1280]) {
  const p = await open('/', { width: W, user: null })
  await waitFor(p, `!!document.querySelector('.lp-hero, .lpm')`)
  const r = await p.eval(`({ desk: !!document.querySelector('.lp-hero') && !!document.querySelector('.lp-nav-cta'), phone: !!document.querySelector('.lpm') })`)
  check(r.desk && !r.phone, `${W} px : version ordinateur (inchangée), pas la version téléphone`)
  await p.close()
}

await a.close()
console.log(a.writeReport('Landing téléphone'))

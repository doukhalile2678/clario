// Images de la landing TÉLÉPHONE (≤ 600 px) : prises EN TÉLÉPHONE (320 px de large, densité 2) sur l'appli
// finie, avec la salle de test inventée de landing-demo.mjs. Jamais une capture d'ordinateur rétrécie.
//   npm.cmd run dev   (dans un autre terminal), puis :
//   node scripts/tests/landing-phone-shots.mjs [http://localhost:5173]
// Écrit public/landing/tel-*.webp et réécrit src/landingPhoneShots.js (tailles exactes).
// Chaque image montre toute la largeur utile de l'écran (8 px de marge vide retirés de chaque côté, rien de coupé) ;
// le recadrage vertical tombe entre deux cartes.
// Le QR code est refait avec la même bibliothèque (qrcode.react) vers l'accueil du site public : l'image ne montre
// jamais « localhost ».
import { mkdirSync, writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
import { sleep } from './chrome.mjs'
import { createAudit } from './audit.mjs'
import { PROF, R1, STUDENT } from './fake-supabase.mjs'
import { demoState, profStorage, studentStorage } from './landing-demo.mjs'

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const OUT = 'public/landing'
const TMP = process.env.TEMP ? `${process.env.TEMP}/clario-landing-shots` : 'docs/audit-ux/v3/lot5/tmp'
const PUBLIC_HOST = 'clario-plum.vercel.app'
const CODE = 'PRG4KX'
const W = 320           // largeur de l'écran pris (le plus petit téléphone que l'appli prend en charge)
const SIDE = 8          // on retire 8 des 16 px de marge vide de chaque côté de l'écran (aucune carte touchée)
const SCALE = 2         // densité : images de 608 px de large
const QUALITY = 84
mkdirSync(OUT, { recursive: true })
mkdirSync(TMP, { recursive: true })
const a = await createAudit({ out: TMP, base: BASE })
const SEANCE = `/prof/salles/${R1}/seance`

const qrSvg = (size, marginSize) => renderToStaticMarkup(createElement(QRCodeSVG, {
  // Vers l'accueil du site (pas vers PRG4KX, salle inventée : un QR scanné sur la landing n'ouvre pas une salle inconnue)
  value: `https://${PUBLIC_HOST}/`, size, marginSize, bgColor: '#ffffff', fgColor: '#17251f',
}))
const QR_BIG = qrSvg(512, 2)
const QR_MINI = qrSvg(96, 1)

async function waitFor(p, sel) {
  for (let i = 0; i < 300 && !(await p.eval(`!!document.querySelector(${JSON.stringify(sel)})`)); i++) await sleep(200)
  if (!(await p.eval(`!!document.querySelector(${JSON.stringify(sel)})`))) throw new Error(`introuvable : ${sel}`)
}
const box = (p, sel, which = 'first') => p.eval(`(() => {
  const all = [...document.querySelectorAll(${JSON.stringify(sel)})]
  const el = ${which === 'last' ? 'all[all.length - 1]' : 'all[0]'}
  const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }
})()`)

/** Le QR et l'adresse pointent vers le site public (même rendu, même bibliothèque). */
async function publicQr(p) {
  await p.eval(`(() => {
    for (const s of document.querySelectorAll('.pv-qr-big svg')) s.outerHTML = ${JSON.stringify(QR_BIG)}
    for (const s of document.querySelectorAll('.pv-qr-preview svg')) s.outerHTML = ${JSON.stringify(QR_MINI)}
    for (const b of document.querySelectorAll('.pv-qr-host b')) b.textContent = ${JSON.stringify(PUBLIC_HOST)}
  })()`)
}

/** Plus petit texte visible dans la zone (px CSS de l'appli), pour vérifier la lisibilité une fois affiché. */
const smallestText = (p, y0, y1) => p.eval(`(() => {
  let min = 99, what = ''
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.clario-logo, [class*="logo"]')) continue
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    const r = el.getBoundingClientRect(), top = r.top + scrollY
    if (!r.width || top < ${y0} || top + r.height > ${y1}) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue
    // Seulement le texte réellement visible (pas ce qui est sous l'écran du QR)
    const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 8), r.top + r.height / 2)
    if (!hit || !(el.contains(hit) || hit.contains(el))) continue
    const f = parseFloat(cs.fontSize)
    if (f < min) { min = f; what = el.textContent.trim().slice(0, 40) }
  }
  return { min, what }
})()`)

/** Rien de l'écran sous la coupe (pas de bord de carte suivante dans l'image) : on montre l'écran jusque-là. */
const hideBelow = (p, y) => p.eval(`(() => {
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.height && r.top + scrollY >= ${y}) el.style.visibility = 'hidden'
  }
})()`)

/** De même au-dessus de la coupe (pas de bord du logo ni du ☰ en haut de l'image). */
const hideAbove = (p, y) => p.eval(`(() => {
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.height && r.bottom + scrollY <= ${y}) el.style.visibility = 'hidden'
  }
})()`)

const shots = {}
async function take(p, name, y0, y1, meta) {
  const top = Math.max(0, Math.floor(y0)), height = Math.ceil(y1) - top
  const text = await p.eval('document.body.innerText')
  if (/localhost|127\.0\.0\.1/.test(text)) throw new Error(`${name} : « localhost » visible`)
  if (await p.eval(`!!document.querySelector('.st-toast, .toast.is-error')`)) throw new Error(`${name} : message d’erreur visible`)
  const small = await smallestText(p, top, top + height)
  // Le recadrage sur les côtés ne coupe rien : seuls les fonds pleine largeur dépassent
  const cut = await p.eval(`[...document.querySelectorAll('body *')].filter((el) => {
    const r = el.getBoundingClientRect(), t = r.top + scrollY
    if (!r.width || !r.height || t > ${top + height} || t + r.height < ${top} || r.width >= innerWidth - 1) return false
    if (getComputedStyle(el).visibility === 'hidden') return false
    return r.left < ${SIDE} - 0.5 || r.right > innerWidth - ${SIDE} + 0.5
  }).map((el) => String(el.className || el.tagName).slice(0, 30))`)
  if (cut.length) throw new Error(`${name} : le recadrage sur les côtés couperait ${cut.slice(0, 5).join(', ')}`)
  await p.eval(`scrollTo(0, 0)`)
  await p.shot(`${OUT}/tel-${name}.webp`, { format: 'webp', quality: QUALITY, clip: { x: SIDE, y: top, width: W - 2 * SIDE, height, scale: 1 } })
  shots[name] = { ...meta, width: (W - 2 * SIDE) * SCALE, height: height * SCALE, minText: small.min }
  console.log(`✓ tel-${name}.webp  ${W - 2 * SIDE}×${height} px CSS · plus petit texte ${small.min} px (« ${small.what} »)`)
}

// 1. Le QR code, juste après « Créer ma salle » (écran du prof)
let p = await a.open(SEANCE, { width: W, height: 600, scale: SCALE, user: PROF, state: demoState(), storage: profStorage(null) })
await waitFor(p, '.pv-qr-full .pv-qr-start'); await sleep(1500); await p.settle(); await publicQr(p)
{
  const q = await box(p, '.pv-qr-big'), b = await box(p, '.pv-qr-start')
  await take(p, 'qr', q.top - 24, b.bottom + 28, {
    alt: 'Écran du prof sur téléphone : le QR code, le code de la salle PRG4KX et « Commencer le cours »',
    caption: 'Juste après « Créer ma salle »',
  })
}
await p.close()

// 2. Côté prof : la jauge, puis l'onglet Thèmes (le premier thème en entier)
p = await a.open(SEANCE, { width: W, height: 1100, scale: SCALE, user: PROF, state: demoState(), storage: profStorage() })
await waitFor(p, '.pv-gauge'); await sleep(1500)
await p.eval(`document.getElementById('pv-tab-t')?.click()`)
await waitFor(p, '.pv-theme'); await sleep(900); await p.settle(); await publicQr(p)
{
  const g = await box(p, '.pv-gauge'), t = await box(p, '.pv-theme')
  await hideBelow(p, t.bottom + 1)
  await take(p, 'prof', g.top - 18, t.bottom + 18, {
    alt: 'Écran du prof sur téléphone : 12 étudiants sur 28 perdus (43 %), puis les thèmes, « La pile d’appels » à traiter en premier',
    caption: '',
  })
}
await p.close()

// 3. Côté étudiant : à partir du nom du cours (sans le logo ni le ☰ de l'appli, la landing a déjà sa barre),
//    « Je suis perdu » et le champ de question
p = await a.open(`/s/${CODE}`, { width: W, height: 640, scale: SCALE, user: STUDENT, state: demoState({ withThemes: false, count: 6 }), storage: studentStorage })
await waitFor(p, '.ask-form textarea'); await sleep(1500); await p.settle()
{
  const f = await box(p, '.ask-form'), h = await box(p, '.st-room h1')
  await hideBelow(p, f.bottom + 1)
  await hideAbove(p, h.top - 1)
  await take(p, 'etudiant', h.top - 18, f.bottom + 20, {
    alt: 'Écran de l’étudiant sur téléphone : le nom du cours, le grand bouton « Je suis perdu » et le champ « Question anonyme »',
    caption: '',
  })
}
await p.close()
await a.close()

const line = ([k, s]) => `  ${k}: { src: '/landing/tel-${k}.webp', width: ${s.width}, height: ${s.height}, alt: ${JSON.stringify(s.alt)}, caption: ${JSON.stringify(s.caption)}, shotWidth: ${W - 2 * SIDE}, minText: ${s.minText} },`
writeFileSync('src/landingPhoneShots.js', `// Captures de la landing téléphone (public/landing/tel-*.webp), prises EN TÉLÉPHONE (${W} px, densité ${SCALE})
// sur l'appli finie avec une salle de test inventée. Fichier réécrit par scripts/tests/landing-phone-shots.mjs :
// ne pas modifier à la main. shotWidth : largeur de l'image en px CSS de l'appli ; minText : plus petit texte de l'appli dans l'image (px CSS).

export const PHONE_SHOTS = {
${Object.entries(shots).map(line).join('\n')}
}
`)
console.log('✓ src/landingPhoneShots.js')

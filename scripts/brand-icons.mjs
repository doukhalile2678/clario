// Régénère les icônes du logo « C » dans public/brand/ (favicon, icônes d'appli, image de partage).
// Usage : node scripts/brand-icons.mjs   (Chrome installé ; aucune dépendance)
// Couleurs lues dans index.html (<style id="clario-couleurs">) : la même source que l'appli.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { launch } from './tests/chrome.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const OUT = join(ROOT, 'public/brand')
const html = readFileSync(join(ROOT, 'index.html'), 'utf8')
const light = html.match(/:root\{color-scheme:light;([\s\S]*?)\}/)[1]
const color = (name) => light.match(new RegExp(`--${name}:(#[0-9a-f]+)`, 'i'))[1]
const C = { ink: color('ink'), lime: color('lime'), bg: color('bg'), white: color('white'), muted: color('muted'), accent: color('accent') }

// Le C recentré dans son carré : viewBox -11.4 0 100 100 (docs/maquettes-v3/logo-clario.html)
const C_PATHS = `<path d="M58 15a36 36 0 1 0 0 70M50 34a17 17 0 1 0 0 32" fill="none" stroke="${C.white}" stroke-width="9" stroke-linecap="round"/><circle cx="61" cy="50" r="7" fill="${C.lime}"/>`
/** Carré du logo. rounded : coins arrondis (33,3 %) ; inner : taille du C dans le carré (69 % comme dans l'appli). */
const markSvg = ({ rounded = true, inner = 69 } = {}) => {
  const o = (100 - inner) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100"${rounded ? ' rx="33.3"' : ''} fill="${C.ink}"/><svg x="${o}" y="${o}" width="${inner}" height="${inner}" viewBox="-11.4 0 100 100">${C_PATHS}</svg></svg>`
}

writeFileSync(join(OUT, 'favicon.svg'), markSvg())
writeFileSync(join(OUT, 'clario-symbole.svg'), markSvg())

const fonts = pathToFileURL(join(ROOT, 'public/fonts')).href
const tmp = mkdtempSync(join(tmpdir(), 'clario-icons-'))
const browser = await launch()
async function render(name, svgOrHtml, w, h, transparent) {
  const file = join(tmp, `${name}.html`)
  const body = svgOrHtml.startsWith('<svg') ? svgOrHtml.replace('<svg ', `<svg width="${w}" height="${h}" `) : svgOrHtml
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:${transparent ? 'transparent' : C.bg}}svg{display:block}</style>${body}`)
  const p = await browser.page({ width: w, height: h })
  await p.goto(pathToFileURL(file).href, 600)
  const out = join(OUT, `${name}.png`)
  await p.shot(out, { omitBackground: transparent })
  await p.close()
  return readFileSync(out)
}

// Icônes d'appli
await render('icon-192', markSvg(), 192, 192, true)
await render('icon-512', markSvg(), 512, 512, true)
await render('apple-touch-icon', markSvg({ rounded: false, inner: 62 }), 180, 180, false) // iOS arrondit lui-même
await render('icon-maskable-512', markSvg({ rounded: false, inner: 52 }), 512, 512, false) // zone sûre : cercle de 80 %

// favicon.ico : PNG 16, 32 et 48 dans un même fichier (le format .ico accepte des PNG)
const sizes = [16, 32, 48]
const pngs = []
for (const z of sizes) pngs.push(await render(`ico-${z}`, markSvg(), z, z, true))
const header = Buffer.alloc(6 + 16 * sizes.length)
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4)
let offset = header.length
sizes.forEach((z, i) => {
  const e = 6 + 16 * i
  header.writeUInt8(z, e); header.writeUInt8(z, e + 1); header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3)
  header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6)
  header.writeUInt32LE(pngs[i].length, e + 8); header.writeUInt32LE(offset, e + 12)
  offset += pngs[i].length
})
writeFileSync(join(OUT, 'favicon.ico'), Buffer.concat([header, ...pngs]))
const { unlinkSync } = await import('node:fs')
for (const z of sizes) unlinkSync(join(OUT, `ico-${z}.png`))

// Image de partage (1200 × 630)
await render('og-image', `<style>
@font-face{font-family:Manrope;src:url(${fonts}/manrope-800.woff2)}
@font-face{font-family:'DM Sans';font-weight:400;src:url(${fonts}/dm-sans-400.woff2)}
body{width:1200px;height:630px;box-sizing:border-box;padding:84px 96px;display:flex;flex-direction:column;justify-content:space-between;background:${C.bg};color:${C.ink};font-family:'DM Sans',sans-serif}
.l{display:flex;align-items:center;gap:22px;font:800 52px Manrope;letter-spacing:-.045em}.l svg{width:88px;height:88px}.l sup{font-size:22px;color:${C.accent};letter-spacing:0;margin-left:4px}
h1{margin:0;font:800 76px/1.05 Manrope;letter-spacing:-.04em;max-width:900px}
p{margin:0;font-size:30px;color:${C.muted}}
</style><div class="l">${markSvg()}<span>clario<sup>AI</sup></span></div><h1>Sachez quand votre amphi doute.</h1><p>Gratuit, sans compte. Le QR code s’affiche tout de suite.</p>`, 1200, 630, false)

await browser.close()
console.log('Icônes écrites dans public/brand/')

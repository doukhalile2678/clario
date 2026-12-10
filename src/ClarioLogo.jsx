// =====================================================================
//  Logo Clario AI — « Le déclic »
//  Une spirale (« je suis perdu ») qui se dénoue en une ligne claire
//  et s'allume d'un point vert citron (« j'ai compris »).
//
//  <ClarioLogo />                      symbole + nom, statique
//  <ClarioLogo animated />             le symbole se dessine une fois
//  <ClarioLogo animated loop />        animation en boucle (landing, chargement)
//  <ClarioLogo symbolOnly size={48} /> symbole seul
//  <ClarioLogo theme="light" />        sur fond clair
// =====================================================================
import { useId } from 'react'

const SPIRAL =
  'M50 64 a5 5 0 1 1 10 0 a10 10 0 1 1 -20 0 a15 15 0 1 1 30 0 a20 20 0 1 1 -40 0 C30 38 60 20 96 20'
// Version simplifiée, plus lisible en très petit (≤ 24 px)
const COMPACT = 'M58 66 a10 10 0 1 1 -20 0 C38 40 64 24 92 22'

const THEMES = {
  dark: { stroke: '#F4F4F1', dot: '#C6F432', text: '#F4F4F1', ai: '#C6F432' },
  light: { stroke: '#0C0E12', dot: '#65A30D', text: '#0C0E12', ai: '#4D7C0F' },
}

const CSS = `
.clario-logo{display:inline-flex;align-items:center;gap:.32em;line-height:1}
.clario-logo .cl-name{font-family:'Outfit',sans-serif;font-weight:700;letter-spacing:-.045em}
.clario-logo .cl-ai{font-family:'Outfit',sans-serif;font-weight:600;font-size:.34em;letter-spacing:.08em;align-self:flex-start;margin-left:-.1em}
.clario-logo .cl-draw{stroke-dasharray:100;stroke-dashoffset:100}
.clario-logo.once .cl-draw{animation:cl-draw 1.6s cubic-bezier(.6,0,.2,1) forwards}
.clario-logo.once .cl-dot{animation:cl-lit .7s 1.3s ease-out both}
.clario-logo.once .cl-halo{animation:cl-halo 1.4s 1.35s ease-out both}
.clario-logo.loop .cl-draw{animation:cl-draw-loop 6s cubic-bezier(.6,0,.2,1) infinite}
.clario-logo.loop .cl-dot{animation:cl-lit-loop 6s ease-out infinite}
.clario-logo.loop .cl-halo{animation:cl-halo-loop 6s ease-out infinite}
.clario-logo .cl-dot,.clario-logo .cl-halo{transform-box:fill-box;transform-origin:center}
.clario-logo.static .cl-draw{stroke-dashoffset:0}
.clario-logo.static .cl-halo{opacity:0}
@keyframes cl-draw{to{stroke-dashoffset:0}}
@keyframes cl-lit{0%{opacity:0;transform:scale(.2)}60%{opacity:1;transform:scale(1.35)}100%{opacity:1;transform:scale(1)}}
@keyframes cl-halo{0%{opacity:0;transform:scale(.4)}40%{opacity:.8;transform:scale(1.7)}100%{opacity:0;transform:scale(2.2)}}
@keyframes cl-draw-loop{0%{stroke-dashoffset:100;opacity:1}38%,86%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}
@keyframes cl-lit-loop{0%,34%{opacity:0;transform:scale(.2)}42%{opacity:1;transform:scale(1.35)}50%,86%{opacity:1;transform:scale(1)}100%{opacity:0}}
@keyframes cl-halo-loop{0%,38%{opacity:0;transform:scale(.4)}48%{opacity:.8;transform:scale(1.7)}70%,86%{opacity:.3;transform:scale(1.2)}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){
  .clario-logo .cl-draw{animation:none!important;stroke-dashoffset:0!important;opacity:1!important}
  .clario-logo .cl-dot{animation:none!important;opacity:1!important;transform:none!important}
  .clario-logo .cl-halo{animation:none!important;opacity:0!important}
}
`

let cssInjected = false
function injectCss() {
  if (cssInjected || typeof document === 'undefined') return
  const style = document.createElement('style')
  style.setAttribute('data-clario-logo', '')
  style.textContent = CSS
  document.head.appendChild(style)
  cssInjected = true
}

export function ClarioSymbol({ size = 40, theme = 'dark', animated = false, loop = false, title }) {
  injectCss()
  const t = THEMES[theme] ?? THEMES.dark
  const compact = size <= 24
  const titleId = useId()
  const mode = !animated ? 'static' : loop ? 'loop' : 'once'
  return (
    <svg
      className={`clario-logo ${mode}`}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role={title ? 'img' : undefined}
      aria-labelledby={title ? titleId : undefined}
      aria-hidden={title ? undefined : true}
      style={{ display: 'block', flex: 'none' }}
    >
      {title && <title id={titleId}>{title}</title>}
      {compact ? (
        <g transform="translate(-4 6)">
          <path d={COMPACT} fill="none" stroke={t.stroke} strokeWidth="13" strokeLinecap="round" />
          <circle cx="97" cy="21" r="11" fill={t.dot} />
        </g>
      ) : (
        <g transform="translate(-6 10)">
          <path
            className="cl-draw"
            pathLength="100"
            d={SPIRAL}
            fill="none"
            stroke={t.stroke}
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <circle className="cl-halo" cx="99" cy="19.5" r="12" fill={t.dot} opacity="0" />
          <circle className="cl-dot" cx="99" cy="19.5" r="6" fill={t.dot} />
        </g>
      )}
    </svg>
  )
}

export default function ClarioLogo({
  size = 28, // taille du nom en px ; le symbole est un peu plus grand
  theme = 'dark',
  animated = false,
  loop = false,
  symbolOnly = false,
  showAI = true,
}) {
  injectCss()
  const t = THEMES[theme] ?? THEMES.dark
  if (symbolOnly) {
    return <ClarioSymbol size={size} theme={theme} animated={animated} loop={loop} title="Clario AI" />
  }
  const mode = !animated ? 'static' : loop ? 'loop' : 'once'
  return (
    <span className={`clario-logo ${mode}`} style={{ fontSize: size, color: t.text }} aria-label="Clario AI" role="img">
      <ClarioSymbol size={Math.round(size * 1.35)} theme={theme} animated={animated} loop={loop} />
      <span className="cl-name" aria-hidden="true">Clario</span>
      {showAI && <span className="cl-ai" aria-hidden="true" style={{ color: t.ai }}>AI</span>}
    </span>
  )
}

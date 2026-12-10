import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ClarioLogo from './ClarioLogo.jsx'

const WORDS = ['décroche.', 'doute.', 'a une question.', 'a tout compris.']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function ChangingWord() {
  const [index, setIndex] = useState(0)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    let swap
    const timer = setInterval(() => {
      setHidden(true)
      swap = setTimeout(() => {
        setIndex((i) => (i + 1) % WORDS.length)
        setHidden(false)
      }, 400)
    }, 2600)
    return () => { clearInterval(timer); clearTimeout(swap) }
  }, [])
  return <span className={`ld-word${hidden ? ' hidden' : ''}`}>{WORDS[index]}</span>
}

/** Champ e-mail en pilule : étiquette flottante, contour vert citron, bouton rond →. */
function StartForm({ inputRef }) {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  function submit(e) {
    e.preventDefault()
    const clean = email.trim()
    if (!clean) return setError('Saisis ton adresse e-mail pour commencer.')
    if (!EMAIL_RE.test(clean)) return setError('Cette adresse e-mail ne semble pas valide.')
    setError('')
    navigate(`/prof/connexion?mode=inscription&email=${encodeURIComponent(clean)}`)
  }

  return (
    <form className="ld-start-form" onSubmit={submit} noValidate>
      <div className={`ld-email${error ? ' invalid' : ''}`}>
        <input
          ref={inputRef}
          id="ld-hero-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder=" "
          value={email}
          aria-invalid={!!error}
          aria-describedby="ld-hero-email-msg"
          onChange={(e) => { setEmail(e.target.value); if (error) setError('') }}
        />
        <label htmlFor="ld-hero-email">Saisissez votre adresse e-mail</label>
        <button type="submit" className="ld-email-go" aria-label="Créer mon espace prof avec cette adresse e-mail">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </div>
      {/* Hauteur réservée : le message n'insère rien dans la page */}
      <p id="ld-hero-email-msg" className="ld-email-msg" role="status" aria-live="polite">{error}</p>
    </form>
  )
}

// ---------- Carte « Lancez-vous gratuitement » : à sa place, puis flottante en bas de l'écran ----------
const FLOAT_AFTER = 40 // px défilés avant que la carte se détache
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const isPhone = () => window.matchMedia?.('(max-width: 640px)').matches

/**
 * Carte sombre d'inscription. Au chargement : sous la carte claire. Dès qu'on défile : barre
 * flottante en bas de l'écran (même élément : le champ garde sa saisie et son focus).
 * Le passage d'un état à l'autre glisse (FLIP, transform uniquement) ; l'emplacement garde
 * sa hauteur, donc rien ne bouge dans la page. Elle s'efface près de la section « Rejoindre »
 * et du pied de page, sauf si le visiteur est en train d'écrire.
 */
function StartCard() {
  const cardRef = useRef(null)
  const inputRef = useRef(null)
  const first = useRef(null)
  const [floating, setFloating] = useState(false)
  const [nearEnd, setNearEnd] = useState(false)
  const [typing, setTyping] = useState(false)
  const [phone, setPhone] = useState(isPhone)
  const [expanded, setExpanded] = useState(false)
  const [slotHeight, setSlotHeight] = useState(null)

  // Hauteur de l'emplacement (mesurée à sa place) : la page ne bouge pas quand la carte se détache
  useEffect(() => {
    const el = cardRef.current
    if (!el || floating) return undefined
    const ro = new ResizeObserver(() => setSlotHeight(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [floating])

  // Détachement dès qu'on défile, retour à sa place en haut de page
  useEffect(() => {
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next = window.scrollY > FLOAT_AFTER
        setFloating((cur) => {
          if (cur !== next && cardRef.current) first.current = cardRef.current.getBoundingClientRect()
          return next
        })
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])

  // Glissement entre les deux places (de l'ancienne position vers la nouvelle)
  useLayoutEffect(() => {
    const el = cardRef.current
    const from = first.current
    first.current = null
    if (!el || !from || reducedMotion()) return
    const to = el.getBoundingClientRect()
    const dx = from.left - to.left
    const dy = from.top - to.top
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
    el.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
      { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    )
  }, [floating])

  // Section « Rejoindre » ou pied de page visible : la barre s'efface (pas de doublon)
  useEffect(() => {
    const targets = [document.getElementById('rejoindre'), document.querySelector('.ld-footer')].filter(Boolean)
    if (!targets.length || !('IntersectionObserver' in window)) return undefined
    const seen = new Map()
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target, e.isIntersecting))
      setNearEnd([...seen.values()].some(Boolean))
    }, { rootMargin: '0px 0px -15% 0px' })
    targets.forEach((t) => io.observe(t))
    return () => io.disconnect()
  }, [])

  // Téléphone : barre compacte en mode flottant
  useEffect(() => {
    const m = window.matchMedia?.('(max-width: 640px)')
    if (!m) return undefined
    const onChange = (e) => setPhone(e.matches)
    m.addEventListener?.('change', onChange)
    return () => m.removeEventListener?.('change', onChange)
  }, [])
  useEffect(() => { if (!floating) setExpanded(false) }, [floating])

  const expand = useCallback(() => {
    setExpanded(true)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  const compact = floating && phone && !expanded
  // Jamais cachée pendant la saisie
  const away = floating && nearEnd && !typing

  return (
    <div className="ld-start-slot" style={slotHeight ? { minHeight: slotHeight } : undefined}>
      <div
        ref={cardRef}
        className={`ld-start-card${floating ? ' floating' : ''}${compact ? ' compact' : ''}${away ? ' away' : ''}`}
        aria-hidden={away || undefined}
        inert={away || undefined}
        onFocus={() => setTyping(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setTyping(false) }}
      >
        <div className="ld-in ld-d1">
          {compact && (
            <button type="button" className="ld-start-compact" onClick={expand} aria-expanded={false}>
              <span>Lancez-vous gratuitement</span>
              <span className="ld-email-go" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </span>
            </button>
          )}
          {/* Toujours présent (caché en mode compact) : la saisie n'est jamais perdue */}
          <div className="ld-start-body" hidden={compact}>
            <h2>Lancez-vous gratuitement</h2>
            <p className="ld-start-sub">Pour les enseignants · sans carte bancaire</p>
            <StartForm inputRef={inputRef} />
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- Fond animé : mosaïque de morceaux d'interface Clario ----------
const QR_SIZE = 11
// Motif de QR stylisé (déterministe) : trois carrés de repérage + modules pseudo-aléatoires
const inFinder = (x, y) => [[0, 0], [8, 0], [0, 8]].some(([fx, fy]) => x >= fx && x <= fx + 2 && y >= fy && y <= fy + 2)
const QR_CELLS = Array.from({ length: QR_SIZE * QR_SIZE }, (_, i) => {
  const x = i % QR_SIZE
  const y = Math.floor(i / QR_SIZE)
  return inFinder(x, y) || (x * 7 + y * 13 + x * y) % 5 < 2
})

const Tile = {
  question: (text, r1, r2) => (
    <div className="mz-tile mz-q">
      <p>{text}</p>
      <span className="mz-chips"><span>👍 {r1}</span><span>🤯 {r2}</span></span>
    </div>
  ),
  ring: (pct) => (
    <div className="mz-tile mz-ring">
      <span className="mz-kicker">Compréhension</span>
      <span className="mz-ring-circle" style={{ '--p': pct }}><b>{pct} %</b></span>
      <span className="mz-small">perdus</span>
    </div>
  ),
  qr: (code) => (
    <div className="mz-tile mz-qr">
      <span className="mz-qr-grid">{QR_CELLS.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</span>
      <b className="mz-code">{code}</b>
    </div>
  ),
  rise: () => (
    <div className="mz-tile mz-rise">
      <span className="mz-rise-badge">↑ Monte au rang 1</span>
      <p>Vous pouvez refaire l’exemple ?</p>
    </div>
  ),
  themes: () => (
    <div className="mz-tile mz-themes">
      <span className="mz-kicker">✦ Thèmes</span>
      <span className="mz-theme"><i style={{ background: '#C6F432' }} />Récursivité <em>Priorité 1</em></span>
      <span className="mz-theme"><i style={{ background: '#38BDF8' }} />Complexité</span>
      <span className="mz-theme"><i style={{ background: '#FBBF24' }} />Examen</span>
    </div>
  ),
  lost: () => (
    <div className="mz-tile mz-lost"><span>Je suis perdu 😵</span></div>
  ),
  live: (n) => (
    <div className="mz-tile mz-live"><i />{n} étudiants connectés</div>
  ),
}

const COLUMNS = [
  [Tile.question('C’est quoi la différence entre une pile et une file ?', 12, 8), Tile.ring(18), Tile.lost(), Tile.themes()],
  [Tile.qr('K7MXP4'), Tile.rise(), Tile.question('Ça tombe à l’examen ?', 21, 3), Tile.live(28)],
  [Tile.themes(), Tile.question('Pourquoi O(n log n) ?', 9, 14), Tile.ring(42), Tile.lost()],
  [Tile.live(64), Tile.question('Vous pouvez répéter la définition ?', 17, 5), Tile.qr('ABC234'), Tile.rise()],
  [Tile.rise(), Tile.lost(), Tile.question('On peut revoir le tri fusion ?', 6, 11), Tile.ring(7)],
]

function Mosaic({ paused }) {
  return (
    <div className={`ld-mosaic${paused ? ' paused' : ''}`} aria-hidden="true">
      <div className="ld-mosaic-tilt">
        {COLUMNS.map((tiles, c) => (
          <div key={c} className={`ld-mcol ${c % 2 ? 'down' : 'up'}`} style={{ '--dur': `${48 + c * 7}s` }}>
            {/* Contenu en double : la boucle est sans raccord (translateY de 0 à -50 %) */}
            <div className="ld-mcol-track">
              {[...tiles, ...tiles].map((tile, i) => <div key={i} className="ld-mcell">{tile}</div>)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Haut de la landing : deux cartes empilées (présentation, puis inscription par e-mail)
 * sur une mosaïque animée de l'interface. `heroRef` sert à la barre (bouton après le hero).
 */
export default function LandingHero({ heroRef, visible }) {
  const [paused, setPaused] = useState(false)
  return (
    <header id="haut" className="ld-hero2" ref={heroRef}>
      <Mosaic paused={paused || !visible} />
      <div className="ld-hero2-veil" aria-hidden="true" />

      <div className="ld-hero2-stack">
        <div className="ld-hero-card ld-in">
          <ClarioLogo theme="light" size={26} animated loop />
          <h1>Sachez quand votre amphi<br /><ChangingWord /></h1>
          <p>Les étudiants signalent anonymement qu'ils sont perdus et posent leurs questions. L'IA vous dit quoi réexpliquer, en direct.</p>
        </div>
        <StartCard />
        <a className="ld-hero-student ld-in ld-d2" href="#rejoindre">Étudiant ? Rejoindre une salle avec un code →</a>
      </div>

      <button
        type="button"
        className="ld-mosaic-toggle"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        aria-label={paused ? 'Relancer l’animation du fond' : 'Mettre en pause l’animation du fond'}
        title={paused ? 'Relancer l’animation' : 'Mettre en pause l’animation'}
      >
        {paused ? '▶' : '⏸'}
      </button>
    </header>
  )
}

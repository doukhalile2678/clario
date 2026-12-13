import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ClarioLogo from './ClarioLogo.jsx'
import GoogleButton from './GoogleButton.jsx'
import { continueWithGoogle, startTrial } from './googleAuth.js'
import { authErrorMessage } from './authErrors.js'

const WORDS = ['décroche.', 'doute.', 'a une question.', 'a tout compris.']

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

/**
 * Deux façons de commencer : tout de suite sans compte (essai), ou avec Google.
 * Pas de mot de passe ni d'inscription par e-mail.
 */
function StartActions() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState('') // '' | 'essai' | 'google'
  const [error, setError] = useState('')

  async function run(kind, action) {
    if (busy) return
    setBusy(kind)
    setError('')
    try {
      // Essai prêt, ou compte Google déjà connecté : on entre. Sinon, le navigateur part chez Google.
      if (await action()) navigate('/prof')
    } catch (e) {
      setBusy('')
      setError(authErrorMessage(e))
    }
  }

  return (
    <div className="ld-start-form">
      <div className="ld-start-actions">
        <button
          type="button"
          className="ld-start-trial"
          onClick={() => run('essai', startTrial)}
          disabled={!!busy}
        >
          {busy === 'essai' ? 'Préparation…' : 'Créer une salle maintenant, sans compte →'}
        </button>
        <GoogleButton
          className="ld-start-google"
          onClick={() => run('google', continueWithGoogle)}
          busy={busy === 'google'}
          disabled={!!busy}
        />
      </div>
      {/* Hauteur réservée : le message n'insère rien dans la page */}
      <p className="ld-email-msg" role="status" aria-live="polite">{error}</p>
    </div>
  )
}

// ---------- Carte « Ouvrez votre première salle » : à sa place, puis flottante en bas de l'écran ----------
const PHONE_QUERY = '(max-width: 639.98px)'

/**
 * Carte sombre « pour commencer », posée dans un emplacement (« slot ») qui garde toujours sa
 * hauteur. Un IntersectionObserver sur le slot ajoute data-docked quand il est sorti par le
 * haut de l'écran : la carte devient fixe en bas (passe du flou au net), puis reprend sa place
 * sans animation dès que le slot redevient visible. Rien sur téléphone. Aucun changement
 * d'état tant qu'un champ de saisie a le focus. Elle s'efface (200 ms) quand la section « Rejoindre »
 * ou le pied de page est visible.
 */
function StartCard() {
  const slotRef = useRef(null)
  const cardRef = useRef(null)

  useLayoutEffect(() => {
    const slot = slotRef.current
    const card = cardRef.current
    if (!slot || !card) return undefined

    // 1. Emplacement réservé : hauteur de la carte, fixée en min-height
    const measure = () => {
      if (slot.hasAttribute('data-docked')) return
      slot.style.minHeight = ''
      slot.style.minHeight = `${card.offsetHeight}px`
    }
    measure()
    document.fonts?.ready.then(measure)
    window.addEventListener('resize', measure)

    // 5. Entrée terminée : plus aucune transition de transform (retour immédiat)
    const ready = () => slot.setAttribute('data-ready', '')
    const readyTimer = setTimeout(ready, 1400)

    const phone = window.matchMedia(PHONE_QUERY)
    let outAbove = false // slot sorti par le haut
    let nearEnd = false // « Rejoindre » ou pied de page visible
    let focused = false

    const apply = () => {
      if (focused) return // 7. on garde l'état courant pendant la saisie
      const docked = outAbove && !phone.matches
      slot.toggleAttribute('data-docked', docked)
      slot.toggleAttribute('data-away', docked && nearEnd)
    }

    // 2. Déclenchement : le slot, pas la carte
    const slotIO = new IntersectionObserver(([entry]) => {
      outAbove = !entry.isIntersecting && entry.boundingClientRect.bottom < 0
      apply()
    })
    slotIO.observe(slot)

    // 8. Fin de page : la carte flottante s'efface
    const ends = [document.getElementById('rejoindre'), document.querySelector('.ld-footer')].filter(Boolean)
    const seen = new Map()
    const endIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target, e.isIntersecting))
      nearEnd = [...seen.values()].some(Boolean)
      apply()
    })
    ends.forEach((el) => endIO.observe(el))

    // Seule une saisie fige la carte (un bouton cliqué ne doit pas la bloquer)
    const onFocusIn = (e) => { if (e.target.matches?.('input, textarea')) focused = true }
    const onFocusOut = (e) => {
      if (card.contains(e.relatedTarget)) return
      focused = false
      apply()
    }
    card.addEventListener('focusin', onFocusIn)
    card.addEventListener('focusout', onFocusOut)
    phone.addEventListener('change', apply)

    return () => {
      slotIO.disconnect()
      endIO.disconnect()
      clearTimeout(readyTimer)
      window.removeEventListener('resize', measure)
      card.removeEventListener('focusin', onFocusIn)
      card.removeEventListener('focusout', onFocusOut)
      phone.removeEventListener('change', apply)
    }
  }, [])

  return (
    <div ref={slotRef} className="ld-start-slot">
      <div ref={cardRef} className="ld-start-card">
        <h2>Ouvrez votre première salle</h2>
        <p className="ld-start-sub">Gratuit · prêt en 30 secondes · sans inscription</p>
        <StartActions />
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
 * Haut de la landing : deux cartes empilées (présentation, puis « Ouvrez votre première salle »)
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

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { startTrial } from './googleAuth.js'
import { authErrorMessage } from './authErrors.js'
import { createRoom, profRoomPath, sessionPath, setCreatingRoom, startSession } from './profRooms.js'
import { HERO_FRAMES } from './landingShots.js'
import { cover, uncover } from './coverScreen.js'
import { useScene, useReducedMotionPref } from './landingMotion.js'

export const CREATE_INPUT_ID = 'lp-matiere'

/**
 * « Créer ma salle » ailleurs sur la page : remonte au champ du nom du cours.
 * Nom déjà écrit : la salle est créée tout de suite (toujours 1 champ + 1 clic jusqu'au QR).
 */
export function goToCreate(e) {
  const input = document.getElementById(CREATE_INPUT_ID)
  if (!input) return
  e?.preventDefault()
  if (input.value.trim()) { input.form?.requestSubmit(); return }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  input.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  input.focus({ preventScroll: true })
}

// Les mots du titre ; la ligne dessous est la jauge de l'amphi à ce moment-là
const WORDS = [['doute.', 34, '#e5a823'], ['a une question.', 22, '#8bb34c'], ['décroche.', 58, '#e2803a'], ['est perdu.', 82, '#d9573f'], ['a compris.', 100, '#6da642']]
const LONGEST = WORDS.reduce((a, w) => (w[0].length > a.length ? w[0] : a), '')
const EXAMPLES = { large: ['Introduction à l’algorithmique', 'Bases de données', 'Droit des affaires', 'Biologie cellulaire'], small: ['Maths', 'Droit', 'Réseaux', 'Biologie'] }
// Les 4 écrans du prof, avec la bulle qui les commente
const BUBBLES = [
  ['La pile d’appels bloque.', 'Vous savez quoi reprendre.', 5200],
  ['Le cours commence.', 'Les étudiants scannent le QR code.', 3200],
  ['12 étudiants sur 28 sont perdus.', 'Leurs questions arrivent.', 4000],
  ['L’IA lit les questions.', 'Elle les regroupe par thème.', 2200],
]
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Mot qui change dans le titre, lettre par lettre. Rien autour ne bouge (hauteur fixe, mot posé par-dessus). */
export function RotatingWord({ calm }) {
  const [list, setList] = useState([{ i: 0, key: 0, state: 'on' }])
  const [bar, setBar] = useState(calm ? 0 : -1)
  const ref = useRef(null)

  useEffect(() => {
    if (calm) return undefined
    let alive = true
    let visible = true
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    if (ref.current) io.observe(ref.current)
    const first = setTimeout(() => setBar(0), 900)
    ;(async () => {
      let wi = 0
      let key = 0
      for (;;) {
        await wait(wi === WORDS.length - 1 ? 3200 : 2100)
        while (alive && (!visible || document.hidden)) await wait(300)
        if (!alive) return
        wi = (wi + 1) % WORDS.length
        key += 1
        const k = key
        setList((l) => [...l.filter((w) => w.state !== 'out').map((w) => ({ ...w, state: 'out' })), { i: wi, key: k, state: 'in' }])
        setBar(wi)
        setTimeout(() => alive && setList((l) => l.filter((w) => w.state !== 'out')), 700)
      }
    })()
    return () => { alive = false; clearTimeout(first); io.disconnect() }
  }, [calm])

  // Le mot le plus long tient toujours dans la colonne : le mot qui change est réduit si besoin
  // (taille fixe pour tous les mots : rien ne bouge quand il change)
  const measure = useRef(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const m = measure.current
    const box = m?.parentElement
    if (!m || !box) return undefined
    const fit = () => {
      const w = m.getBoundingClientRect().width
      const avail = box.getBoundingClientRect().width
      if (w > 0 && avail > 0) setScale(Math.min(1, Math.floor((avail / w) * 1000) / 1000))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [])

  const g = bar < 0 ? null : WORDS[bar]
  return (
    <>
      <span className="lp-rot-measure" ref={measure} aria-hidden="true">{LONGEST}</span>
      <em className="lp-rot" ref={ref} style={{ fontSize: `${scale}em` }}>
        {list.map((w) => (
          <span key={w.key} className={`lp-rot-w${w.state === 'in' ? ' in' : ''}${w.state === 'out' ? ' out' : ''}`}>
            {[...WORDS[w.i][0]].map((c, k) => <span key={k} style={{ '--k': k }}>{c === ' ' ? ' ' : c}</span>)}
          </span>
        ))}
      </em>
      <span className="lp-rot-g"><i style={g ? { transform: `scaleX(${g[1] / 100})`, background: g[2] } : undefined} /></span>
    </>
  )
}

/** Exemples de cours qui s'écrivent dans le champ, jusqu'à ce qu'on clique dedans. */
function useTypedPlaceholder(calm) {
  const small = typeof window !== 'undefined' && window.innerWidth < 1200
  const ex = small ? EXAMPLES.small : EXAMPLES.large
  const [text, setText] = useState(`Ex. ${ex[0]}`)
  const stop = useRef(false)
  useEffect(() => {
    if (calm) return undefined
    let alive = true
    ;(async () => {
      await wait(3500)
      for (let k = 1; alive && !stop.current; k++) {
        const t = `Ex. ${ex[k % ex.length]}`
        for (let n = 5; n <= t.length && alive && !stop.current; n++) { setText(t.slice(0, n)); await wait(45) }
        await wait(2400)
      }
    })()
    return () => { alive = false }
  }, [calm])
  const onFocus = () => { stop.current = true; setText(`Ex. ${ex[0]}`) }
  return [text, onFocus]
}

/** Les vrais écrans du prof, l'un après l'autre (seulement quand ils sont visibles). */
function HeroShot({ calm }) {
  const ref = useRef(null)
  const bubble = useRef(null)
  const [at, setAt] = useState(0)
  // Images chargées au fur et à mesure : la suivante seulement quand la précédente s'affiche
  const [loaded, setLoaded] = useState(calm ? 1 : 2)
  useScene(ref, !calm, async (pause, alive) => {
    for (let n = 0; alive(); n = (n + 1) % HERO_FRAMES.length) {
      await pause(BUBBLES[n][2])
      if (!alive()) return
      const next = (n + 1) % HERO_FRAMES.length
      setAt(next)
      setLoaded((l) => Math.max(l, Math.min(HERO_FRAMES.length, next + 2)))
      bubble.current?.animate?.([{ scale: 0.85, opacity: 0.2 }, { scale: 1.04, opacity: 1 }, { scale: 1 }], { duration: 420, easing: 'ease-out' })
    }
  })
  return (
    <div className="lp-hero-visual">
      <div className="lp-glow" aria-hidden="true" />
      <figure className="lp-shot" ref={ref} aria-label="Aperçu de l’écran du prof dans Clario">
        <div className="lp-chrome" aria-hidden="true"><i /><i /><i /><span>clario-plum.vercel.app</span></div>
        <div className="lp-frames">
          {HERO_FRAMES.slice(0, loaded).map((f, k) => (
            <img
              key={f.src}
              className={k === at ? 'on' : ''}
              style={{ '--pos': f.pos }}
              src={f.src}
              width={f.width}
              height={f.height}
              alt={k === at ? f.alt : ''}
              aria-hidden={k === at ? undefined : true}
              decoding="async"
              fetchPriority={k === 0 ? 'high' : 'low'}
            />
          ))}
        </div>
      </figure>
      <div className="lp-bubble" ref={bubble} aria-hidden="true">
        <span className="lp-spark">✦</span>
        <span><span>{BUBBLES[at][0]}</span><br /><span className="lp-bubble-sub">{BUBBLES[at][1]}</span></span>
      </div>
    </div>
  )
}

/**
 * Haut de la landing (docs/maquettes-v3/landing-animee.html) : le titre à mots qui changent,
 * et le vrai parcours du prof. « Créer ma salle » : essai sans compte, salle (style Classique),
 * séance, puis l'écran du QR. Aucun écran intermédiaire. Le compte Google se fait plus tard.
 */
export default function LandingHero() {
  const calm = useReducedMotionPref()
  const { titre, setTitre, busy, error, setError, inputRef, submit } = useCreateRoom()
  const [placeholder, stopTyping] = useTypedPlaceholder(calm)

  return (
    <section className="lp-wrap lp-hero" id="haut">
      <div className="lp-hero-copy">
        <span className="lp-eyebrow"><i className="lp-dot" /> L’IA pédagogique qui écoute votre amphi</span>
        <h1>
          <span className="lp-sr">Sachez quand votre amphi doute, a une question, décroche, est perdu ou a compris.</span>
          <span className="lp-h1-vis" aria-hidden="true">
            <span className="lp-h1-start">Sachez quand votre amphi</span>
            <RotatingWord calm={calm} />
          </span>
        </h1>
        <p className="lp-lede">
          Clario vous montre ce que la salle n’ose pas dire. Les étudiants signalent anonymement quand ils bloquent,
          et l’IA fait remonter l’essentiel.
        </p>
        <form className="lp-create" onSubmit={submit} noValidate>
          <input
            ref={inputRef}
            id={CREATE_INPUT_ID}
            type="text"
            dir="auto"
            maxLength={200}
            autoComplete="off"
            aria-label="Nom du cours"
            aria-describedby="lp-create-msg"
            aria-invalid={error ? true : undefined}
            placeholder={placeholder}
            value={titre}
            onFocus={stopTyping}
            onChange={(e) => { setTitre(e.target.value); if (error) setError('') }}
            disabled={busy}
          />
          <button type="submit" className="lp-btn" disabled={busy}>
            {busy ? 'Création…' : <>Créer ma salle <span aria-hidden="true">→</span></>}
          </button>
        </form>
        {/* Hauteur réservée : le message n'insère rien dans la page */}
        <p id="lp-create-msg" className={`lp-create-msg${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'} aria-live="polite">
          {error || 'Gratuit, sans compte. Votre QR code s’affiche tout de suite.'}
        </p>
        <div className="lp-hero-actions">
          <a className="lp-btn lp-light" href="#demo">Voir comment ça marche <span aria-hidden="true">↘</span></a>
          <a className="lp-st-link" href="#rejoindre" data-code-link>Étudiant ? Entre ton code</a>
        </div>
        <div className="lp-microproof">
          <span><b className="lp-check">✓</b> Sans compte étudiant</span>
          <span><b className="lp-check">✓</b> Anonyme par défaut</span>
          <span><b className="lp-check">✓</b> En direct</span>
        </div>
      </div>
      <HeroShot calm={calm} />
    </section>
  )
}

/**
 * Le vrai parcours « Créer ma salle » (ordinateur et téléphone) : essai sans compte, salle (style
 * Classique), séance, puis l'écran du QR. Champ vide : message, et le champ est sélectionné.
 * Le bouton passe à « Création… », puis l'écran de transition recouvre tout jusqu'au QR (coverScreen.js) ;
 * une étape échoue : il disparaît et la landing montre le message sous le champ.
 */
export function useCreateRoom() {
  const navigate = useNavigate()
  const [titre, setTitre] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)
  // Sortie de la landing (ou abandon) : « / » peut de nouveau mener à « Mes salles »
  useEffect(() => () => setCreatingRoom(false), [])

  async function submit(e) {
    e.preventDefault()
    const name = titre.replace(/\s+/g, ' ').trim()
    if (busy) return
    // Champ vide : le bouton reste le bouton principal ; on montre ce qu'il manque
    if (!name) {
      setError('Écrivez d’abord le nom de votre cours.')
      inputRef.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    // Pendant la création (et tant qu'on reste ici après une erreur), / ne renvoie pas vers « Mes salles »
    setCreatingRoom(true)
    // « Création… » se voit un instant, puis l'écran de transition (thème de l'espace prof d'emblée)
    cover({ delay: 150, space: 'prof' })
    let target = null
    try {
      await startTrial()
      const { room, error: createError } = await createRoom(name)
      if (createError) throw new Error(createError)
      const startError = await startSession(room.id)
      // Salle créée mais séance pas démarrée : sa page, avec « Démarrer la séance »
      target = startError ? profRoomPath(room.id) : sessionPath(room.id)
    } catch (err) {
      uncover({ cancelled: true })
      setError(authErrorMessage(err))
      setBusy(false)
      return
    }
    // Sous l'écran de transition (tout de suite, même si tout a été très vite) ; il s'efface sur le QR
    cover({ space: 'prof' })
    navigate(target)
  }

  return { titre, setTitre, busy, error, setError, inputRef, submit }
}

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ClarioLogo from './ClarioLogo.jsx'
import GoogleButton from './GoogleButton.jsx'
import LandingHero, { CREATE_INPUT_ID, RotatingWord, goToCreate, useCreateRoom } from './LandingHero.jsx'
import { PHONE_FRAMES, ZOOMS } from './landingShots.js'
import { PHONE_SHOTS } from './landingPhoneShots.js'
import { useReducedMotionPref, useReveal, useScene, useSectionSpy } from './landingMotion.js'
import { continueWithGoogle } from './googleAuth.js'
import { authErrorMessage } from './authErrors.js'

const CONTACT_EMAIL = 'mba.clario.ai@gmail.com'
const CODE_INPUT_ID = 'lp-code'
const SECTIONS = ['prof', 'etudiants', 'comment']
// Codes de salle : 6 caractères, jamais I, L, O, 0 ni 1 (même alphabet que la base)
const CODE_RE = /^[A-HJKMNP-Z2-9]{6}$/
const cleanCode = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

/** « Je suis étudiant » : descend au champ du code et le sélectionne. */
function goToCode(e) {
  const input = document.getElementById(CODE_INPUT_ID)
  if (!input) return
  e?.preventDefault()
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  document.getElementById('rejoindre')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  input.focus({ preventScroll: true })
}

/** Barre du haut, collante ; menu ☰ au téléphone. */
function LandingNav({ phone = false }) {
  const [small, setSmall] = useState(false)
  const [open, setOpen] = useState(false)
  const here = useSectionSpy(SECTIONS)
  const burger = useRef(null)
  const nav = useRef(null)

  useEffect(() => {
    const onScroll = () => setSmall(window.scrollY > 30)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); burger.current?.focus() } }
    const onClick = (e) => { if (!nav.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('click', onClick) }
  }, [open])

  const close = () => setOpen(false)
  return (
    <header className={`lp-wrap lp-nav${small ? ' small' : ''}`} ref={nav}>
      <a className="lp-brand" href="#haut" aria-label="Clario AI, haut de la page"><ClarioLogo size={21} animated /></a>
      <nav className="lp-navlinks" aria-label="Navigation principale">
        <a href="#prof" className={here === 'prof' ? 'here' : ''}>Pour les profs</a>
        <a href="#etudiants" className={here === 'etudiants' ? 'here' : ''}>Pour les étudiants</a>
        <a href="#comment" className={here === 'comment' ? 'here' : ''}>Comment ça marche</a>
      </nav>
      <div className="lp-navright">
        <a className="lp-login lp-login-st" href="#rejoindre" onClick={goToCode}>Je suis étudiant</a>
        <Link className="lp-login" to="/prof">Mes salles</Link>
        {/* Téléphone : un seul bouton principal, sous le titre (pas dans la barre du haut) */}
        {!phone && <a className="lp-btn lp-nav-cta" href="#haut" onClick={goToCreate}>Créer ma salle <span aria-hidden="true">↗</span></a>}
        <button
          ref={burger}
          type="button"
          className="lp-burger"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="lp-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <i /><i />
        </button>
      </div>
      <nav className="lp-m-menu" id="lp-menu" aria-label="Menu" hidden={!open}>
        <a href="#rejoindre" onClick={(e) => { close(); goToCode(e) }}><b>Je suis étudiant</b><small>J’ai un code de salle</small></a>
        <Link to="/prof" onClick={close}><b>Mes salles</b><small>Je suis enseignant</small></Link>
        {phone ? (
          <>
            <a href="#comment" onClick={close}>Comment ça marche</a>
            <a href="#prof" onClick={close}>Ce que voit le prof</a>
            <a href="#etudiants" onClick={close}>Ce que voit l’étudiant</a>
          </>
        ) : (
          <>
            <a href="#prof" onClick={close}>Pour les profs</a>
            <a href="#etudiants" onClick={close}>Pour les étudiants</a>
            <a href="#comment" onClick={close}>Comment ça marche</a>
            <a href="#compte" onClick={close}>Avec ou sans compte</a>
          </>
        )}
      </nav>
    </header>
  )
}

/** Le parcours d'un étudiant, sur les vrais écrans de l'appli. */
function StudentPhone({ calm }) {
  const box = useRef(null)
  const tap = useRef(null)
  const [at, setAt] = useState(0)
  const [loaded, setLoaded] = useState(calm ? 1 : 2)
  useScene(box, !calm, async (pause, alive) => {
    for (let n = 0; n < PHONE_FRAMES.length && alive(); n++) {
      const f = PHONE_FRAMES[n]
      if (f.tap && tap.current) {
        const t = tap.current
        t.style.left = `${f.tap[0]}%`
        t.style.top = `${f.tap[1]}%`
        t.classList.remove('go')
        void t.offsetWidth
        t.classList.add('go')
        await pause(420)
      }
      if (!alive()) return
      setAt(n)
      setLoaded((l) => Math.max(l, Math.min(PHONE_FRAMES.length, n + 2)))
      await pause(f.hold)
    }
  })
  return (
    <div className="lp-phone-wrap" data-rv>
      <div className="lp-phone">
        <div className="lp-screen" ref={box}>
          {PHONE_FRAMES.slice(0, loaded).map((f, k) => (
            <img
              key={f.src}
              className={k === at ? 'on' : ''}
              src={f.src}
              width={f.width}
              height={f.height}
              alt={k === at ? f.alt : ''}
              aria-hidden={k === at ? undefined : true}
              loading="lazy"
              decoding="async"
            />
          ))}
          <i className="lp-tap" ref={tap} aria-hidden="true" />
        </div>
      </div>
      <p className="lp-step-now" aria-live="off">{PHONE_FRAMES[at].caption}</p>
    </div>
  )
}

/** Code de la salle : le vrai parcours étudiant (join = useJoin de Student.jsx). */
function JoinSection({ join }) {
  const [local, setLocal] = useState('')
  const message = local || join.error
  function submit(e) {
    e.preventDefault()
    const v = cleanCode(join.code)
    if (!CODE_RE.test(v)) {
      setLocal(v.length < 6 ? 'Il manque des caractères : le code en a 6.' : 'Vérifie le code : il ne contient jamais I, L, O, 0 ni 1.')
      document.getElementById(CODE_INPUT_ID)?.focus()
      return
    }
    join.submit()
  }
  function onPaste(e) {
    // Lien du QR collé (…/?code=ABC234) : on garde le code
    const k = /code=([a-z0-9]{6})/i.exec(e.clipboardData?.getData('text') ?? '')
    if (k) { e.preventDefault(); join.setCode(k[1].toUpperCase()); setLocal(''); join.setError?.('') }
  }
  return (
    <section className="lp-wrap" id="rejoindre">
      <div className="lp-join" data-rv>
        <div>
          <h2>Ton prof utilise Clario ?</h2>
          <p>Scanne le QR code au tableau, ou tape le code de la salle ici.</p>
        </div>
        <form onSubmit={submit} noValidate>
          <label htmlFor={CODE_INPUT_ID}>Code de la salle</label>
          <div className="lp-join-row">
            <input
              id={CODE_INPUT_ID}
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="ABC234"
              aria-describedby="lp-join-msg"
              aria-invalid={message ? true : undefined}
              value={join.code}
              onPaste={onPaste}
              onChange={(e) => { join.setCode(cleanCode(e.target.value)); setLocal(''); join.setError?.('') }}
            />
            <button className="lp-btn lp-dark" type="submit" disabled={join.busy}>{join.busy ? 'Connexion…' : 'Rejoindre'}</button>
          </div>
          <p id="lp-join-msg" className={message ? 'bad' : ''} role={message ? 'alert' : 'status'}>
            {message || '6 caractères, sans compte ni appli.'}
          </p>
        </form>
      </div>
    </section>
  )
}

/** « Avec Google » : la vraie connexion Google (bouton officiel), sans passer par une autre page. */
function GooglePlan() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function go() {
    setError('')
    setBusy(true)
    try {
      await continueWithGoogle()
    } catch (e) {
      setBusy(false)
      setError(authErrorMessage(e))
    }
  }
  return (
    <>
      <GoogleButton onClick={go} busy={busy} />
      {error
        ? <small className="lp-plan-error" role="alert">{error}</small>
        : <small role="status">{busy ? 'Redirection vers Google…' : 'Gratuit, sans mot de passe. Votre salle d’essai est ajoutée à votre compte.'}</small>}
    </>
  )
}

const FAQ = [
  ['Le prof peut-il savoir qui a posé une question ?', 'Non. Aucun nom ni adresse e-mail n’est demandé aux étudiants, et ni le prof ni la classe ne voient l’auteur d’une question.'],
  ['Et si quelqu’un écrit des insultes ?', 'Chaque question est vérifiée avant d’être affichée. Un message refusé n’apparaît pas à l’écran, et après 3 refus l’appareil est bloqué pour la séance. Vous pouvez aussi masquer une question vous-même.'],
  ['Qu’est-ce que l’IA reçoit ?', 'Le texte des questions de la séance, avec le nom de la matière et le sujet du jour, quand vous lancez l’analyse. Aucun nom, aucun e-mail, aucun code de salle.'],
  ['Faut-il installer une application ?', 'Non. Clario s’ouvre dans le navigateur, sur téléphone comme sur ordinateur.'],
  ['Puis-je éviter les émojis sur l’écran projeté ?', 'Oui. Vous choisissez des réactions en mots ou en émojis, et vous pouvez les masquer complètement sur l’écran projeté.'],
]

/**
 * Landing (docs/maquettes-v3/landing-animee.html), toujours claire.
 * Le prof crée sa salle en haut (vrai parcours, LandingHero) ; l'étudiant tape son code plus bas.
 * `join` = le parcours étudiant existant : { code, setCode, busy, error, setError, submit }
 */
function LandingDesktop({ join }) {
  const root = useRef(null)
  const calm = useReducedMotionPref()
  useReveal(root, calm)

  useEffect(() => {
    document.body.classList.add('landing-body')
    // Liens « Étudiant ? Entre ton code » du haut de page
    const links = [...document.querySelectorAll('[data-code-link]')]
    links.forEach((a) => a.addEventListener('click', goToCode))
    return () => {
      document.body.classList.remove('landing-body')
      links.forEach((a) => a.removeEventListener('click', goToCode))
    }
  }, [])

  return (
    <div className="lp" ref={root}>
      <LandingNav />
      <main>
        <LandingHero />

        <div className="lp-wrap lp-strip">
          {[['0 compte', 'à créer côté étudiant'], ['1 clic', 'pour lancer votre salle'], ['100 %', 'anonyme par conception'], ['En direct', 'du premier au dernier rang']].map(([b, s], i) => (
            <div className="lp-metric" data-rv style={{ '--d': i }} key={b}><b>{b}</b><span>{s}</span></div>
          ))}
        </div>

        <section className="lp-wrap lp-section" id="prof">
          <div className="lp-section-head" data-rv>
            <span className="lp-eyebrow">Pensé pour le rythme d’un vrai cours</span>
            <h2 className="lp-title">Votre amphi vous répond.<br />Enfin.</h2>
            <p>Repérez les moments de décrochage, prenez les questions qui comptent et gagnez du temps sur le tri.</p>
          </div>
          <div className="lp-features">
            <article className="lp-feature" data-rv style={{ '--d': 0 }}>
              <div className="lp-ficon" aria-hidden="true">◉</div>
              <h3>Un signal clair, en temps réel</h3>
              <p>Un bouton « Je suis perdu » sur chaque téléphone. Le niveau de compréhension évolue sous vos yeux, sans interrompre le cours.</p>
              <ul className="lp-facts"><li>Vert, orange, rouge : lisible de loin</li><li>Un signal s’efface après 2 minutes</li></ul>
            </article>
            <article className="lp-feature" data-rv style={{ '--d': 1 }}>
              <div className="lp-ficon" aria-hidden="true">↗</div>
              <h3>Les bonnes questions d’abord</h3>
              <p>Questions anonymes, réactions de la classe : les incompréhensions partagées remontent en haut de la liste.</p>
              <ul className="lp-facts"><li>🤯 « Pas compris » compte double</li><li>Les messages insultants sont bloqués</li></ul>
            </article>
            <article className="lp-feature" data-rv style={{ '--d': 2 }}>
              <div className="lp-ficon" aria-hidden="true">✦</div>
              <h3>L’IA range, vous enseignez</h3>
              <p>En un clic sur « Analyser avec l’IA », les questions sont regroupées par thème et résumées. Vous savez où reprendre, sans tout lire.</p>
              <ul className="lp-facts"><li>Jusqu’à 8 thèmes, du plus urgent au moins urgent</li><li>Organisation et hors sujet mis à part</li></ul>
            </article>
          </div>
        </section>

        <section className="lp-wrap" id="demo">
          <div className="lp-demo">
            <div data-rv>
              <span className="lp-eyebrow">Le bon signal au bon moment</span>
              <h2 className="lp-title">Voyez le blocage avant qu’il ne devienne un retard.</h2>
              <p>Une jauge lisible, des questions qui remontent, des thèmes préparés pour vous. Clario donne une place à ceux qui n’osent pas lever la main.</p>
              <a className="lp-btn lp-dark" href="#haut" onClick={goToCreate}>Créer une salle test <span aria-hidden="true">→</span></a>
            </div>
            <div className="lp-zooms">
              {ZOOMS.map((z, i) => (
                <img key={z.src} data-rv style={{ '--d': i }} src={z.src} width={z.width} height={z.height} alt={z.alt} loading="lazy" decoding="async" />
              ))}
            </div>
          </div>
        </section>

        <section className="lp-how lp-section" id="comment">
          <div className="lp-wrap">
            <div className="lp-section-head" data-rv>
              <span className="lp-eyebrow">Simple pour tout le monde</span>
              <h2 className="lp-title">En cours, ça prend<br />moins d’une minute.</h2>
              <p>Pas d’installation, pas de friction. Vous gardez le fil du cours.</p>
            </div>
            <div className="lp-steps">
              {[
                ['01 — L’ENSEIGNANT', 'Lancez votre salle', 'Entrez le nom du cours. Clario affiche aussitôt un QR code et un code de salle.'],
                ['02 — L’ÉTUDIANT', 'La classe participe', 'Un scan suffit pour signaler un blocage ou poser une question, sans compte et sans nom.'],
                ['03 — ENSEMBLE', 'Reprenez au bon endroit', 'Vous voyez les signaux et les questions prioritaires pour ajuster votre explication.'],
              ].map(([n, t, p], i) => (
                <article className="lp-step" data-rv style={{ '--d': i }} key={n}><div className="lp-step-num">{n}</div><h3>{t}</h3><p>{p}</p></article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-wrap lp-section lp-student" id="etudiants">
          <StudentPhone calm={calm} />
          <div>
            <span className="lp-eyebrow">Et pour les étudiants ?</span>
            <h2 className="lp-title" data-rv>Être entendu,<br />sans lever la main.</h2>
            <p className="lp-student-lead">Une question rapide, un signal discret. Chacun peut participer à son rythme, même au fond de l’amphi.</p>
            <div className="lp-student-points">
              {[
                ['Vraiment anonyme', 'Pas de compte, pas de nom. Ni le prof ni la classe ne savent qui a écrit.'],
                ['Prévenu quand le prof répond', 'Un message s’affiche dès que ta question est répondue.'],
                ['Tout reste dans « Mes questions »', 'Tes questions et l’historique du cours, sur ton téléphone, pour réviser.'],
              ].map(([b, s], i) => (
                <div className="lp-student-point" data-rv style={{ '--d': i }} key={b}><span className="lp-check" aria-hidden="true">✓</span><div><b>{b}</b><small>{s}</small></div></div>
              ))}
            </div>
          </div>
        </section>

        <JoinSection join={join} />

        <section className="lp-wrap lp-section" id="compte">
          <div className="lp-section-head" data-rv>
            <h2 className="lp-title">Essayez sans compte.<br />Gardez tout avec Google.</h2>
            <p>Créez une salle tout de suite. Si elle vous plaît, un clic suffit pour la garder : vos séances et vos questions vous suivent.</p>
          </div>
          <div className="lp-plans">
            <article className="lp-plan" data-rv style={{ '--d': 0 }}>
              <h3>Sans compte</h3>
              <p>Pour essayer dans votre prochain cours.</p>
              <ul>
                <li>Une salle à la fois</li>
                <li>Active 3 h à partir de la première séance</li>
                <li>3 analyses IA</li>
                <li>Gardée sur cet appareil, puis supprimée 7 jours après l’essai</li>
              </ul>
              <a className="lp-btn lp-light" href="#haut" onClick={goToCreate}>Créer une salle d’essai</a>
            </article>
            <article className="lp-plan best" data-rv style={{ '--d': 1 }}>
              <h3>Avec Google</h3>
              <p>Pour vos cours de toute l’année.</p>
              <ul>
                <li>Une salle par matière, avec le même code toute l’année</li>
                <li>20 analyses IA par jour</li>
                <li>L’historique de chaque séance</li>
                <li>Vos salles sur tous vos appareils</li>
              </ul>
              <GooglePlan />
            </article>
          </div>
        </section>

        <section className="lp-wrap lp-faq" id="questions">
          <h2 className="lp-title" data-rv>Ce qu’on nous demande</h2>
          <div data-rv>
            {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </section>

        <section className="lp-wrap lp-section" id="creer">
          <div className="lp-cta" data-rv>
            <h2>Un cours plus clair<br />commence ici.</h2>
            <p>Créez votre première salle et voyez ce que votre amphi n’ose pas toujours vous dire.</p>
            <a className="lp-btn" href="#haut" onClick={goToCreate}>Créer ma salle gratuitement <span aria-hidden="true">→</span></a>
            <div className="lp-cta-note">Sans compte · Gratuit pour commencer</div>
          </div>
        </section>
      </main>

      <footer className="lp-wrap lp-footer">
        <a className="lp-brand" href="#haut" aria-label="Clario AI, haut de la page"><ClarioLogo size={21} /></a>
        <span>L’IA qui aide la classe à se comprendre.</span>
        <nav className="lp-foot-links" aria-label="Liens du bas de page">
          <a href="#rejoindre" onClick={goToCode}>Étudiants</a>
          <Link to="/prof/connexion">Enseignants</Link>
          <Link to="/confidentialite">Confidentialité</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>Nous écrire</a>
        </nav>
      </footer>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------
// Téléphone (≤ 600 px) : une landing pensée pour le téléphone, pas la version ordinateur rétrécie.
// Un seul bouton principal (sous le titre), 3 étapes, une capture de téléphone par section, le code.
// La version ordinateur (LandingDesktop) n'est pas rendue à ces largeurs.
// ---------------------------------------------------------------------------------------------------
const PHONE_QUERY = '(max-width: 600px)'

function usePhoneLayout() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY).matches)
  useEffect(() => {
    const m = window.matchMedia?.(PHONE_QUERY)
    if (!m) return undefined
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return phone
}

/**
 * Landing (docs/maquettes-v3/landing-animee.html), toujours claire ; version téléphone à part.
 * `join` = le parcours étudiant existant : { code, setCode, busy, error, setError, submit }
 */
export default function Landing({ join }) {
  return usePhoneLayout() ? <LandingPhone join={join} /> : <LandingDesktop join={join} />
}

/** Un écran de l'appli pris sur téléphone (jamais une capture d'ordinateur), dans un cadre simple ; légende facultative. */
function PhoneShot({ shot }) {
  return (
    <figure className="lpm-shot" data-rv>
      <div className="lpm-frame">
        <img src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} loading="lazy" decoding="async" />
      </div>
      {shot.caption && <figcaption>{shot.caption}</figcaption>}
    </figure>
  )
}

const PHONE_STEPS = [
  ['Vous', 'Écrivez le nom du cours : le QR code s’affiche.'],
  ['Les étudiants', 'Ils scannent, sans compte ni nom, et disent quand ils bloquent.'],
  ['Ensemble', 'Vous voyez où ça coince et reprenez au bon endroit.'],
]

function LandingPhone({ join }) {
  const root = useRef(null)
  const calm = useReducedMotionPref()
  useReveal(root, calm)
  const { titre, setTitre, busy, error, setError, inputRef, submit } = useCreateRoom()

  useEffect(() => {
    document.body.classList.add('landing-body')
    return () => document.body.classList.remove('landing-body')
  }, [])

  return (
    <div className="lp lpm" ref={root}>
      <LandingNav phone />
      <main>
        <section className="lp-wrap lpm-hero" id="haut">
          <h1>
            <span className="lp-sr">Sachez quand votre amphi doute, a une question, décroche, est perdu ou a compris.</span>
            <span className="lp-h1-vis" aria-hidden="true">
              <span className="lp-h1-start">Sachez quand votre amphi</span>
              <RotatingWord calm={calm} />
            </span>
          </h1>
          <p className="lpm-lede">Vos étudiants signalent, sans se montrer, quand ils bloquent. L’IA fait remonter l’essentiel.</p>
          <form className="lpm-create" onSubmit={submit} noValidate>
            <label className="lpm-label" htmlFor={CREATE_INPUT_ID}>Nom du cours</label>
            <input
              ref={inputRef}
              id={CREATE_INPUT_ID}
              type="text"
              dir="auto"
              maxLength={200}
              autoComplete="off"
              enterKeyHint="go"
              aria-describedby="lp-create-msg"
              aria-invalid={error ? true : undefined}
              placeholder="Ex. : Biologie L1"
              value={titre}
              onChange={(e) => { setTitre(e.target.value); if (error) setError('') }}
              disabled={busy}
            />
            <button type="submit" className="lp-btn" disabled={busy}>
              {busy ? 'Ouverture…' : <>Créer ma salle <span aria-hidden="true">→</span></>}
            </button>
          </form>
          <p id="lp-create-msg" className={`lpm-msg${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'} aria-live="polite">
            {error || 'Gratuit, sans compte. Votre QR code s’affiche tout de suite.'}
          </p>
          <a className="lpm-st-link" href="#rejoindre" onClick={goToCode}>Étudiant ? Entre ton code</a>
        </section>

        <section className="lp-wrap lpm-section" id="comment">
          <h2 data-rv>Comment ça marche</h2>
          <ol className="lpm-steps" data-rv>
            {PHONE_STEPS.map(([who, what]) => <li key={who}><b>{who}</b><span>{what}</span></li>)}
          </ol>
          <PhoneShot shot={PHONE_SHOTS.qr} />
        </section>

        <section className="lp-wrap lpm-section" id="prof">
          <h2 data-rv>Ce que vous voyez</h2>
          <p className="lpm-p" data-rv>La part d’étudiants perdus, en direct, et leurs questions rangées par l’IA, du thème le plus urgent au moins urgent.</p>
          <PhoneShot shot={PHONE_SHOTS.prof} />
        </section>

        <section className="lp-wrap lpm-section" id="etudiants">
          <h2 data-rv>Ce que voit l’étudiant</h2>
          <p className="lpm-p" data-rv>Un grand bouton « Je suis perdu » et ses questions, sans son nom. Il est prévenu quand vous répondez.</p>
          <PhoneShot shot={PHONE_SHOTS.etudiant} />
        </section>

        <JoinSection join={join} />
      </main>

      <footer className="lp-wrap lpm-footer">
        <a className="lp-brand" href="#haut" aria-label="Clario AI, haut de la page"><ClarioLogo size={21} /></a>
        <nav className="lpm-foot-links" aria-label="Liens du bas de page">
          <Link to="/prof/connexion">Enseignants</Link>
          <Link to="/confidentialite">Confidentialité</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>Nous écrire</a>
        </nav>
      </footer>
    </div>
  )
}

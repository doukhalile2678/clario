import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ClarioLogo from './ClarioLogo.jsx'
import { RingDemo, WallDemo, AnalysisDemo } from './LandingDemos.jsx'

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

function Points({ items }) {
  return (
    <div className="ld-points">
      {items.map((t) => <span key={t}><span className="ld-arrow">→ </span>{t}</span>)}
    </div>
  )
}

/**
 * Landing page sombre (docs/landing-reference.html).
 * `join` = le parcours étudiant existant : { code, setCode, busy, error, submit }
 */
export default function Landing({ join }) {
  useEffect(() => {
    document.body.classList.add('landing-body')
    return () => document.body.classList.remove('landing-body')
  }, [])

  return (
    <div className="ld">
      <nav className="ld-nav">
        <div className="ld-wrap ld-nav-inner">
          <a href="#haut" className="ld-logo" aria-label="Clario AI, haut de la page">
            <ClarioLogo size={24} animated />
          </a>
          <div className="ld-links">
            <a href="#prof">Pour les profs</a>
            <a href="#etudiants">Pour les étudiants</a>
            <a href="#rejoindre">Rejoindre</a>
          </div>
          <Link className="ld-btn ld-btn-sm" to="/prof/connexion?mode=inscription">Créer mon espace prof</Link>
        </div>
      </nav>

      <header id="haut" className="ld-hero">
        <div className="ld-wrap ld-hero-inner">
          {/* Le déclic : la spirale se dénoue et s'allume, en boucle */}
          <div className="ld-in ld-hero-logo">
            <ClarioLogo symbolOnly size={96} animated loop />
          </div>
          <h1 className="ld-in">Sachez quand votre amphi<br /><ChangingWord /></h1>
          <p className="ld-in ld-d1 ld-lead">
            Les étudiants signalent anonymement qu'ils sont perdus et posent leurs questions. L'IA vous dit quoi réexpliquer, en direct.
          </p>
          <div className="ld-in ld-d2 ld-cta">
            <Link className="ld-btn" to="/prof/connexion?mode=inscription">Créer mon espace prof</Link>
            <a className="ld-btn2" href="#rejoindre">Rejoindre une salle</a>
          </div>
        </div>
      </header>

      <section id="prof" className="ld-section">
        <div className="ld-wrap">
          <h2 className="ld-rev ld-h2">Tout ce que l'estrade<br />vous cache.</h2>

          <div className="ld-rev ld-row">
            <RingDemo />
            <div className="ld-text">
              <h3>Une jauge qui ne ment pas</h3>
              <p>Un bouton « Je suis perdu » sur chaque téléphone. Vous voyez le décrochage au moment où il arrive.</p>
              <Points items={['Mise à jour en temps réel', 'Vert, orange, rouge : lisible de loin', 'Un signal expire après 2 minutes']} />
            </div>
          </div>

          <div className="ld-rev ld-row reverse">
            <div className="ld-text">
              <h3>Les questions qui comptent remontent</h3>
              <p>Questions anonymes, réactions emoji : la plus partagée passe en tête, sous vos yeux.</p>
              <Points items={['Personne ne sait qui a demandé quoi', '🤯 compte double dans le classement', 'Réactions qui flottent à l’écran']} />
            </div>
            <WallDemo />
          </div>

          <div className="ld-rev ld-row">
            <AnalysisDemo />
            <div className="ld-text">
              <h3>L'IA fait le tri pour vous</h3>
              <p>Un clic sur « Analyser » : les questions sont regroupées par thème et classées par priorité.</p>
              <Points items={['Jusqu’à 8 thèmes, résumés en une phrase', 'Les hors-sujet mis de côté', 'Relancez l’analyse quand vous voulez']} />
            </div>
          </div>
        </div>
      </section>

      <div className="ld-stats">
        <div className="ld-wrap ld-stats-grid">
          <div><strong>0</strong><span>compte à créer pour les étudiants</span></div>
          <div><strong>30 s</strong><span>pour ouvrir une salle</span></div>
          <div><strong>100 %</strong><span>anonyme</span></div>
          <div><strong>1 clic</strong><span>pour l'analyse IA</span></div>
        </div>
      </div>

      <section id="etudiants" className="ld-section">
        <div className="ld-rev ld-wrap">
          <h2 className="ld-h2">Et pour les étudiants ?</h2>
          <p className="ld-sub">Être entendu sans lever la main, et repartir avec ce qu'il faut réviser.</p>
          <div className="ld-cards">
            <div className="ld-lift"><div className="ld-card-head"><span className="ld-card-title">✓ Question traitée</span></div><p>Une notification quand le prof répond à ta question.</p></div>
            <div className="ld-lift"><div className="ld-card-head"><span className="ld-card-title">✦ Résumé IA</span><span className="ld-soon">Bientôt</span></div><p>Après le cours, ce que la classe n'a pas compris, expliqué simplement.</p></div>
            <div className="ld-lift"><div className="ld-card-head"><span className="ld-card-title">⟲ Mes questions</span></div><p>L'historique de tes questions et des réponses, sur ton téléphone.</p></div>
          </div>
        </div>
      </section>

      <section id="rejoindre" className="ld-section ld-center">
        <div className="ld-rev ld-wrap">
          <h2 className="ld-h2">Rejoins ton cours en 3 étapes.</h2>
          <p className="ld-sub ld-sub-center">Pas d'appli à installer, pas de compte.</p>
          <div className="ld-steps">
            <div><span className="ld-step-num">01</span><h4>Scanne le QR code</h4><p>Ou tape le code affiché au tableau.</p></div>
            <div><span className="ld-step-num">02</span><h4>Signale et questionne</h4><p>« Je suis perdu », une question, un emoji.</p></div>
            <div><span className="ld-step-num">03</span><h4>Suis la réponse</h4><p>Le prof voit ta question et réexplique.</p></div>
          </div>
          <form className="ld-form" onSubmit={(e) => { e.preventDefault(); join.submit() }}>
            <label className="ld-field">
              <span className="ld-sr">Code de la salle</span>
              <input
                type="text"
                maxLength={6}
                autoComplete="off"
                placeholder="Code de la salle (ex. K7MXP4)"
                value={join.code}
                onChange={(e) => join.setCode(e.target.value.toUpperCase())}
              />
            </label>
            <button className="ld-btn" type="submit" disabled={join.busy || join.code.trim().length !== 6}>
              {join.busy ? 'Connexion…' : 'Rejoindre'}
            </button>
          </form>
          {join.error && <p className="ld-error" role="alert">{join.error}</p>}
          <p className="ld-teacher"><Link to="/prof">Vous êtes enseignant·e ?</Link></p>
        </div>
      </section>

      <footer className="ld-footer">
        <div className="ld-wrap ld-footer-inner">
          <span className="ld-footer-logo"><ClarioLogo size={18} /></span>
          <span>L'assistant IA qui dit au prof ce que la salle n'a pas compris.</span>
        </div>
      </footer>
    </div>
  )
}

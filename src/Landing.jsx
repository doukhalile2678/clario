import { useEffect, useState } from 'react'
import Logo, { SLOGAN } from './Logo.jsx'
import LostRing from './LostRing.jsx'

// Données factices pour l'aperçu animé (aucune base de données)
const QUESTIONS = [
  { id: 'a', texte: 'Pourquoi faut-il un cas de base dans une fonction récursive ?', before: { '👍': 6, '🤯': 2 }, after: { '👍': 7, '🤯': 2 } },
  { id: 'b', texte: 'C’est quoi la différence entre récursif et itératif ?', before: { '👍': 4, '💡': 1 }, after: { '👍': 4, '💡': 2 } },
  { id: 'c', texte: 'Que se passe-t-il dans la pile d’appels ?', before: { '🔥': 2 }, after: { '🔥': 3 } },
  { id: 'd', texte: 'Je ne comprends pas comment factorielle(3) se déroule étape par étape', before: { '👍': 1 }, after: { '👍': 5, '🤯': 6, '🔥': 2 } },
]
const EMOJIS = ['👍', '🤯', '🔥', '💡']
const FLOATERS = ['🤯', '👍', '🔥', '🤯', '💡', '👍', '🤯']

const STEPS = [
  { id: '1', title: 'Le prof ouvre une salle', text: 'Un clic, et il projette le QR code. Aucune préparation.' },
  { id: '2', title: 'Les étudiants s’expriment', text: 'Ils signalent « Je suis perdu », posent leurs questions et réagissent, de façon anonyme.' },
  { id: '3', title: 'L’IA fait le tri', text: 'Elle regroupe les questions par thème et indique les priorités à réexpliquer.' },
]
const WHY = [
  { title: 'Un signal continu', text: 'Le prof voit en direct la part de la salle qui décroche, pas seulement à la fin.' },
  { title: 'Zéro préparation', text: 'Pas de quiz à écrire : on crée la salle et on projette le QR code.' },
  { title: '100 % anonyme', text: 'Personne ne voit qui a posé quelle question, pas même le prof.' },
  { title: 'Pensé pour les grands amphis', text: '200 étudiants, des dizaines de questions : l’IA les résume en quelques thèmes.' },
]
const SUPABASE = [
  { title: 'Auth anonyme', text: 'Les étudiants rejoignent sans compte ; le prof se connecte par email.' },
  { title: 'Realtime', text: 'Signaux, questions et réactions arrivent en direct sur l’écran projeté.' },
  { title: 'Row Level Security', text: 'Chaque salle est cloisonnée, et l’auteur d’une question reste illisible.' },
  { title: 'Edge Function + IA', text: 'Une fonction appelle Groq pour regrouper les questions par thème.' },
  { title: 'Postgres', text: 'Vues, fonctions et droits par colonne font le gros du travail.' },
]

function Preview() {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % 2), 3500)
    return () => clearInterval(t)
  }, [])

  const score = (c) => Object.entries(c).reduce((n, [e, v]) => n + v * (e === '🤯' ? 2 : 1), 0)
  const list = QUESTIONS
    .map((q) => ({ ...q, counts: step ? q.after : q.before }))
    .sort((a, b) => score(b.counts) - score(a.counts))
  const pct = step ? 58 : 12

  return (
    <div className="preview" aria-label="Aperçu de l'écran du prof">
      <div className="preview-bar">
        <Logo size="sm" />
        <span className="preview-live"><i /> En direct</span>
      </div>
      <div className="preview-body">
        <div className="preview-ring">
          <LostRing lost={Math.round(pct * 2)} total={200} />
        </div>
        <ol className="preview-wall">
          {list.map((q, i) => {
            const rising = step === 1 && q.id === 'd'
            return (
              <li key={`${q.id}-${step}`} className={`pv-item${i === 0 ? ' first' : ''}${rising ? ' rising' : ''}`}>
                <span className="pv-rank">{i === 0 ? '👑' : i + 1}</span>
                <div className="pv-main">
                  {rising && <span className="pv-badge up">↑ Monte au rang 1</span>}
                  {!rising && i === 0 && <span className="pv-badge prio">Priorité</span>}
                  <p>{q.texte}</p>
                  <div className="pv-chips">
                    {EMOJIS.filter((e) => q.counts[e]).map((e) => (
                      <span key={e} className="pv-chip">{e} {q.counts[e]}</span>
                    ))}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </div>
      <div className="preview-floats" aria-hidden="true">
        {FLOATERS.map((e, i) => (
          <span key={i} style={{ '--d': `${i * 0.55}s`, '--x': `${(i * 23) % 70}px` }}>{e}</span>
        ))}
      </div>
    </div>
  )
}

export default function Landing({ children }) {
  function scrollToJoin() {
    document.getElementById('rejoindre')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => document.querySelector('#rejoindre input')?.focus({ preventScroll: true }), 500)
  }

  return (
    <div className="landing">
      <section className="lp-hero">
        <Logo size="lg" />
        <h1>Dans un amphi de 200, personne n'ose dire qu'il est perdu.</h1>
        <p className="lp-slogan">{SLOGAN}</p>
        <div className="lp-cta">
          <button onClick={scrollToJoin} className="lp-primary">Rejoindre une salle</button>
          <a className="lp-secondary" href="/prof">Essayer la démo prof</a>
        </div>
      </section>

      <section className="lp-section">
        <Preview />
      </section>

      <section className="lp-section">
        <h2>Comment ça marche</h2>
        <div className="lp-grid three">
          {STEPS.map((s) => (
            <article key={s.id} className="lp-card">
              <span className="lp-num">{s.id}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section">
        <h2>Pourquoi c'est différent</h2>
        <div className="lp-grid two">
          {WHY.map((w) => (
            <article key={w.title} className="lp-card">
              <h3>{w.title}</h3>
              <p>{w.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section">
        <h2>Propulsé par Supabase</h2>
        <div className="lp-grid three">
          {SUPABASE.map((f) => (
            <article key={f.title} className="lp-card small">
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section lp-join" id="rejoindre">
        <h2>Rejoindre une salle</h2>
        {children}
      </section>
    </div>
  )
}

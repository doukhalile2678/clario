import { useState } from 'react'
import { presentIds, reactionText } from './reactions.js'
import { rankThemes, splitThemes } from './themeUtils.js'

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/** « 1 h 30 », « 45 min » */
export function formatDuration(startIso, endIso) {
  const minutes = Math.max(0, Math.round((new Date(endIso) - new Date(startIso)) / 60000))
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

export const pctOf = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0)

/**
 * Historique des séances côté prof : le bilan de la salle en tête, puis une ligne par séance
 * terminée (avec au moins une question), repliée par défaut (chaque séance s'ouvre au clic).
 * Avec onToggle, la séance dépliée vient de l'extérieur (adresse ?seance=ID) :
 * openId absent ou null = tout replié.
 */
export default function ProfSessionHistory({ sessions, questions, reactions, themes, openId: openProp, onToggle, labels = 'emoji' }) {
  // Une séance terminée sans aucune question n'est ni listée, ni comptée, ni numérotée
  const asked = new Set(questions.map((q) => q.session_id))
  const kept = sessions.filter((s) => !s.ended_at || asked.has(s.id))
  const ordered = [...kept].sort((a, b) => new Date(a.started_at) - new Date(b.started_at))
  const numbers = new Map(ordered.map((s, i) => [s.id, i + 1]))
  const past = kept.filter((s) => s.ended_at) // déjà triées : la plus récente d'abord
  const [openLocal, setOpenLocal] = useState(null)
  const openId = onToggle ? openProp ?? null : openLocal
  const setOpenId = onToggle ?? setOpenLocal

  const visible = questions.filter((q) => !q.hidden_at && past.some((s) => s.id === q.session_id))
  const doneTotal = visible.filter((q) => q.answered_at).length

  return (
    <section className="surface pf-history">
      <div className="pf-history-head">
        <h2>Historique des séances</h2>
        <span className="pf-muted">
          {plural(past.length, 'séance')} · {plural(visible.length, 'question')} · {pctOf(doneTotal, visible.length)} % répondues
        </span>
      </div>

      {past.length === 0 && <p className="pf-history-empty">Aucune séance terminée pour l'instant.</p>}

      {past.map((s) => {
        const qs = questions.filter((q) => q.session_id === s.id)
        const shown = qs.filter((q) => !q.hidden_at)
        const done = shown.filter((q) => q.answered_at).length
        const open = openId === s.id
        const d = new Date(s.started_at)
        const ofSession = themes.filter((t) => t.session_id === s.id)
        const sessionThemes = rankThemes(ofSession, reactions)
        const { organisation, offTopic } = splitThemes(ofSession)
        const peak = s.peak_lost_pct
        return (
          <div key={s.id} className={`pf-session${open ? ' open' : ''}`}>
            <button
              type="button"
              className="pf-session-row"
              aria-expanded={open}
              aria-controls={open ? `pf-session-${s.id}` : undefined}
              aria-label={`${open ? 'Masquer' : 'Afficher'} les questions de la séance du ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`}
              onClick={() => setOpenId(open ? null : s.id)}
            >
              <span className="pf-date">
                <b>{d.getDate()}</b>
                <span>{d.toLocaleDateString('fr-FR', { month: 'short' })}</span>
              </span>
              <span className="pf-session-main">
                <span className="pf-session-title">Séance {numbers.get(s.id)} · {formatDuration(s.started_at, s.ended_at)}</span>
                {s.subject && <span className="pf-session-subject" dir="auto">{s.subject}</span>}
                <span className="pf-muted pf-session-meta">
                  {plural(shown.length, 'question')} · {plural(done, 'répondue')}
                  {typeof peak === 'number' && ` · pic de ${peak} % de perdus`}
                </span>
              </span>
              <svg className="pf-chevron" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
            </button>

            {open && (
              <div className="pf-session-body" id={`pf-session-${s.id}`}>
                {(sessionThemes.length > 0 || organisation.length > 0 || offTopic.length > 0) && (
                  <div className="pf-theme-chips">
                    {sessionThemes.map((t) => (
                      <span key={t.id} className="pf-theme-chip" style={{ background: t.color.bg, color: t.color.fg }}>{t.titre}</span>
                    ))}
                    {organisation.length > 0 && (
                      <span className="pf-theme-chip pf-theme-chip-muted">Organisation · {organisation.length}</span>
                    )}
                    {offTopic.length > 0 && (
                      <span className="pf-theme-chip pf-theme-chip-muted">Hors sujet · {offTopic.length}</span>
                    )}
                  </div>
                )}
                {qs.length === 0 ? (
                  <p className="pf-muted pf-small">Aucune question pendant cette séance.</p>
                ) : (
                  <ul className="pf-q-list">
                    {qs.map((q) => {
                      const counts = reactions[q.id] ?? {}
                      const summary = presentIds(counts).map((e) => `${reactionText(e, labels)} ${counts[e].total}`).join(' · ')
                      return (
                        <li key={q.id}>
                          {q.hidden_at
                            ? <span className="pf-pill pf-pill-muted">Masquée</span>
                            : q.answered_at
                              ? <span className="pf-pill pf-pill-done">✓ Répondue</span>
                              : <span className="pf-pill pf-pill-muted">Sans réponse</span>}
                          <span className="pf-q-text">{q.texte}</span>
                          {summary && <span className="pf-muted pf-small">{summary}</span>}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

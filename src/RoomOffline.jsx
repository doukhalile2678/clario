import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfHeader from './ProfHeader.jsx'
import AccountBanner from './AccountBanner.jsx'
import ProfSessionHistory from './ProfSessionHistory.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import { openPrintQr } from './PrintQr.jsx'
import { sessionPath } from './profRooms.js'
import { formatLeft, trialExpired, useNow } from './useAnalysisStatus.js'
import { ReactionEditor } from './ReactionSettings.jsx'
import { DEFAULT_SETTINGS, STYLES, styleOf } from './reactions.js'

const Play = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>
)

/**
 * Salle du prof hors séance : une seule action principale, « Démarrer la séance »
 * (sujet du jour facultatif juste au-dessus). Pas de QR tant qu'aucune séance n'est en cours.
 * Réglages rares repliés ; historique replié, avec le bilan de la salle en tête.
 */
export default function RoomOffline({
  room, sessions, current, displayName, trial, onLogout, onStart, starting, error, onRename, onDelete, openSessionId, onToggleSession,
  reactionSettings = DEFAULT_SETTINGS, onSaveReactions,
}) {
  const { questions, reactions } = useRoomQuestions(room.id, 0)
  // Salle d'essai : active 3 h à partir de sa première séance, puis lecture seule
  const now = useNow(30000)
  const expired = trialExpired(room, now)
  const trialLeft = room.is_trial && room.trial_expires_at && !expired
    ? new Date(room.trial_expires_at).getTime() - now
    : null
  const [themes, setThemes] = useState([])
  const [subject, setSubject] = useState('')

  const loadThemes = useCallback(async () => {
    const query = (columns) => supabase.from('themes').select(columns).eq('room_id', room.id)
    let { data, error } = await query('id, room_id, session_id, titre, resume, question_ids, kind, created_at')
    // migration-sujet.sql pas encore collée : on relit sans la catégorie
    if (error && /kind/.test(error.message)) ({ data } = await query('id, room_id, session_id, titre, resume, question_ids, created_at'))
    setThemes(data ?? [])
  }, [room.id])

  useEffect(() => { loadThemes() }, [loadThemes, sessions.length])

  function start(e) {
    e.preventDefault()
    onStart(subject)
  }

  const styleLabel = STYLES.find((st) => st.key === styleOf(reactionSettings))?.label ?? 'Personnalisé'
  // Seulement le temps restant : le reste est déjà dit par le bandeau d'essai et le bouton
  const trialText = trialLeft != null ? `Salle d’essai : active encore ${formatLeft(trialLeft)}.` : null

  return (
    <div className="pf-page">
      <ProfHeader displayName={displayName} trial={trial} back={{ label: 'Mes salles', to: '/prof' }} onLogout={onLogout} />

      <main className="pf-main pf-offline">
        <AccountBanner trial={trial} expired={expired} />

        <div className="pf-offline-side">
          <section className="pf-card pf-room-card" aria-labelledby="pf-room-title">
            <div className="pf-room-intro">
              <h1 id="pf-room-title" className="pf-room-title">{room.titre}</h1>
              <p className="pf-room-meta">
                <span>Code <b className="pf-code-inline">{room.code}</b></span>
                {current && <span className="pf-live-badge"><i className="pf-blink" />Séance en cours</span>}
              </p>
              {trialText && <p className="pf-muted pf-small">{trialText}</p>}
            </div>

            {current ? (
              <Link className="pf-btn-go" to={sessionPath(room.id)}><Play />Reprendre la séance</Link>
            ) : (
              <form className="pf-start-form" onSubmit={start}>
                {!expired && (
                  <label className="pf-field">
                    <span>Sujet du jour <span className="pf-muted">(facultatif)</span></span>
                    <input
                      type="text"
                      dir="auto"
                      maxLength={120}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Ex. : Récursivité et pile d’appels"
                      disabled={starting}
                    />
                    <span className="pf-help">Visible par les étudiants. Aide l’IA à repérer le hors sujet.</span>
                  </label>
                )}
                <button type="submit" className="pf-btn-go" disabled={starting || expired}>
                  <Play />
                  {starting ? 'Démarrage…' : expired ? 'Essai terminé : lecture seule' : 'Démarrer la séance'}
                </button>
              </form>
            )}
            {error && <p className="pf-error" role="alert">{error}</p>}
          </section>

          <details className="pf-card pf-settings">
            <summary>
              <span>Réglages</span>
              <svg className="pf-chevron" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
            </summary>
            <div className="pf-settings-body">
              <div className="pf-settings-row">
                <button type="button" className="pf-btn-ghost" onClick={() => onRename(room)} disabled={expired}>Renommer</button>
                <button type="button" className="pf-btn-ghost" onClick={() => openPrintQr(room)}>Imprimer le QR</button>
              </div>
              {onSaveReactions && (
                <details className="rx-details">
                  <summary>
                    <span className="rx-summary-title">Réactions et écran projeté · {styleLabel}</span>
                  </summary>
                  <ReactionEditor settings={reactionSettings} onSave={onSaveReactions} disabled={expired} />
                </details>
              )}
              <button type="button" className="pf-link-danger" onClick={() => onDelete(room)}>Supprimer la salle</button>
            </div>
          </details>
        </div>

        <ProfSessionHistory
          sessions={sessions}
          questions={questions}
          reactions={reactions}
          themes={themes}
          openId={openSessionId}
          onToggle={onToggleSession}
          labels={reactionSettings.labels}
        />
      </main>
    </div>
  )
}

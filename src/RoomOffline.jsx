import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import ProfShell, { BackButton, Icon } from './ProfShell.jsx'
import ProfSessionHistory from './ProfSessionHistory.jsx'
import { RoomMenu, RoomQr } from './RoomDialogs.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import { minutesSince, sessionPath } from './profRooms.js'
import { formatLeft, trialExpired, useNow } from './useAnalysisStatus.js'
import { ReactionEditor } from './ReactionSettings.jsx'
import { DEFAULT_SETTINGS, STYLES, styleOf } from './reactions.js'

const Play = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>
)
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/**
 * Page d'une salle : sans séance ouverte, une seule action principale « Démarrer la séance »
 * (sujet du jour facultatif juste au-dessus) ; avec une séance ouverte (en direct ou en pause),
 * « Afficher le QR » et « Reprendre ». Réglages repliés ; historique avec le bilan en tête.
 */
export default function RoomOffline({
  room, sessions, current, onStart, onResume, starting, error, onRenamed, onDeleted, openSessionId, onToggleSession,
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
  const [qrOpen, setQrOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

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
  const paused = !!current?.paused_at
  const currentCount = current ? questions.filter((q) => q.session_id === current.id && !q.hidden_at).length : 0
  const subtitle = current
    ? `${paused ? `Séance en pause depuis ${minutesSince(current.paused_at, now)}` : `Séance en cours depuis ${minutesSince(current.started_at, now)}`} · ${plural(currentCount, 'question')}`
    : 'Gérez votre salle, ses réglages et l’historique des séances.'
  // Seulement le temps restant : le reste est déjà dit par le bandeau d'essai et le bouton
  const trialText = trialLeft != null ? `Salle d’essai : active encore ${formatLeft(trialLeft)}.` : null

  return (
    <ProfShell
      crumbs={[{ label: 'Mes salles', to: '/prof' }, { label: room.titre }]}
      live={current ? { session: current, to: sessionPath(room.id) } : null}
      trialExpired={expired}
      page="room"
    >
      <main className="pv-main">
        <div className="pv-head pv-detail-head">
          <BackButton to="/prof" label="Retour à mes salles" />
          <div className="pv-head-text">
            <p className="eyebrow">Salle de cours · {room.code}</p>
            <h1><bdi>{room.titre}</bdi></h1>
            <p className="pv-sub">{subtitle}</p>
          </div>
          <div className="pv-head-buttons">
            {current && (
              <button type="button" className="btn" onClick={() => setQrOpen(true)}>
                <QrIcon />Afficher le QR
              </button>
            )}
            {current && (
              <button type="button" className="btn primary" onClick={onResume} disabled={starting}>
                <Play />{starting ? 'Reprise…' : 'Reprendre'}
              </button>
            )}
            <RoomMenu room={room} onRenamed={onRenamed} onDeleted={onDeleted} disabled={expired} />
          </div>
        </div>

        {error && <p className="pv-error" role="alert">{error}</p>}

        <div className="pv-detail-grid">
          <article className="surface pv-summary" aria-labelledby="pv-room-title">
            <p className="eyebrow">Salle professeur</p>
            <h2 id="pv-room-title"><bdi>{room.titre}</bdi></h2>
            <p className="pv-code-line">Code de salle · <b>{room.code}</b></p>
            {trialText && <p className="pv-help">{trialText}</p>}

            {current ? (
              <p className="pv-summary-live">
                {paused
                  ? 'Séance en pause : tout est enregistré. Les étudiants voient « Séance en pause ».'
                  : 'Séance en cours : les étudiants peuvent envoyer leurs questions.'}
              </p>
            ) : (
              <form className="pv-start" onSubmit={start}>
                {!expired && (
                  <>
                    <label className="pv-label" htmlFor="pv-topic">Sujet du jour <span>(facultatif)</span></label>
                    <input
                      id="pv-topic"
                      className="pv-input"
                      type="text"
                      dir="auto"
                      maxLength={120}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Ex. : Récursivité et pile d’appels"
                      disabled={starting}
                    />
                    <p className="pv-help">Visible par les étudiants. Aide l’IA à repérer le hors sujet.</p>
                  </>
                )}
                <button type="submit" className="btn primary wide" disabled={starting || expired}>
                  <Play />
                  {starting ? 'Démarrage…' : expired ? 'Essai terminé : lecture seule' : 'Démarrer la séance'}
                </button>
              </form>
            )}

            {onSaveReactions && (
              <div className="pv-accordion">
                <button
                  type="button"
                  className="pv-accordion-toggle"
                  aria-expanded={settingsOpen}
                  aria-controls="pv-room-settings"
                  onClick={() => setSettingsOpen((o) => !o)}
                >
                  <span>Réglages de la salle <small>Réactions · {styleLabel}</small></span>
                  {Icon.down}
                </button>
                {settingsOpen && (
                  <div className="pv-accordion-body" id="pv-room-settings">
                    <ReactionEditor settings={reactionSettings} onSave={onSaveReactions} disabled={expired} />
                  </div>
                )}
              </div>
            )}
          </article>

          <ProfSessionHistory
            sessions={sessions}
            questions={questions}
            reactions={reactions}
            themes={themes}
            openId={openSessionId}
            onToggle={onToggleSession}
            labels={reactionSettings.labels}
          />
        </div>
      </main>
      {qrOpen && <RoomQr room={room} onClose={() => setQrOpen(false)} />}
    </ProfShell>
  )
}

function QrIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" />
    </svg>
  )
}

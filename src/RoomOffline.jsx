import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { supabase } from './supabase.js'
import ProfHeader from './ProfHeader.jsx'
import AccountBanner from './AccountBanner.jsx'
import ProfSessionHistory from './ProfSessionHistory.jsx'
import useRoomQuestions from './useRoomQuestions.js'
import { openPrintQr } from './PrintQr.jsx'
import { sessionPath } from './profRooms.js'
import { formatLeft, trialExpired, useNow } from './useAnalysisStatus.js'
import { ReactionEditor, ReactionPreview } from './ReactionSettings.jsx'
import { DEFAULT_SETTINGS, STYLES, styleOf } from './reactions.js'

// Salle du prof : code et QR permanents, démarrage (ou retour à la séance en cours), historique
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
  const joinUrl = `${window.location.origin}/?code=${room.code}`

  const loadThemes = useCallback(async () => {
    const query = (columns) => supabase.from('themes').select(columns).eq('room_id', room.id)
    let { data, error } = await query('id, room_id, session_id, titre, resume, question_ids, kind, created_at')
    // migration-sujet.sql pas encore collée : on relit sans la catégorie
    if (error && /kind/.test(error.message)) ({ data } = await query('id, room_id, session_id, titre, resume, question_ids, created_at'))
    setThemes(data ?? [])
  }, [room.id])

  function start(e) {
    e.preventDefault()
    onStart(subject)
  }

  useEffect(() => { loadThemes() }, [loadThemes, sessions.length])

  return (
    <div className="pf-page">
      <ProfHeader
        displayName={displayName}
        trial={trial}
        crumbs={[{ label: 'Mes salles', to: '/prof' }, { label: room.titre }]}
        onLogout={onLogout}
      />

      <main className="pf-main pf-offline">
        <AccountBanner trial={trial} expired={expired} />
        <section className="pf-card pf-room-card">
          <div>
            <h1 className="pf-room-title">{room.titre}</h1>
            {current ? (
              // La séance continue tant que le prof ne la termine pas : ce badge permet d'y revenir
              <Link className="pf-live-badge pf-live-link" to={sessionPath(room.id)}>
                <i className="pf-blink" />Séance en cours
              </Link>
            ) : (
              <p className="pf-muted pf-small">Pas de séance en cours</p>
            )}
            {room.is_trial && (
              <p className="pf-muted pf-small pf-trial-time">
                {expired
                  ? 'Essai terminé : salle en lecture seule'
                  : trialLeft != null
                    ? `Salle d’essai active encore ${formatLeft(trialLeft)}`
                    : 'Salle d’essai : active 3 h à partir de la première séance'}
              </p>
            )}
          </div>
          <div className="pf-room-qr">
            <div className="pf-qr-box" role="img" aria-label="QR code de la salle">
              <QRCodeSVG value={joinUrl} size={132} marginSize={2} bgColor="#FFFFFF" fgColor="#000000" />
            </div>
            <div className="pf-room-code">
              <span className="pf-muted pf-tiny">Code de la salle</span>
              <span className="pf-code-pill">{room.code}</span>
              <span className="pf-muted pf-tiny">Le même toute l'année</span>
            </div>
          </div>
          {current ? (
            <Link className="pf-btn-go" to={sessionPath(room.id)}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>
              Reprendre la séance
            </Link>
          ) : (
            <form className="pf-start-form" onSubmit={start}>
              {!expired && (
                <label className="pf-subject-field">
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
                  <span className="pf-muted pf-tiny">Aide l’IA à repérer les questions hors sujet. Visible par les étudiants.</span>
                </label>
              )}
              <button type="submit" className="pf-btn-go" disabled={starting || expired}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>
                {starting ? 'Démarrage…' : expired ? 'Essai terminé : lecture seule' : 'Démarrer la séance'}
              </button>
            </form>
          )}
          {error && <p className="pf-error" role="alert">{error}</p>}
          <div className="pf-row-btns">
            <button type="button" className="pf-btn-ghost" onClick={() => onRename(room)}>Renommer</button>
            <button type="button" className="pf-btn-ghost" onClick={() => openPrintQr(room)}>Imprimer le QR</button>
          </div>
          {onSaveReactions && (
            <details className="rx-details">
              <summary>
                <span className="rx-summary-title">
                  Réactions et écran projeté · {STYLES.find((st) => st.key === styleOf(reactionSettings))?.label ?? 'Personnalisé'}
                </span>
                <ReactionPreview settings={reactionSettings} />
              </summary>
              <ReactionEditor settings={reactionSettings} onSave={onSaveReactions} disabled={expired} />
              {expired && <p className="pf-muted pf-tiny">Essai terminé : salle en lecture seule.</p>}
            </details>
          )}
          <button type="button" className="pf-link-danger" onClick={() => onDelete(room)}>Supprimer la salle</button>
        </section>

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

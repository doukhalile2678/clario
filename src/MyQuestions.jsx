import { REACTION_IDS, reactionText } from './reactions.js'
import { formatSessionDate } from './useRoomSessions.js'

/**
 * Onglet « Mes questions » : toutes mes questions, les plus récentes en haut.
 * roomReactions (get_room_reactions) sert à surligner MA réaction et à avoir des totaux frais ;
 * sinon on prend les totaux renvoyés par get_my_questions.
 */
export default function MyQuestions({ data, roomReactions, labels = 'emoji' }) {
  const { mine, loaded, error } = data
  if (error) return <p className="error-banner">{error}</p>
  if (!loaded) return <p className="info">Chargement…</p>
  if (mine.length === 0) {
    return <p className="discreet">Tu n’as pas encore posé de question dans ce cours.</p>
  }

  const done = mine.filter((q) => q.answered_at).length

  return (
    <section className="my-questions">
      <p className="my-count">
        <strong>{done}</strong> sur <strong>{mine.length}</strong> répondue{done > 1 ? 's' : ''}
      </p>
      <ul className="history-questions">
        {mine.map((q) => {
          const live = roomReactions[q.id]
          const counts = {}
          for (const e of REACTION_IDS) {
            const total = live ? live[e]?.total ?? 0 : q.reactions?.[e] ?? 0
            if (total > 0) counts[e] = { total, mine: !!live?.[e]?.mine }
          }
          return (
            <li key={q.id} className={q.answered_at ? 'answered' : ''}>
              <span className="my-date">{formatSessionDate(q.session_started_at)}</span>
              <p>{q.texte}</p>
              <div className="history-foot">
                <div className="chips">
                  {Object.entries(counts).map(([e, c]) => (
                    <span key={e} className={`chip${c.mine ? ' mine' : ''}`}>{reactionText(e, labels)} {c.total}</span>
                  ))}
                </div>
                {q.answered_at && <span className="badge done">✓ Répondue</span>}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

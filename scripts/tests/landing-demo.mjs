// Salle de test des images de la landing (ordinateur et téléphone) : tout est inventé.
// « Introduction à l'algorithmique », Prof. Test, aucune vraie personne ni adresse.
import { R1, S1, defaultState } from './fake-supabase.mjs'

export const min = (n) => new Date(Date.now() - n * 60000).toISOString()
export const qid = (i) => `eeeeeeee-0000-4000-8000-${String(900 + i).padStart(12, '0')}`
export const MINE = 'eeeeeeee-0000-4000-8000-000000000999'
export const MY_TEXT = 'Pourquoi la pile d’appels déborde avec une récursion infinie ?'

// Questions de la séance (inventées), de la plus ancienne à la plus récente
const QUESTIONS = [
  'C’est quoi exactement la pile d’appels ?',
  'Je ne comprends pas quand la fonction s’arrête de s’appeler.',
  'Pourquoi factorielle(0) renvoie 1 ?',
  'Le cas de base, il faut toujours le mettre en premier ?',
  'Est-ce que la récursion est plus lente qu’une boucle ?',
  'Peut-on refaire la trace de fibonacci(4) au tableau ?',
  'Le partiel portera-t-il sur la récursivité ?',
  'Les slides seront-ils sur Moodle ce soir ?',
]

/** Salle de test : 28 connectés, 12 perdus (43 %), questions inventées ; withThemes : analyse faite. */
export function demoState({ withThemes = true, count = QUESTIONS.length, mine = null } = {}) {
  const st = defaultState()
  st.rooms[0] = { ...st.rooms[0], titre: 'Introduction à l’algorithmique', code: 'PRG4KX' }
  st.sessions[0] = { ...st.sessions[0], subject: 'Récursivité', started_at: min(32), peak_lost_pct: 43 }
  st.members = 28
  st.signals = 12
  const qs = QUESTIONS.slice(0, count).map((texte, i) => ({
    id: qid(i), room_id: R1, session_id: S1, texte, created_at: min(26 - i * 3), answered_at: null, hidden_at: null,
  }))
  if (mine) qs.push({ id: MINE, room_id: R1, session_id: S1, texte: MY_TEXT, created_at: min(1), answered_at: mine.answered ? min(0) : null, hidden_at: null })
  // Les questions d'autres séances restent (historique), celles de la séance en cours sont remplacées
  st.questions = [...qs, ...st.questions.filter((q) => q.session_id !== S1)]
  st.reactions = [
    { question_id: qid(0), emoji: '🤯', total: 9, is_mine: false },
    { question_id: qid(1), emoji: '👍', total: 6, is_mine: false },
    { question_id: qid(5), emoji: '👍', total: 4, is_mine: false },
    { question_id: qid(2), emoji: '🙋', total: 2, is_mine: false },
    ...(mine?.reactions ? [{ question_id: MINE, emoji: '👍', total: 7, is_mine: false }] : []),
  ].filter((r) => qs.some((q) => q.id === r.question_id))
  st.themes = withThemes ? [
    { id: 'ffffffff-0000-4000-8000-000000000101', room_id: R1, session_id: S1, titre: 'La pile d’appels', resume: 'Comment les appels s’empilent puis se dépilent reste flou ; une trace pas à pas est demandée.', question_ids: [qid(0), qid(5)], kind: 'sujet', created_at: min(4) },
    { id: 'ffffffff-0000-4000-8000-000000000102', room_id: R1, session_id: S1, titre: 'Le cas de base', resume: 'Les étudiants ne voient pas quand la récursion s’arrête, ni pourquoi factorielle(0) vaut 1.', question_ids: [qid(1), qid(2), qid(3)], kind: 'sujet', created_at: min(4) },
    { id: 'ffffffff-0000-4000-8000-000000000103', room_id: R1, session_id: S1, titre: 'Récursion ou boucle', resume: 'Une question sur le coût de la récursion par rapport à une boucle.', question_ids: [qid(4)], kind: 'sujet', created_at: min(4) },
    { id: 'ffffffff-0000-4000-8000-000000000104', room_id: R1, session_id: S1, titre: 'Organisation', resume: 'Partiel et slides.', question_ids: [qid(6), qid(7)], kind: 'organisation', created_at: min(4) },
  ] : []
  return st
}

export const profStorage = (phase = 'cours') => ({ 'clario-theme-prof': 'light', ...(phase ? { [`clario_phase_${S1}`]: phase } : {}) })
export const studentStorage = { 'clario-theme-etudiant': 'light', clario_student_rooms: JSON.stringify([{ id: R1, titre: 'Introduction à l’algorithmique', code: 'PRG4KX' }]) }

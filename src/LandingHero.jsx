import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { startTrial } from './googleAuth.js'
import { authErrorMessage } from './authErrors.js'
import { createRoom, profRoomPath, sessionPath, setCreatingRoom, startSession } from './profRooms.js'

/**
 * Haut de la landing (docs/maquettes-v2/1-creer-un-cours.html) : une seule question.
 * « Afficher le QR → » : essai sans compte, salle (style Classique), séance, puis l'écran du QR.
 * Aucun écran intermédiaire. Le compte Google se fait plus tard, depuis « Mes salles ».
 */
export default function LandingHero() {
  const navigate = useNavigate()
  const [titre, setTitre] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)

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
    // Pendant la création, l'adresse / ne doit pas renvoyer vers « Mes salles »
    setCreatingRoom(true)
    let target = null
    try {
      await startTrial()
      const { room, error: createError } = await createRoom(name)
      if (createError) throw new Error(createError)
      const startError = await startSession(room.id)
      // Salle créée mais séance pas démarrée : sa page, avec « Démarrer la séance »
      target = startError ? profRoomPath(room.id) : sessionPath(room.id)
    } catch (err) {
      setError(authErrorMessage(err))
      setBusy(false)
    }
    if (target) navigate(target)
    // Après le changement de page seulement (sinon / redirigerait vers « Mes salles »)
    setTimeout(() => setCreatingRoom(false), 0)
  }

  return (
    <header id="haut" className="ld-hero3">
      <div className="ld-hero3-glow" aria-hidden="true" />
      <h1>Sachez quand votre amphi <span className="ld-accent">doute.</span></h1>
      <p className="ld-hero3-lead">
        Vos étudiants signalent anonymement quand ils sont perdus et posent leurs questions. L’IA les trie pour vous.
      </p>
      <form className="ld-create" onSubmit={submit}>
        <label htmlFor="ld-matiere" className="ld-create-label">Quel cours donnez-vous ?</label>
        <div className="ld-create-row">
          <input
            ref={inputRef}
            id="ld-matiere"
            type="text"
            dir="auto"
            maxLength={200}
            autoComplete="off"
            placeholder="Ex. : Algorithmique L1"
            value={titre}
            onChange={(e) => { setTitre(e.target.value); if (error) setError('') }}
            disabled={busy}
          />
          <button type="submit" className="ld-create-go" disabled={busy}>
            {busy ? 'Ouverture…' : 'Afficher le QR →'}
          </button>
        </div>
        {/* Hauteur réservée : le message n'insère rien dans la page */}
        <p className={`ld-create-msg${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'} aria-live="polite">
          {error || 'Gratuit, sans compte. Le QR s’affiche tout de suite.'}
        </p>
      </form>
    </header>
  )
}

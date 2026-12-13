import { useEffect, useState } from 'react'
import GoogleButton from './GoogleButton.jsx'
import { authErrorMessage, googleReturnMessage } from './authErrors.js'
import {
  claimPendingTransfer, clearGoogleReturn, getGoogleReturn, LINK_CONFLICT_CODES,
  moveTrialRoomsToGoogle, saveWithGoogle,
} from './googleAuth.js'

// Messages déjà rédigés pour le prof : fonction SQL (raise exception) ou appli (new Error)
function errorText(e) {
  if (e?.code === 'P0001' && e.message) return e.message
  if (e?.name === 'Error' && e.message) return e.message
  return authErrorMessage(e)
}

/**
 * Bandeau du compte prof (« Mes salles », page d'une salle) :
 * - en essai : avertissement + « Enregistrer avec Google » ;
 * - compte Google déjà utilisé : se connecter avec lui en y ajoutant les salles d'essai ;
 * - retour de Google : réussite, salles rattachées, ou erreur.
 * onRoomsChanged : appelé quand des salles d'essai viennent d'être ajoutées au compte.
 * expired : l'essai est terminé (salle en lecture seule).
 */
export default function AccountBanner({ trial, expired = false, onRoomsChanged }) {
  const [conflict, setConflict] = useState(false)
  const [notice, setNotice] = useState(null) // { type: 'info' | 'error', text }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const ret = getGoogleReturn()
    if (ret) {
      if (ret.error && trial && LINK_CONFLICT_CODES.has(ret.error.code)) setConflict(true)
      else if (ret.error) setNotice({ type: 'error', text: googleReturnMessage(ret.error) })
      else if (ret.kind === 'enregistre' && !trial) {
        setNotice({
          type: 'info',
          text: 'C’est fait : vos salles sont enregistrées sur votre compte Google. Vous les retrouverez sur n’importe quel appareil.',
        })
      }
      clearGoogleReturn()
    }
    if (trial) return undefined

    // Connecté avec Google : salles d'essai en attente de rattachement ?
    let alive = true
    claimPendingTransfer()
      .then((count) => {
        if (!alive || count === null) return
        setNotice({
          type: 'info',
          text: count > 0
            ? `C’est fait : ${count} salle${count > 1 ? 's' : ''} d’essai ajoutée${count > 1 ? 's' : ''} à votre compte Google.`
            : 'Vous êtes connecté avec Google.',
        })
        if (count > 0) onRoomsChanged?.()
      })
      .catch((e) => { if (alive) setNotice({ type: 'error', text: errorText(e) }) })
    return () => { alive = false }
  }, [trial, onRoomsChanged])

  async function run(action) {
    setBusy(true)
    setNotice(null)
    try {
      await action() // redirection vers Google
    } catch (e) {
      setBusy(false)
      setNotice({ type: 'error', text: errorText(e) })
    }
  }

  return (
    <>
      {notice && (
        <div className={`pf-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          <button type="button" className="pf-notice-close" onClick={() => setNotice(null)} aria-label="Fermer">×</button>
        </div>
      )}
      {trial && (
        <section className={`pf-trial${conflict ? ' conflict' : ''}`} aria-label="Mode essai">
          <div className="pf-trial-text">
            <strong>{conflict ? 'Ce compte Google est déjà utilisé sur Clario.' : expired ? 'Essai terminé' : 'Mode essai'}</strong>
            <span>
              {conflict
                ? 'Connectez-vous avec lui : votre salle d’essai y sera ajoutée, avec ses séances et ses questions.'
                : expired
                  ? 'Votre salle est en lecture seule, et sera supprimée 7 jours après la fin de l’essai. Enregistrez-vous avec Google pour la réactiver et la garder.'
                  : 'Votre salle reste active 3 h à partir de sa première séance, et n’est gardée que sur cet appareil. Enregistrez-vous avec Google pour la garder.'}
            </span>
          </div>
          <GoogleButton
            onClick={() => run(conflict ? moveTrialRoomsToGoogle : saveWithGoogle)}
            busy={busy}
            label={conflict ? 'Me connecter et ajouter ma salle' : 'Enregistrer avec Google'}
          />
        </section>
      )}
    </>
  )
}

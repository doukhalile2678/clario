import { useState } from 'react'
import GoogleButton from './GoogleButton.jsx'
import { authErrorMessage } from './authErrors.js'
import { saveWithGoogle } from './googleAuth.js'

/**
 * Bandeau du prof en essai (« Mes salles », page d'une salle) : avertissement
 * + « Continuer avec Google » (bouton officiel). Si ce compte Google est déjà inscrit sur Clario,
 * la salle d'essai le rejoint automatiquement au retour (voir googleAuth.js).
 * Le message du retour de Google est affiché par l'appli (AuthNotice).
 * expired : l'essai est terminé (salle en lecture seule).
 */
export default function AccountBanner({ trial, expired = false }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setError('')
    try {
      await saveWithGoogle() // redirection vers Google
    } catch (e) {
      setBusy(false)
      setError(authErrorMessage(e))
    }
  }

  if (!trial) return null
  return (
    <>
      {error && (
        <div className="pf-notice error" role="alert">
          <span>{error}</span>
          <button type="button" className="pf-notice-close" onClick={() => setError('')} aria-label="Fermer">×</button>
        </div>
      )}
      <section className="pf-trial" aria-label="Mode essai">
        <div className="pf-trial-text">
          <strong>{expired ? 'Essai terminé' : 'Mode essai'}</strong>
          <span>
            {expired
              ? 'Votre salle est en lecture seule, et sera supprimée 7 jours après la fin de l’essai. Enregistrez-vous avec Google pour la réactiver et la garder.'
              : 'Votre salle reste active 3 h à partir de sa première séance, et n’est gardée que sur cet appareil. Enregistrez-vous avec Google pour la garder.'}
          </span>
          {busy && <span role="status">Redirection vers Google…</span>}
        </div>
        <GoogleButton onClick={save} busy={busy} />
      </section>
    </>
  )
}

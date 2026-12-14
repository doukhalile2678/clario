// Messages d'erreur de connexion (Google, essai sans compte) en français, compréhensibles par tous

/** Erreurs de liaison quand le compte Google est déjà utilisé sur Clario. */
export const LINK_CONFLICT_CODES = new Set(['identity_already_exists', 'email_exists', 'user_already_exists'])

function messageFor(code, msg, status) {
  if (status === 429 || code.startsWith('over_') || msg.includes('rate limit') || msg.includes('too many')) {
    return 'Trop de tentatives. Patientez quelques minutes avant de réessayer.'
  }
  if (LINK_CONFLICT_CODES.has(code) || msg.includes('already linked') || msg.includes('already exists')) {
    return 'Ce compte Google est déjà utilisé sur Clario.'
  }
  if (code === 'access_denied' || msg.includes('access_denied')) {
    return 'Connexion Google annulée.'
  }
  if (code === 'manual_linking_disabled' || msg.includes('manual linking')) {
    return 'L’enregistrement avec Google n’est pas disponible pour le moment. Réessayez plus tard.'
  }
  if (code === 'anonymous_provider_disabled' || msg.includes('anonymous sign-ins are disabled')) {
    return 'La création d’une salle sans compte n’est pas disponible pour le moment.'
  }
  if (code === 'provider_disabled' || msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return 'La connexion avec Google n’est pas encore activée. Réessayez plus tard.'
  }
  if (code === 'session_not_found' || code === 'session_expired' || msg.includes('auth session missing')) {
    return 'Votre session a expiré : rechargez la page et réessayez.'
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Connexion au serveur impossible : vérifiez votre connexion internet.'
  }
  return null
}

/** Erreur renvoyée par supabase-js (connexion anonyme, Google, liaison, transfert). */
export function authErrorMessage(error) {
  if (!error) return ''
  // Messages déjà rédigés pour le prof : fonction SQL (raise exception) ou appli (new Error)
  if (error.code === 'P0001' && error.message) return error.message
  if (error.name === 'Error' && error.message) return error.message
  const known = messageFor(error.code ?? '', (error.message ?? '').toLowerCase(), error.status)
  return known ?? `Une erreur est survenue : ${error.message}`
}

/** Erreur trouvée dans l'adresse au retour de Google ({ code, description }). */
export function googleReturnMessage(error) {
  if (!error) return ''
  const known = messageFor(error.code ?? '', (error.description ?? '').toLowerCase())
  return known ?? `Connexion Google impossible${error.description ? ` : ${error.description}` : '.'}`
}

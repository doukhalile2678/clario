// Messages d'erreur d'authentification en français, compréhensibles par tous
export function authErrorMessage(error) {
  if (!error) return ''
  const code = error.code ?? ''
  const msg = (error.message ?? '').toLowerCase()

  if (error.status === 429 || code.startsWith('over_') || msg.includes('rate limit') || msg.includes('too many')) {
    return 'Trop de tentatives. Patiente quelques minutes avant de réessayer.'
  }
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'Email ou mot de passe incorrect.'
  }
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered') || msg.includes('already been registered')) {
    return 'Un compte existe déjà avec cet email. Connecte-toi, ou utilise « Mot de passe oublié ? ».'
  }
  if (code === 'weak_password' || msg.includes('password should') || msg.includes('password is too')) {
    return 'Mot de passe trop court ou trop simple : 8 caractères minimum.'
  }
  if (code === 'same_password' || msg.includes('different from the old')) {
    return 'Le nouveau mot de passe doit être différent de l’ancien.'
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Ton email n’est pas encore confirmé : vérifie ta boîte mail.'
  }
  if (code === 'email_address_invalid' || msg.includes('invalid email') || msg.includes('email address') && msg.includes('invalid')) {
    return 'Adresse email invalide.'
  }
  if (code === 'signup_disabled' || msg.includes('signups not allowed')) {
    return 'Les inscriptions sont désactivées pour le moment.'
  }
  if (code === 'session_not_found' || code === 'session_expired' || msg.includes('auth session missing')) {
    return 'Ce lien a expiré ou n’est plus valide : redemande un email de réinitialisation.'
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Connexion au serveur impossible : vérifie ta connexion internet.'
  }
  return `Une erreur est survenue : ${error.message}`
}

/** Ferme une éventuelle session anonyme (étudiant) avant une connexion ou une inscription prof. */
export async function closeAnonymousSession(supabase) {
  const { data } = await supabase.auth.getSession()
  if (data.session?.user?.is_anonymous) await supabase.auth.signOut()
}

export const MIN_PASSWORD = 8

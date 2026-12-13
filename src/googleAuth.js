// =====================================================================
//  Compte prof : essai sans compte (session anonyme Supabase), puis Google.
//  La sécurité est en base (prof_id = auth.uid(), 1 salle en essai, etc.) ;
//  la marque « prof en essai » ne sert qu'à l'affichage.
// =====================================================================
import { supabase } from './supabase.js'

const TRANSFER_KEY = 'clario_transfert_salles'
const TRANSFER_MS = 30 * 60 * 1000 // même durée que le jeton en base

/** Erreurs de liaison quand le compte Google est déjà utilisé sur Clario. */
export const LINK_CONFLICT_CODES = new Set(['identity_already_exists', 'email_exists', 'user_already_exists'])

export const TRIAL_ROOM_MESSAGE =
  'En mode essai, vous pouvez avoir une salle à la fois. Enregistrez-vous avec Google pour en créer d’autres.'

/** Prof en essai : compte anonyme marqué « prof ». */
export const isTrialProf = (user) => !!user?.is_anonymous && user.user_metadata?.clario_prof === true

const backToProf = (retour) => `${window.location.origin}/prof?google=${retour}`

// ---------- Retour de Google : lu une seule fois, au chargement de l'appli ----------
// Les paramètres d'erreur sont retirés de l'adresse (le jeton de session d'un retour
// réussi, lui, reste : supabase-js le lit puis l'efface).
function readGoogleReturn() {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
  const pick = (key) => url.searchParams.get(key) ?? hash.get(key)
  const kind = url.searchParams.get('google') // connexion | enregistre | transfert
  const code = pick('error_code') || pick('error')
  const description = pick('error_description')
  if (!kind && !code) return null

  url.searchParams.delete('google')
  if (code) {
    for (const key of ['error', 'error_code', 'error_description']) url.searchParams.delete(key)
    if (hash.has('error') || hash.has('error_code')) url.hash = ''
  }
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  return { kind, error: code ? { code, description: description?.replace(/\+/g, ' ') ?? '' } : null }
}

let googleReturn = readGoogleReturn()

/** Retour de Google en attente d'affichage : { kind, error: { code, description } | null } ou null. */
export const getGoogleReturn = () => googleReturn
export const clearGoogleReturn = () => { googleReturn = null }

// ---------- Actions ----------

/**
 * « Créer une salle maintenant, sans compte » : session anonyme (réutilisée si elle existe)
 * marquée « prof en essai ». Un compte Google déjà connecté est gardé tel quel.
 */
export async function startTrial() {
  const { data } = await supabase.auth.getSession()
  let user = data.session?.user ?? null
  if (user && !user.is_anonymous) return user
  if (!user) {
    const { data: signed, error } = await supabase.auth.signInAnonymously()
    if (error) throw error
    user = signed.user
  }
  if (!isTrialProf(user)) {
    const { data: updated, error } = await supabase.auth.updateUser({ data: { clario_prof: true } })
    if (error) throw error
    user = updated.user
  }
  return user
}

/** Enregistre le prof en essai avec Google : même identifiant, ses salles restent à lui. */
export async function saveWithGoogle() {
  const { error } = await supabase.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: backToProf('enregistre') },
  })
  if (error) throw error
}

/**
 * « Continuer avec Google ». Prof en essai : enregistrement (il garde ses salles).
 * Déjà connecté avec Google : renvoie true (rien à faire). Sinon : redirection vers Google.
 */
export async function continueWithGoogle() {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (user && !user.is_anonymous) return true
  if (isTrialProf(user)) {
    await saveWithGoogle()
    return false
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: backToProf('connexion') },
  })
  if (error) throw error
  return false
}

/**
 * Compte Google déjà utilisé sur Clario : on prépare le transfert des salles d'essai
 * (jeton à usage unique, 30 min), puis on se connecte avec ce compte.
 */
export async function moveTrialRoomsToGoogle() {
  const { data: token, error } = await supabase.rpc('create_room_transfer')
  if (error) throw error
  if (token) localStorage.setItem(TRANSFER_KEY, JSON.stringify({ token, at: Date.now() }))
  const { error: oauthError } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: backToProf('transfert') },
  })
  if (oauthError) throw oauthError
}

/**
 * Après la connexion Google : rattache les salles d'essai en attente.
 * Renvoie le nombre de salles rattachées, ou null s'il n'y avait rien à faire.
 */
export async function claimPendingTransfer() {
  const raw = localStorage.getItem(TRANSFER_KEY)
  let saved = null
  try { saved = JSON.parse(raw ?? 'null') } catch { /* illisible */ }
  // Retiré tout de suite : un deuxième appel simultané ne réutilise pas le jeton
  localStorage.removeItem(TRANSFER_KEY)
  if (!saved?.token) return null
  if (Date.now() - saved.at > TRANSFER_MS) {
    throw new Error('Le délai pour récupérer vos salles d’essai est dépassé (30 minutes).')
  }
  const { data, error } = await supabase.rpc('claim_room_transfer', { p_token: saved.token })
  if (error) {
    // Pas de réponse du serveur (réseau) : le jeton reste utilisable
    if (!error.code) localStorage.setItem(TRANSFER_KEY, raw)
    throw error
  }
  return Number(data) || 0
}

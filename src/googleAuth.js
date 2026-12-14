// =====================================================================
//  Compte prof : essai sans compte (session anonyme Supabase), puis Google.
//  La sécurité est en base (prof_id = auth.uid(), 1 salle en essai, etc.) ;
//  la marque « prof en essai » ne sert qu'à l'affichage.
//
//  Passage de l'essai à Google, en un clic :
//  1. « Enregistrer avec Google » : jeton de transfert préparé (30 min), puis liaison
//     du compte Google au compte d'essai (linkIdentity).
//  2. Compte Google jamais utilisé sur Clario : même compte, la salle reste.
//  3. Compte Google déjà inscrit (conflit) : connexion automatique à ce compte, puis
//     la salle d'essai lui est ajoutée grâce au jeton.
//  Le retour de Google est traité une seule fois, au démarrage (AuthProvider),
//  quelle que soit la page d'arrivée.
// =====================================================================
import { supabase } from './supabase.js'
import { authErrorMessage, googleReturnMessage, LINK_CONFLICT_CODES } from './authErrors.js'

// Enregistrement en cours : { token, from, at, step: 'link' | 'signin' }
const TRANSFER_KEY = 'clario_transfert_salles'
const TRANSFER_MS = 30 * 60 * 1000   // même durée que le jeton en base
const CONFLICT_PAUSE_MS = 1500       // message lisible avant de repartir vers Google
const SERVER_TIMEOUT_MS = 12000

/** Signal aux autres onglets : des salles viennent d'être ajoutées au compte. */
export const ROOMS_CHANGED_KEY = 'clario_salles_maj'

export const TRIAL_ROOM_MESSAGE =
  'En mode essai, vous pouvez avoir une salle à la fois. Enregistrez-vous avec Google pour en créer d’autres.'

const CONFLICT_TEXT = 'Ce compte Google est déjà inscrit sur Clario : connexion et ajout de votre salle…'
const CLAIM_TEXT = 'Ajout de votre salle d’essai à votre compte…'
const CANCELLED_TEXT = 'Enregistrement annulé : votre salle d’essai est toujours là.'
const LINKED_TEXT = 'C’est fait : votre salle d’essai est enregistrée sur votre compte Google. Vous la retrouverez sur n’importe quel appareil.'

/** Prof en essai : compte anonyme marqué « prof ». */
export const isTrialProf = (user) => !!user?.is_anonymous && user.user_metadata?.clario_prof === true

const backToProf = (retour) => `${window.location.origin}/prof?google=${retour}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Réponse du serveur attendue au plus `ms` : sinon, erreur claire (l'écran ne reste pas bloqué). */
function withTimeout(promise, ms = SERVER_TIMEOUT_MS) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(
      new Error('Le serveur ne répond pas : vérifiez votre connexion internet, puis rechargez la page.'),
      { timeout: true },
    )), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// ---------- Enregistrement en cours (gardé dans le navigateur) ----------
function readPending() {
  try {
    const saved = JSON.parse(localStorage.getItem(TRANSFER_KEY) ?? 'null')
    return saved && typeof saved === 'object' && saved.step ? saved : null
  } catch {
    return null
  }
}
const savePending = (pending) => localStorage.setItem(TRANSFER_KEY, JSON.stringify(pending))
const dropPending = () => localStorage.removeItem(TRANSFER_KEY)

/** Jeton du compte connecté supprimé en base, sans attendre (il expire de toute façon). */
function cancelServerTransfer() {
  supabase.rpc('cancel_room_transfer').then(() => {}, () => {})
}

/** Déconnexion : un enregistrement commencé est abandonné. */
export const forgetPendingUpgrade = dropPending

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
let returnTask = null
let onProgress = () => {}

/**
 * Au démarrage, une seule fois (les appels suivants renvoient le même résultat) :
 * termine un passage de l'essai à Google, ou traduit une erreur de retour de Google.
 * Renvoie { notice?, goHome?, roomsChanged?, redirecting? }.
 * progress(texte) : message à afficher pendant l'attente.
 */
export function handleGoogleReturn(user, progress) {
  onProgress = progress ?? (() => {})
  returnTask ??= finishGoogleReturn(user)
  return returnTask
}

const info = (text) => ({ type: 'info', text })
const failure = (text) => ({ type: 'error', text })

async function finishGoogleReturn(user) {
  const ret = googleReturn
  googleReturn = null
  const pending = readPending()
  const error = ret?.error

  if (error) {
    // Compte Google déjà inscrit : on s'y connecte tout de suite, la salle suivra
    if (LINK_CONFLICT_CODES.has(error.code) && isTrialProf(user) && pending?.step !== 'signin') {
      return switchToExistingAccount(user, pending)
    }
    // Annulation ou autre erreur : le jeton est effacé tout de suite, pas de nouvelle tentative
    if (pending) {
      dropPending()
      cancelServerTransfer()
      if (error.code === 'access_denied') return { notice: info(CANCELLED_TEXT) }
    }
    return { notice: failure(googleReturnMessage(error)) }
  }

  // Toujours en essai (ou déconnecté) : rien à terminer
  if (!user || user.is_anonymous) return {}

  if (pending) {
    dropPending()
    // Compte Google jamais utilisé : la liaison a gardé le même compte, la salle est restée
    if (pending.from === user.id) {
      cancelServerTransfer()
      return { notice: info(LINKED_TEXT), goHome: true }
    }
    // Compte d'essai sans salle : rien à ajouter
    if (!pending.token) return {}
    return claimTransfer(pending)
  }

  if (ret?.kind === 'enregistre') return { notice: info(LINKED_TEXT), goHome: true }
  return {}
}

/** Conflit : jeton gardé (ou recréé), message ~1,5 s, puis connexion au compte Google existant. */
async function switchToExistingAccount(user, pending) {
  onProgress(CONFLICT_TEXT)
  const shownAt = Date.now()
  try {
    // Jeton du premier clic réutilisé s'il lui reste au moins 25 minutes
    const reuse = pending?.from === user.id && Date.now() - pending.at < 5 * 60 * 1000
    let token = reuse ? pending.token : null
    if (!reuse) {
      const { data, error } = await withTimeout(supabase.rpc('create_room_transfer'))
      if (error) throw error
      token = data ?? null
    }
    savePending({ token, from: user.id, at: reuse ? pending.at : Date.now(), step: 'signin' })
    await sleep(Math.max(0, CONFLICT_PAUSE_MS - (Date.now() - shownAt)))
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: backToProf('transfert') },
    })
    if (error) throw error
    return { redirecting: true }
  } catch (e) {
    dropPending()
    cancelServerTransfer()
    return { notice: failure(authErrorMessage(e)) }
  }
}

/** Connecté au compte Google existant : la salle d'essai lui est ajoutée. */
async function claimTransfer(pending) {
  if (Date.now() - pending.at > TRANSFER_MS) {
    return { notice: failure('Le délai pour ajouter votre salle d’essai est dépassé (30 minutes).'), goHome: true }
  }
  onProgress(CLAIM_TEXT)
  try {
    const { data, error } = await withTimeout(supabase.rpc('claim_room_transfer', { p_token: pending.token }))
    // Nouvel essai après une coupure : la première demande avait abouti
    const doneBefore = pending.retry && error?.message?.includes('déjà été ajoutée')
    if (error && !doneBefore) throw error
    const count = doneBefore ? 1 : Number(data) || 0
    localStorage.setItem(ROOMS_CHANGED_KEY, String(Date.now()))
    return {
      notice: info(count > 1
        ? `Vos ${count} salles d’essai ont été ajoutées à votre compte.`
        : 'Votre salle d’essai a été ajoutée à votre compte.'),
      goHome: true,
      roomsChanged: true,
    }
  } catch (e) {
    // Pas de réponse du serveur : le jeton est gardé, recharger la page réessaie
    if (e?.timeout || !e?.code) savePending({ ...pending, retry: true })
    return { notice: failure(authErrorMessage(e)), goHome: true }
  }
}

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

/**
 * Enregistre le prof en essai avec Google. Le jeton de transfert est préparé d'abord :
 * si ce compte Google est déjà inscrit sur Clario, la salle d'essai le rejoindra
 * automatiquement au retour (voir handleGoogleReturn).
 */
export async function saveWithGoogle() {
  const { data: current } = await supabase.auth.getSession()
  const { data: token, error } = await withTimeout(supabase.rpc('create_room_transfer'))
  if (error) throw error
  savePending({ token: token ?? null, from: current.session?.user?.id ?? null, at: Date.now(), step: 'link' })
  const { error: linkError } = await supabase.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: backToProf('enregistre') },
  })
  if (linkError) {
    dropPending()
    cancelServerTransfer()
    throw linkError
  }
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

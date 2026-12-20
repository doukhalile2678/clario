import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from './supabase.js'
import Logo from './Logo.jsx'
import { forgetPendingUpgrade, handleGoogleReturn, isTrialProf, ROOMS_CHANGED_KEY } from './googleAuth.js'
import { authErrorMessage } from './authErrors.js'

const AuthContext = createContext({ user: null, loading: true, busyText: '', notice: null, roomsVersion: 0, goHome: false })

// Délai maximal du démarrage (retour de Google, transfert de salle) : ensuite, l'appli s'affiche
const START_TIMEOUT_MS = 20000
const SLOW_TEXT = 'Le serveur met trop de temps à répondre. Rechargez la page pour réessayer : votre salle d’essai n’est pas perdue.'

/**
 * Session Supabase partagée par toutes les pages (lue une seule fois, puis suivie).
 * Au démarrage, le retour de Google est terminé avant d'afficher les pages
 * (salle d'essai ajoutée au compte, connexion au compte Google déjà inscrit…).
 */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, loading: true })
  const [busyText, setBusyText] = useState('')       // message pendant l'attente au démarrage
  const [notice, setNotice] = useState(null)         // { type: 'info' | 'error', text } : affiché une fois
  const [roomsVersion, setRoomsVersion] = useState(0) // salles ajoutées au compte : listes à recharger
  // Après un passage à Google : ouvrir « Mes salles » (redirection faite par App, avant toute page)
  const [goHome, setGoHome] = useState(false)

  useEffect(() => {
    let alive = true
    let ready = false
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setState({ user: session?.user ?? null, loading: !ready })
    })

    // Résultat du démarrage. Une réponse arrivée après le délai maximal s'applique quand même.
    async function finish(result) {
      const first = !ready
      ready = true
      clearTimeout(guard)
      const { data: current } = await supabase.auth.getSession()
      if (!alive) return
      setBusyText('')
      if (result.notice) setNotice(result.notice)
      if (result.roomsChanged) setRoomsVersion((v) => v + 1)
      // Après un passage à Google : « Mes salles » (l'ancienne page d'essai n'a plus de sens)
      if (result.goHome && window.location.pathname.replace(/\/+$/, '') !== '/prof') setGoHome(true)
      if (first || result.goHome) setState({ user: current.session?.user ?? null, loading: false })
    }

    // Jamais bloqué sur « Chargement… »
    const guard = setTimeout(() => finish({ notice: { type: 'error', text: SLOW_TEXT } }), START_TIMEOUT_MS)

    supabase.auth.getSession()
      .then(({ data: current }) => handleGoogleReturn(current.session?.user ?? null, (text) => { if (alive) setBusyText(text) }))
      .catch((e) => ({ notice: { type: 'error', text: authErrorMessage(e) } }))
      .then((result) => {
        // Départ vers Google : la page va changer, l'écran d'attente reste
        if (alive && !result.redirecting) finish(result)
      })

    // Autre onglet : salle d'essai ajoutée au compte → listes à recharger
    const onStorage = (e) => {
      if (e.key === ROOMS_CHANGED_KEY) setRoomsVersion((v) => v + 1)
    }
    window.addEventListener('storage', onStorage)

    return () => {
      alive = false
      clearTimeout(guard)
      data.subscription.unsubscribe()
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const dismissNotice = useCallback(() => setNotice(null), [])
  const homeReached = useCallback(() => setGoHome(false), [])

  return (
    <AuthContext.Provider value={{ ...state, busyText, notice, dismissNotice, roomsVersion, goHome, homeReached }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)

/**
 * Prof = compte Google, ou compte anonyme marqué « prof en essai » (trial).
 * Une session anonyme sans cette marque est celle d'un étudiant.
 * La sécurité ne dépend pas de ce choix : la base ne laisse gérer que ses propres salles.
 */
export function useProf() {
  const { user, loading } = useAuth()
  const prof = user && (!user.is_anonymous || isTrialProf(user)) ? user : null
  const trial = !!prof?.is_anonymous
  const meta = prof?.user_metadata ?? {}
  // Nom choisi dans « Mon compte » (display_name) avant celui de Google, que Google réécrit à chaque connexion
  const displayName = prof && !trial
    ? String(meta.display_name || meta.full_name || meta.name || prof.email?.split('@')[0] || 'prof').trim()
    : ''
  return { prof, loading, displayName, trial, email: trial ? '' : prof?.email ?? '', meta }
}

/**
 * Session gardée par le navigateur, lue sans attendre (avant que Supabase ait fini de démarrer) :
 * sert seulement à décider s'il faut patienter avant d'afficher la landing.
 */
function storedUser() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!/^sb-.+-auth-token$/.test(key ?? '')) continue
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
      return saved?.user ?? saved?.currentSession?.user ?? null
    }
  } catch { /* stockage indisponible */ }
  return null
}
const mayBeProf = (user) => !!user && (!user.is_anonymous || isTrialProf(user))

/**
 * Adresse / ouverte par un prof : faut-il l'envoyer vers « Mes salles » ?
 * Oui pour un compte Google ; pour un compte d'essai, seulement s'il possède au moins une salle.
 * Jamais pour un étudiant (compte anonyme sans la marque « prof »).
 * Renvoie true, false, ou 'pending' (réponse en attente : rien à afficher encore).
 * active : la page / est affichée (la vérification est refaite à chaque passage).
 */
export function useProfHome(active) {
  const { user, loading } = useAuth()
  const trialId = active && user && isTrialProf(user) ? user.id : null
  const [owned, setOwned] = useState({ id: null, value: false })

  useEffect(() => {
    if (!trialId) return undefined
    let alive = true
    supabase
      .from('rooms')
      .select('id', { count: 'exact', head: true })
      .eq('prof_id', trialId)
      .then(({ count, error }) => {
        if (alive) setOwned({ id: trialId, value: !error && (count ?? 0) > 0 })
      })
    return () => {
      alive = false
      setOwned({ id: null, value: false })
    }
  }, [trialId])

  if (!active) return false
  if (loading) return mayBeProf(storedUser()) ? 'pending' : false
  if (!user) return false
  if (!user.is_anonymous) return true
  if (!trialId) return false
  return owned.id === trialId ? owned.value : 'pending'
}

/** Pages prof : sans connexion, on passe par /prof/connexion puis on revient ici. */
export function RequireProf({ children }) {
  const { prof, loading } = useProf()
  const { busyText } = useAuth()
  const location = useLocation()
  if (loading) {
    return (
      <main className="page">
        <Logo size="lg" animated />
        <p className="info" role="status">{busyText || 'Chargement…'}</p>
      </main>
    )
  }
  if (!prof) {
    return <Navigate to="/prof/connexion" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}

/**
 * Message du retour de Google (salle ajoutée, enregistrement annulé, erreur…),
 * affiché une seule fois, sur n'importe quelle page. Les réussites disparaissent seules.
 */
export function AuthNotice() {
  const { notice, dismissNotice } = useAuth()
  useEffect(() => {
    if (notice?.type !== 'info') return undefined
    const timer = setTimeout(dismissNotice, 10000)
    return () => clearTimeout(timer)
  }, [notice, dismissNotice])
  if (!notice) return null
  return (
    <div className={`pf-notice app-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      <span>{notice.text}</span>
      <button type="button" className="pf-notice-close" onClick={dismissNotice} aria-label="Fermer">×</button>
    </div>
  )
}

const LEAVE_TRIAL_WARNING =
  'Vous êtes en mode essai : si vous quittez sans enregistrer avec Google, vous perdrez définitivement '
  + 'l’accès à vos salles, à leurs séances et à leurs questions.\n\nQuitter quand même ?'

/**
 * Déconnexion : les anciennes clés de « salle ouverte » ne servent plus (l'adresse suffit).
 * En essai, quitter fait perdre les salles : on demande d'abord confirmation.
 */
export async function signOutProf() {
  const { data } = await supabase.auth.getSession()
  if (isTrialProf(data.session?.user) && !window.confirm(LEAVE_TRIAL_WARNING)) return false
  localStorage.removeItem('clario_prof_open_room')
  localStorage.removeItem('clario_prof_room')
  forgetPendingUpgrade()
  await supabase.auth.signOut()
  return true
}

import { createContext, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from './supabase.js'
import Logo from './Logo.jsx'
import { isTrialProf } from './googleAuth.js'

const AuthContext = createContext({ user: null, loading: true })

/** Session Supabase partagée par toutes les pages (lue une seule fois, puis suivie). */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, loading: true })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setState({ user: data.session?.user ?? null, loading: false })
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ user: session?.user ?? null, loading: false })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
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
  const displayName = prof && !trial
    ? String(meta.full_name || meta.name || meta.display_name || prof.email?.split('@')[0] || 'prof').trim()
    : ''
  return { prof, loading, displayName, trial }
}

/** Pages prof : sans connexion, on passe par /prof/connexion puis on revient ici. */
export function RequireProf({ children }) {
  const { prof, loading } = useProf()
  const location = useLocation()
  if (loading) {
    return (
      <main className="page">
        <Logo size="lg" animated />
        <p className="info">Chargement…</p>
      </main>
    )
  }
  if (!prof) {
    return <Navigate to="/prof/connexion" replace state={{ from: location.pathname + location.search }} />
  }
  return children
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
  await supabase.auth.signOut()
  return true
}

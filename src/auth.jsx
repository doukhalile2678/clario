import { createContext, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from './supabase.js'
import Logo from './Logo.jsx'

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

/** Prof connecté = compte non anonyme (une session anonyme est celle d'un étudiant). */
export function useProf() {
  const { user, loading } = useAuth()
  const prof = user && !user.is_anonymous ? user : null
  const displayName = prof
    ? prof.user_metadata?.display_name?.trim() || prof.email?.split('@')[0] || 'prof'
    : ''
  return { prof, loading, displayName }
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
    // Ancien lien /prof?mode=signup (landing, favoris) : ouvre directement l'inscription
    const signup = new URLSearchParams(location.search).get('mode') === 'signup'
    return (
      <Navigate
        to={signup ? '/prof/connexion?mode=inscription' : '/prof/connexion'}
        replace
        state={{ from: signup ? null : location.pathname + location.search }}
      />
    )
  }
  return children
}

/** Déconnexion : les anciennes clés de « salle ouverte » ne servent plus (l'adresse suffit). */
export async function signOutProf() {
  localStorage.removeItem('clario_prof_open_room')
  localStorage.removeItem('clario_prof_room')
  await supabase.auth.signOut()
}

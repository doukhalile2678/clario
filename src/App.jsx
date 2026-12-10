import { useLayoutEffect } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { RequireProf, useProf } from './auth.jsx'
import { DashboardPage, ProfLoginPage } from './Prof.jsx'
import { ProfRoomPage, ProfSessionPage } from './ProfRoomHub.jsx'
import ResetPassword from './ResetPassword.jsx'
import { CoursesPage, homeRedirect, RoomPage, StudentHome } from './Student.jsx'
import PrintQr from './PrintQr.jsx'
import Logo from './Logo.jsx'
import usePageTitle from './pageTitle.js'

// Le navigateur ne remet pas lui-même le défilement : chaque nouvelle page s'ouvre en haut
if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual'
}

const prof = (page) => <RequireProf>{page}</RequireProf>

/**
 * Adresses de l'appli :
 *  /                         landing (/?code=XXXXXX → la salle : QR codes déjà imprimés)
 *  /cours                    « Mes cours » de l'étudiant
 *  /s/:code                  salle côté étudiant (?onglet=historique | mes-questions)
 *  /prof/connexion           connexion (?mode=inscription), /prof/reset : nouveau mot de passe
 *  /prof                     « Mes salles »
 *  /prof/salles/:id          salle hors séance (?seance=ID : séance dépliée dans l'historique)
 *  /prof/salles/:id/seance   séance en cours (Accueil puis Cours)
 *  /prof/qr                  page imprimable du QR code
 */
function AppRoutes({ location }) {
  return (
    <Routes location={location}>
      <Route path="/" element={<StudentHome />} />
      <Route path="/cours" element={<CoursesPage />} />
      <Route path="/s/:code" element={<RoomPage />} />
      <Route path="/prof/connexion" element={<ProfLoginPage />} />
      <Route path="/prof/reset" element={<ResetPassword />} />
      <Route path="/prof/qr" element={<PrintQr />} />
      <Route path="/prof" element={prof(<DashboardPage />)} />
      <Route path="/prof/salles/:id" element={prof(<ProfRoomPage />)} />
      <Route path="/prof/salles/:id/seance" element={prof(<ProfSessionPage />)} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

/** Fondu + léger glissement entre deux pages (sans chevauchement : pas de décalage de mise en page). */
function Page({ pathname, children }) {
  const reduce = useReducedMotion()

  // Classes de <body> de la page affichée, posées quand elle apparaît (après la sortie de la précédente)
  useLayoutEffect(() => {
    const path = pathname.replace(/\/+$/, '')
    const print = path === '/prof/qr'
    document.body.classList.toggle('prof', path.startsWith('/prof') && !print) // design sombre « vidéoprojecteur »
    document.body.classList.toggle('print-body', print) // page imprimable : blanche
    window.scrollTo(0, 0)
  }, [pathname])

  const motionProps = reduce
    ? { initial: false, animate: { opacity: 1 }, exit: { opacity: 1, transition: { duration: 0 } } }
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0, transition: { duration: 0.2, ease: 'easeOut' } },
        exit: { opacity: 0, y: -8, transition: { duration: 0.15, ease: 'easeIn' } },
      }

  return <motion.div className="route-page" {...motionProps}>{children}</motion.div>
}

/** Pages réservées au prof connecté. */
const isProtected = (path) => path === '/prof' || path.startsWith('/prof/salles/')

/**
 * Redirections décidées ici, avant la transition de page : une page qui redirige
 * dès son premier affichage bloquerait la sortie animée de la précédente.
 */
function useRedirect(location) {
  const { prof, loading } = useProf()
  const path = location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/') {
    const to = homeRedirect(location)
    return to && { to }
  }
  if (loading) return null
  if (isProtected(path) && !prof) {
    // Ancien lien /prof?mode=signup (favoris) : ouvre directement l'inscription
    const signup = new URLSearchParams(location.search).get('mode') === 'signup'
    if (signup) return { to: '/prof/connexion?mode=inscription' }
    // Après la connexion, retour à la page demandée
    return { to: '/prof/connexion', state: { from: location.pathname + location.search } }
  }
  if (path === '/prof/connexion' && prof) return { to: location.state?.from || '/prof' }
  return null
}

export default function App() {
  const location = useLocation()
  const redirect = useRedirect(location)
  if (redirect) return <Navigate to={redirect.to} state={redirect.state} replace />
  return (
    <AnimatePresence mode="wait" initial={false}>
      <Page key={location.pathname} pathname={location.pathname}>
        <AppRoutes location={location} />
      </Page>
    </AnimatePresence>
  )
}

function NotFound() {
  usePageTitle('Page introuvable')
  return (
    <main className="page not-found">
      <Logo size="lg" />
      <h1 className="rooms-title">Page introuvable</h1>
      <p className="info">Cette adresse ne correspond à aucune page de Clario.</p>
      <Link className="nf-home" to="/">Retour à l'accueil</Link>
    </main>
  )
}

import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AuthNotice, RequireProf, useAuth, useProf, useProfHome } from './auth.jsx'
import { isCreatingRoom } from './profRooms.js'
import { DashboardPage, ProfLoginPage } from './Prof.jsx'
import { ProfRoomPage, ProfSessionPage } from './ProfRoomHub.jsx'
import { CoursesPage, homeRedirect, RoomPage, StudentHome } from './Student.jsx'
import PrintQr from './PrintQr.jsx'
import PrivacyPage from './Privacy.jsx'
import Logo from './Logo.jsx'
import usePageTitle from './pageTitle.js'
import { applyTheme, spaceOfPath } from './theme.js'
import { BootScreen, ClarioLoader } from './ClarioLogo.jsx'
import { useCover } from './coverScreen.js'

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
 *  /prof/connexion           connexion avec Google, ou essai sans compte
 *                            (anciennes adresses /prof/reset et ?mode=inscription : redirigées ici)
 *  /prof                     « Mes salles »
 *  /prof/salles/:id          salle hors séance (?seance=ID : séance dépliée dans l'historique)
 *  /prof/salles/:id/seance   séance en cours (Accueil puis Cours)
 *  /prof/qr                  page imprimable du QR code
 *  /confidentialite          page de confidentialité
 */
function AppRoutes({ location }) {
  return (
    <Routes location={location}>
      <Route path="/" element={<StudentHome />} />
      <Route path="/cours" element={<CoursesPage />} />
      <Route path="/s/:code" element={<RoomPage />} />
      <Route path="/prof/connexion" element={<ProfLoginPage />} />
      <Route path="/prof/qr" element={<PrintQr />} />
      <Route path="/confidentialite" element={<PrivacyPage />} />
      <Route path="/prof" element={prof(<DashboardPage />)} />
      <Route path="/prof/salles/:id" element={prof(<ProfRoomPage />)} />
      <Route path="/prof/salles/:id/seance" element={prof(<ProfSessionPage />)} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

/** Fondu + léger glissement entre deux pages (sans chevauchement : pas de décalage de mise en page). */
function Page({ pathname, search, children }) {
  const reduce = useReducedMotion()

  // Classes de <body> de la page affichée, posées quand elle apparaît (après la sortie de la précédente)
  useLayoutEffect(() => {
    const path = pathname.replace(/\/+$/, '')
    const print = path === '/prof/qr'
    // Design sombre « vidéoprojecteur » (pages prof et page de confidentialité)
    document.body.classList.toggle('prof', (path.startsWith('/prof') && !print) || path === '/confidentialite')
    document.body.classList.toggle('print-body', print) // page imprimable : blanche
    // Thème de l'espace (prof ou étudiant) ; accueil, connexion, confidentialité, impression : clair
    applyTheme(spaceOfPath(pathname, search))
    window.scrollTo(0, 0)
  }, [pathname, search])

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
  const { goHome } = useAuth()
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const qrCode = path === '/' && new URLSearchParams(location.search).has('code')
  const profHome = useProfHome(path === '/' && !qrCode)
  // Salle d'essai ajoutée au compte Google : « Mes salles », quelle que soit la page de retour
  if (goHome && path !== '/prof') return { to: '/prof' }
  if (path === '/') {
    // QR code déjà imprimé (/?code=…) : toujours la salle, même pour un prof
    if (!qrCode && !isCreatingRoom()) {
      // Prof déjà connecté (Google, ou essai avec une salle) : « Mes salles ». Jamais un étudiant.
      if (profHome === true) return { to: '/prof' }
      if (profHome === 'pending') return { wait: true }
    }
    const to = homeRedirect(location)
    return to && { to }
  }
  // Anciennes adresses de la connexion par e-mail (favoris, liens d'e-mails) : page de connexion
  if (path === '/prof/reset') return { to: '/prof/connexion' }
  if (path === '/prof/connexion' && new URLSearchParams(location.search).has('mode')) {
    return { to: '/prof/connexion', state: location.state }
  }
  if (loading) return null
  if (isProtected(path) && !prof) {
    // Après la connexion, retour à la page demandée (sans l'ancien ?mode=signup)
    const params = new URLSearchParams(location.search)
    params.delete('mode')
    const query = params.toString()
    return { to: '/prof/connexion', state: { from: location.pathname + (query ? `?${query}` : '') } }
  }
  if (path === '/prof/connexion' && prof) return { to: location.state?.from || '/prof' }
  return null
}

export default function App() {
  const location = useLocation()
  const redirect = useRedirect(location)
  const { goHome, homeReached } = useAuth()
  useEffect(() => {
    if (goHome && location.pathname.replace(/\/+$/, '') === '/prof') homeReached()
  }, [goHome, location.pathname, homeReached])
  // Vérification en cours (prof qui ouvre le site) : écran de chargement, sans montrer la landing
  if (redirect?.wait) return <><BootScreen /><CoverScreen /></>
  if (redirect) return <><Navigate to={redirect.to} state={redirect.state} replace /><CoverScreen /></>
  return (
    <>
      {/* Message du retour de Google (salle ajoutée, annulation…), sur n'importe quelle page */}
      <AuthNotice />
      <AnimatePresence mode="wait" initial={false}>
        <Page key={location.pathname} pathname={location.pathname} search={location.search}>
          <AppRoutes location={location} />
        </Page>
      </AnimatePresence>
      <CoverScreen />
    </>
  )
}

/**
 * Écran de transition (coverScreen.js) : fond uni + « C » animé, comme l'écran de chargement.
 * Dans la couche du dessus du navigateur (popover) : il passe aussi devant une fenêtre ouverte
 * (« Créer une salle »). Sans popover (vieux navigateur) : simple calque fixe tout en haut.
 */
function CoverScreen() {
  const { shown, leaving } = useCover()
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (el?.showPopover && !el.matches(':popover-open')) {
      try { el.showPopover() } catch { /* déjà affiché */ }
    }
  }, [shown])
  if (!shown) return null
  return (
    <div ref={ref} popover="manual" className={`boot cover-screen${leaving ? ' is-leaving' : ''}`} role="status" aria-label="Préparation de votre salle…" aria-busy="true">
      <ClarioLoader />
    </div>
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

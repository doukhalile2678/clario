import Prof from './Prof.jsx'
import ResetPassword from './ResetPassword.jsx'
import Student from './Student.jsx'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  // Palette « vidéoprojecteur » pour les écrans prof (tous les écrans restent clairs)
  document.body.classList.toggle('prof', path.startsWith('/prof'))
  if (path === '/prof/reset') return <ResetPassword />
  return path === '/prof' ? <Prof /> : <Student />
}

import Prof from './Prof.jsx'
import ResetPassword from './ResetPassword.jsx'
import Student from './Student.jsx'
import PrintQr from './PrintQr.jsx'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  // Palette « vidéoprojecteur » pour les écrans prof (tous les écrans restent clairs)
  // Page imprimable du QR : blanche, hors design sombre
  const print = path === '/prof/qr'
  document.body.classList.toggle('prof', path.startsWith('/prof') && !print)
  document.body.classList.toggle('print-body', print)
  if (print) return <PrintQr />
  if (path === '/prof/reset') return <ResetPassword />
  return path === '/prof' ? <Prof /> : <Student />
}

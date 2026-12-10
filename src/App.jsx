import Prof from './Prof.jsx'
import Student from './Student.jsx'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  // Palette « vidéoprojecteur » pour les écrans prof (tous les écrans restent clairs)
  document.body.classList.toggle('prof', path === '/prof')
  return path === '/prof' ? <Prof /> : <Student />
}

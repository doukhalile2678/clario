import Prof from './Prof.jsx'
import Student from './Student.jsx'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  // Thème : écrans prof sombres, écran étudiant clair
  document.body.classList.toggle('dark', path === '/prof')
  return path === '/prof' ? <Prof /> : <Student />
}

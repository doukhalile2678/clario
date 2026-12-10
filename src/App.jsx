import Prof from './Prof.jsx'
import Student from './Student.jsx'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  return path === '/prof' ? <Prof /> : <Student />
}

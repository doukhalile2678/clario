import { useCallback, useEffect, useState } from 'react'

const KEY = 'clario_student_theme' // 'dark' | 'light' (absent = suit le téléphone)
const media = () => window.matchMedia?.('(prefers-color-scheme: dark)')

function saved() {
  try { return localStorage.getItem(KEY) } catch { return null }
}

/**
 * Mode sombre étudiant. Au premier lancement : réglage du téléphone ; ensuite : le choix mémorisé.
 * active = false (landing) : la classe n'est pas posée sur <body>.
 */
export default function useStudentTheme(active) {
  const [choice, setChoice] = useState(saved)
  const [system, setSystem] = useState(() => !!media()?.matches)

  useEffect(() => {
    const m = media()
    if (!m) return
    const onChange = (e) => setSystem(e.matches)
    m.addEventListener?.('change', onChange)
    return () => m.removeEventListener?.('change', onChange)
  }, [])

  const dark = choice ? choice === 'dark' : system

  useEffect(() => {
    document.body.classList.toggle('student-dark', active && dark)
    return () => document.body.classList.remove('student-dark')
  }, [active, dark])

  const toggle = useCallback(() => {
    const next = dark ? 'light' : 'dark'
    try { localStorage.setItem(KEY, next) } catch { /* ignoré */ }
    setChoice(next)
  }, [dark])

  return { dark, toggle }
}

export function ThemeToggle({ theme, className = '' }) {
  return (
    <button
      type="button"
      className={`secondary small theme-toggle ${className}`}
      onClick={theme.toggle}
      aria-label={theme.dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
      title={theme.dark ? 'Mode clair' : 'Mode sombre'}
    >
      {theme.dark ? '☀️' : '🌙'}
    </button>
  )
}

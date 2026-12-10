import { useEffect } from 'react'

export const APP_NAME = 'Clario AI'
// Titre complet d'index.html (landing), gardé pour y revenir
const HOME_TITLE = typeof document !== 'undefined' ? document.title : APP_NAME

/**
 * Titre de l'onglet : « Mes salles · Clario AI », « sql · Clario AI »…
 * Sans argument (landing) : le titre complet d'index.html.
 */
export default function usePageTitle(...parts) {
  const clean = parts.filter(Boolean)
  const title = clean.length ? [...clean, APP_NAME].join(' · ') : HOME_TITLE
  useEffect(() => { document.title = title }, [title])
}

import { useEffect } from 'react'

// Champs où la sélection, le copier-coller et le menu du navigateur restent possibles
const EDITABLE = 'input, textarea, [contenteditable="true"]'
const isEditable = (target) => !!target?.closest?.(EDITABLE)

/**
 * Écrans étudiant (salle, « Mes cours », code) : comportement d'appli, pas de page web.
 * Pose la classe body.student-app (règles CSS) et bloque, hors champs de saisie :
 * le menu de l'appui long / clic droit, la sélection de texte et le glisser.
 * La landing et l'écran du prof ne sont pas concernés (active = false).
 */
export default function useAppLike(active) {
  useEffect(() => {
    if (!active) return
    const block = (e) => { if (!isEditable(e.target)) e.preventDefault() }
    document.body.classList.add('student-app')
    // capture : avant tout le reste ; les gestionnaires React (appui long → emojis) restent appelés
    document.addEventListener('contextmenu', block, true)
    document.addEventListener('selectstart', block, true)
    document.addEventListener('dragstart', block, true)
    return () => {
      document.body.classList.remove('student-app')
      document.removeEventListener('contextmenu', block, true)
      document.removeEventListener('selectstart', block, true)
      document.removeEventListener('dragstart', block, true)
    }
  }, [active])
}

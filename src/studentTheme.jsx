import Menu, { MenuLabel } from './Menu.jsx'
import { ThemeChoice } from './ui.jsx'

/**
 * Thème de l'étudiant : Clair / Sombre / Auto, clair par défaut, gardé sur l'appareil (src/theme.js).
 * Le thème est posé par App selon l'adresse ; ce hook ne garde que l'ancienne interface.
 * (Lot 3 de la refonte : le choix passera dans le menu ☰ de l'écran étudiant.)
 */
export default function useStudentTheme() {
  return { space: 'etudiant' }
}

/** Bouton d'apparence : ouvre le choix Clair / Sombre / Auto. */
export function ThemeToggle({ className = '' }) {
  return (
    <Menu label="Apparence" icon="theme" className={`theme-toggle ${className}`}>
      {() => (
        <>
          <MenuLabel>Apparence</MenuLabel>
          <ThemeChoice space="etudiant" />
        </>
      )}
    </Menu>
  )
}

import { useEffect } from 'react'

/**
 * Développement uniquement : affiche dans la console chaque décalage de mise en page
 * (PerformanceObserver « layout-shift »). Objectif : la valeur reste à 0.
 */
export default function useLayoutShiftLog() {
  useEffect(() => {
    if (!import.meta.env.DEV) return
    if (!('PerformanceObserver' in window) || !PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) return
    let total = 0
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        total += entry.value
        console.warn(
          `[Layout shift] ${entry.value.toFixed(4)} (cumul ${total.toFixed(4)})${entry.hadRecentInput ? ' — juste après une saisie' : ''}`,
          (entry.sources ?? []).map((s) => s.node).filter(Boolean),
        )
      }
    })
    observer.observe({ type: 'layout-shift', buffered: true })
    console.info('[Layout shift] Surveillance active : tout décalage sera affiché ici.')
    return () => observer.disconnect()
  }, [])
}

import { useEffect } from 'react'

/**
 * Ferme une fenêtre modale à la touche Échap (motif « dialog » des pratiques ARIA) : tant que `ouverte` est vrai, Échap
 * appelle `fermer`, comme la croix de la fenêtre. Une touche Échap déjà traitée par un champ de la fenêtre
 * (`preventDefault`) ne la ferme pas.
 */
export function useFermetureParEchap(ouverte: boolean, fermer: () => void): void {
  useEffect(() => {
    if (!ouverte) return
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) fermer()
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [ouverte, fermer])
}

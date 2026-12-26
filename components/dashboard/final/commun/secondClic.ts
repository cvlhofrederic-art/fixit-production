import { useCallback, useLayoutEffect, useRef, type MouseEvent } from 'react'

/** Moment du dernier clic simple, gardé hors des écrans : une vue en remplace une autre. */
const clicSimple = { a: 0 }

/**
 * Double clic sur une ligne : le premier clic ouvre une vue, le second tombe au même endroit sur cette vue, où il
 * accepterait une offre ou changerait un statut sans qu'on l'ait visé. À poser en `onClickCapture` sur la vue : un clic
 * redoublé, commencé avant qu'elle arrive, n'y fait rien. Au clavier et au premier clic, rien ne change.
 * `montree` : ce que montre la vue ; quand il change, c'est une nouvelle vue.
 */
export function useSecondClicEcarte(montree?: string): (e: MouseEvent) => void {
  const arrivee = useRef(0)
  useLayoutEffect(() => { arrivee.current = performance.now() }, [montree])
  return useCallback((e: MouseEvent) => {
    if (e.detail <= 1) clicSimple.a = performance.now()
    else if (arrivee.current > clicSimple.a) {
      e.preventDefault()
      e.stopPropagation()
    }
  }, [])
}

'use client'

import { useLayoutEffect, useRef, type RefObject } from 'react'
import { declarerEntree } from './mouvement'

/**
 * Animation d'entrée d'un graphique : elle joue avec celle du bloc qui le contient. L'inscription se fait pendant le rendu
 * de l'écran, avant que `EcranFinal` lance les entrées : un graphique inscrit après l'affichage ne s'animerait pas.
 */
export function useEntree<T extends HTMLElement>(element: RefObject<T | null>, jouer: (element: T, retard: number) => void): void {
  const derniere = useRef(jouer)
  useLayoutEffect(() => { derniere.current = jouer })
  useLayoutEffect(() => {
    const e = element.current
    return e ? declarerEntree(e, (retard) => derniere.current(e, retard)) : undefined
  }, [element])
}

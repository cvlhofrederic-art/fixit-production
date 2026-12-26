'use client'

import { useEffect, useRef } from 'react'

/** Reconnaît l'entrée d'historique posée ici. */
const MARQUE = 'vueFinale'
const estPosee = (etat: unknown): etat is Record<string, unknown> => typeof etat === 'object' && etat !== null && (etat as Record<string, unknown>)[MARQUE] === true

/** Quitte l'entrée posée ici, si c'est celle où l'on est. Sa marque part d'abord : elle ne se quitte qu'une fois. */
function quitterLEntree(): void {
  const etat: unknown = window.history.state
  if (!estPosee(etat)) return
  window.history.replaceState({ ...etat, [MARQUE]: false }, '')
  window.history.back()
}

/**
 * Vue ouverte à la place d'une liste, dans le même écran : le Retour du téléphone ou du navigateur la referme, au lieu de
 * quitter l'écran. Elle a pour cela son entrée d'historique, à la même adresse.
 */
export function useRetourFerme(ouverte: boolean, fermer: () => void): void {
  const derniere = useRef(fermer)
  useEffect(() => { derniere.current = fermer })
  useEffect(() => {
    if (!ouverte) {
      // De retour depuis un autre écran : la vue n'est plus là, son entrée si.
      quitterLEntree()
      return
    }
    window.history.pushState({ [MARQUE]: true }, '')
    const surRetour = ({ state }: PopStateEvent) => {
      // Une ancre de la page (« Aller au contenu ») passe aussi par ici, avec un état vide : la vue reste ouverte.
      if (state && !estPosee(state)) derniere.current()
    }
    window.addEventListener('popstate', surRetour)
    return () => {
      window.removeEventListener('popstate', surRetour)
      // Refermée par son bouton : sans cela, le Retour suivant ne ferait rien. Partie vers un autre écran, l'entrée est la sienne.
      quitterLEntree()
    }
  }, [ouverte])
}

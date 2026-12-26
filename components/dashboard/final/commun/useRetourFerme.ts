'use client'

import { useEffect, useRef } from 'react'

/** Reconnaît les entrées d'historique posées ici : la première vue ouverte porte 1, celle ouverte par-dessus 2… */
const MARQUE = 'vueFinale'

/** Rang de la vue à qui appartient une entrée d'historique ; 0 pour celle d'un écran. */
function rangDe(etat: unknown): number {
  const rang = typeof etat === 'object' && etat !== null ? (etat as Record<string, unknown>)[MARQUE] : 0
  return typeof rang === 'number' ? rang : 0
}

/** Quitte les entrées posées ici au-delà de ce nombre de vues. La marque part d'abord : une entrée ne se quitte qu'une fois. */
function quitterLesEntrees(auDela: number): void {
  const etat: unknown = window.history.state
  const rang = rangDe(etat)
  if (rang <= auDela) return
  window.history.replaceState({ ...(etat as Record<string, unknown>), [MARQUE]: 0 }, '')
  window.history.go(auDela - rang)
}

/**
 * Vue ouverte à la place d'une liste, dans le même écran : le Retour du téléphone ou du navigateur la referme, au lieu de
 * quitter l'écran. Elle a pour cela son entrée d'historique, à la même adresse. Un nombre quand une vue en ouvre une autre
 * (la fiche d'un matériau depuis une situation) : chacune a la sienne, et chaque Retour en referme une.
 */
export function useRetourFerme(ouvertes: boolean | number, fermer: () => void): void {
  const profondeur = Number(ouvertes)
  const etatActuel = useRef({ fermer, profondeur })
  useEffect(() => { etatActuel.current = { fermer, profondeur } })
  useEffect(() => {
    // Refermée par son bouton, ou de retour depuis un autre écran : la vue n'est plus là, son entrée si.
    if (rangDe(window.history.state) > profondeur) quitterLesEntrees(profondeur)
    else if (rangDe(window.history.state) < profondeur) window.history.pushState({ [MARQUE]: profondeur }, '')
  }, [profondeur])
  const ouverte = profondeur > 0
  useEffect(() => {
    if (!ouverte) return
    const surRetour = ({ state }: PopStateEvent) => {
      // Une ancre de la page (« Aller au contenu ») passe aussi par ici, avec un état vide : la vue reste ouverte.
      if (state && rangDe(state) < etatActuel.current.profondeur) etatActuel.current.fermer()
    }
    window.addEventListener('popstate', surRetour)
    return () => {
      window.removeEventListener('popstate', surRetour)
      // Écran quitté, vue ouverte : sans cela, le Retour suivant ne ferait rien. Partie vers un autre écran, l'entrée est la sienne.
      quitterLesEntrees(0)
    }
  }, [ouverte])
}

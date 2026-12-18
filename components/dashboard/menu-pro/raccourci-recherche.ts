'use client'

import { useSyncExternalStore } from 'react'

/**
 * Raccourci de la recherche du tableau de bord pro, le même dans les deux designs (Rétro : V5Sidebar ; nouveau :
 * EnTeteNouveau). Sur Mac, Ctrl+K appartient aux champs de texte (effacer la fin de la ligne) : seul ⌘K est pris.
 * Ailleurs, Ctrl+K. Jamais avec Alt ni Maj (Ctrl+Maj+K duplique l'onglet sous Edge).
 */

type ToucheClavier = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

/** Mac, iPhone ou iPad (plateforme déclarée par le navigateur). */
export function estAppareilApple(): boolean {
  return /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')
}

/** La touche pressée est-elle le raccourci de la recherche ? `apple` : valeur d'estAppareilApple, lue une fois. */
export function estRaccourciRecherche(e: ToucheClavier, apple: boolean): boolean {
  const modificateur = apple ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (!modificateur || e.altKey || e.shiftKey) return false
  return typeof e.key === 'string' && e.key.toLowerCase() === 'k'
}

const aucunAbonnement = () => () => {}

/** Libellé du raccourci affiché à l'écran : ⌘K sur Mac, Ctrl K ailleurs (et au rendu serveur). */
export function useLibelleRaccourciRecherche(): string {
  return useSyncExternalStore(aucunAbonnement, () => (estAppareilApple() ? '⌘K' : 'Ctrl K'), () => 'Ctrl K')
}

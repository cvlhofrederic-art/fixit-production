import { useSyncExternalStore } from 'react'
import { LARGEUR_TELEPHONE } from './largeurs'

function suivre(change: () => void): () => void {
  window.addEventListener('resize', change)
  return () => window.removeEventListener('resize', change)
}

/** Vrai tant que la fenêtre ne dépasse pas cette largeur ; une tablette que l'on tourne la change en cours de route. */
export const useFenetreEtroite = (largeur: number): boolean => useSyncExternalStore(suivre, () => window.innerWidth <= largeur, () => false)

/** Vrai tant que la feuille du design range l'écran en version téléphone. */
export const useTelephone = (): boolean => useFenetreEtroite(LARGEUR_TELEPHONE)

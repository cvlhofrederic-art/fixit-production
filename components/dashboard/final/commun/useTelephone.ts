import { useSyncExternalStore } from 'react'
import { LARGEUR_TELEPHONE } from './largeurs'

function suivre(change: () => void): () => void {
  window.addEventListener('resize', change)
  return () => window.removeEventListener('resize', change)
}

/** Vrai tant que la feuille du design range l'écran en version téléphone. */
export const useTelephone = (): boolean => useSyncExternalStore(suivre, () => window.innerWidth <= LARGEUR_TELEPHONE, () => false)

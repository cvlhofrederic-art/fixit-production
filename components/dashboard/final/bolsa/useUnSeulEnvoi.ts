import { useCallback, useRef } from 'react'

/** Un second appui avant la réponse du serveur n'envoie rien : l'état du bouton n'est à jour qu'au rendu suivant. */
export function useUnSeulEnvoi(): (envoi: () => Promise<unknown>) => Promise<void> {
  const enCours = useRef(false)
  return useCallback(async (envoi) => {
    if (enCours.current) return
    enCours.current = true
    try {
      await envoi()
    } finally {
      enCours.current = false
    }
  }, [])
}

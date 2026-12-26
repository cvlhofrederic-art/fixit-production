import { useCallback, useRef, useState } from 'react'

/**
 * Envois qui attendent leur réponse, un seul à la fois par clé. Tenus par l'écran : changer d'onglet et revenir n'en
 * permet pas un second. `envoyer` rend `undefined` quand rien n'est parti.
 */
export function useEnvois() {
  // L'état n'est à jour qu'au rendu suivant : c'est la référence qui arrête un double appui.
  const partis = useRef(new Set<string>())
  const [enCours, setEnCours] = useState<ReadonlySet<string>>(new Set())
  const envoyer = useCallback(async <T>(cle: string, envoi: () => Promise<T>): Promise<T | undefined> => {
    if (partis.current.has(cle)) return undefined
    partis.current.add(cle)
    setEnCours(new Set(partis.current))
    try {
      return await envoi()
    } finally {
      partis.current.delete(cle)
      setEnCours(new Set(partis.current))
    }
  }, [])
  return { enCours, envoyer }
}

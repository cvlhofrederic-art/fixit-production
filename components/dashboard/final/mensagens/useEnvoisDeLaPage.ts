import { useMemo } from 'react'
import { creerMagasin, useMagasin } from './magasin'

const PARTIS = creerMagasin<true>()

/** Un seul envoi à la fois par clé ; `undefined` quand rien n'est parti. */
async function unSeul<T>(cle: string, envoi: () => Promise<T>): Promise<T | undefined> {
  if (PARTIS.lire().has(cle)) return undefined
  PARTIS.poser(cle, true)
  try {
    return await envoi()
  } finally {
    PARTIS.poser(cle, undefined)
  }
}

/**
 * Envois qui attendent leur réponse. À la différence de `commun/useEnvois`, l'écran quitté puis rouvert les connaît encore :
 * le texte gardé d'un message en route ne peut pas partir une seconde fois.
 */
export function useEnvoisDeLaPage() {
  const partis = useMagasin(PARTIS)
  const enCours = useMemo(() => new Set(partis.keys()), [partis])
  return { enCours, unSeul }
}

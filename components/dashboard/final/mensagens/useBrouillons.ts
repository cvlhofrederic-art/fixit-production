import { useCallback } from 'react'
import { creerMagasin, useMagasin } from './magasin'

/** Messages commencés, par compte et par contact : changer de conversation ou d'écran ne les efface pas. */
const GARDES = creerMagasin<string>()

export function useBrouillons(compte: string) {
  useMagasin(GARDES)
  const lire = useCallback((contact: string): string => GARDES.lire().get(`${compte} ${contact}`) ?? '', [compte])
  const ecrire = useCallback((contact: string, texte: string) => GARDES.poser(`${compte} ${contact}`, texte || undefined), [compte])
  /** Le texte est parti ; ce qui a été tapé à la suite pendant l'envoi reste seul, sinon le début partirait deux fois. */
  const effacerLeParti = useCallback((contact: string, parti: string) => {
    const garde = lire(contact)
    if (garde.startsWith(parti)) ecrire(contact, garde.slice(parti.length).trimStart())
  }, [lire, ecrire])
  return { lire, ecrire, effacerLeParti }
}

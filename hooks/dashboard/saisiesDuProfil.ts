import { useEffect } from 'react'
import { formulaireDepuisConditions } from '@/lib/conditions-intervention-formulaire'
import type { ConditionsDuPro } from './useConditionsIntervention'
import type { PaiementDuPro } from './useModesDePaiement'
import type { ZonesDuPro } from './useZonesIntervention'

/** Cartes de Mon profil dont la saisie n'est gardée que par leur bouton « Enregistrer » : quitter l'écran la perd. */
export type CarteDuProfil = 'paiement' | 'zones' | 'conditions'

/** Leur nom dans une phrase. */
export const NOMS_DES_CARTES: Readonly<Record<CarteDuProfil, { fr: string; pt: string }>> = {
  paiement: { fr: 'paiement', pt: 'pagamento' },
  zones: { fr: 'zones', pt: 'zonas' },
  conditions: { fr: 'conditions', pt: 'condições' },
}

const pareils = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

export const paiementChange = ({ reglages, enregistres }: Pick<PaiementDuPro, 'reglages' | 'enregistres'>): boolean =>
  enregistres !== null && !pareils(reglages, enregistres)

/** Changées à la main : la carte du Rétro s'ouvre parfois sur la copie du poste, que la fiche n'a pas. */
export const zonesChangees = ({ zones, depart }: Pick<ZonesDuPro, 'zones' | 'depart'>): boolean =>
  depart !== null && !pareils(zones, depart)

/** « 50 » et « 50,00 » disent le même prix : la saisie se compare aussi une fois lue. */
export function conditionsChangees({ pret, formulaire, apercu, enregistrees }: Pick<ConditionsDuPro, 'pret' | 'formulaire' | 'apercu' | 'enregistrees'>): boolean {
  if (!pret) return false
  const reference = formulaireDepuisConditions(enregistrees)
  return !pareils(formulaire, reference) && !(apercu && pareils(formulaireDepuisConditions(apercu), reference))
}

/** Cartes de l'écran Rétro qui ont une saisie à enregistrer (celui du nouveau design les suit lui-même). */
const aEnregistrer = new Set<CarteDuProfil>()

/** Une carte de Mon profil (Rétro) signale sa saisie pas encore enregistrée, tant qu'elle est affichée. */
export function useSignalerLaSaisie(carte: CarteDuProfil, changee: boolean): void {
  useEffect(() => {
    if (!changee) return undefined
    aEnregistrer.add(carte)
    return () => { aEnregistrer.delete(carte) }
  }, [carte, changee])
}

/** Noms des saisies que perdrait un changement d'écran, dans l'ordre des cartes. */
export const saisiesAPerdre = (langue: 'fr' | 'pt'): string[] =>
  (Object.keys(NOMS_DES_CARTES) as CarteDuProfil[]).filter((carte) => aEnregistrer.has(carte)).map((carte) => NOMS_DES_CARTES[carte][langue])

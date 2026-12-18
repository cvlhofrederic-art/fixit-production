// Adresse du siège imprimée sur un document BTP tiré d'un autre (facture totale ou facture d'acompte émise depuis
// un devis, acompte ou avoir tiré d'une facture, devis dupliqué) : celle du profil au jour de l'émission, pas celle
// figée dans le document d'origine. Même règle que le RIB (lib/rib-profil.ts, appliquerRibCourant) et la forme
// juridique (lib/statut-juridique-btp.ts, appliquerFormeProfil).
//
// Constat du 09/12/2026 : après un transfert de siège mis à jour au profil, une facture tirée d'un devis antérieur
// portait encore l'ancienne adresse. L'adresse du vendeur est une mention obligatoire de la facture (art. 242 nonies A
// de l'annexe II au CGI) : elle doit être celle du jour.

import { titleCaseAddress } from '@/lib/devis-utils'

/** Porteur de l'adresse du profil (fiche `profiles_artisan`) : `company_address`, à défaut `address`. */
export interface ProfilAdresseSiege {
  company_address?: string | null
  address?: string | null
}

/** Adresse du siège au profil, mise en forme comme le formulaire BTP la propose ('' si le profil n'en a pas). */
export function adresseSiegeProfil(profil: object | null | undefined): string {
  const p = (profil ?? {}) as ProfilAdresseSiege
  const brute = [p.company_address, p.address].find((a) => typeof a === 'string' && a.trim() !== '')
  return brute ? titleCaseAddress(brute.trim()) : ''
}

/**
 * Le document avec l'adresse du siège du profil. Profil sans adresse : le document tel quel (son adresse d'origine
 * vaut mieux qu'un champ vide).
 */
export function appliquerAdresseSiegeCourante<T extends Record<string, unknown>>(
  doc: T,
  profil: object | null | undefined,
): T {
  const adresse = adresseSiegeProfil(profil)
  return adresse ? { ...doc, companyAddress: adresse } : doc
}

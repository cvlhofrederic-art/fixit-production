/**
 * Moteur de rentabilité (lib/rentabilite/engine.ts) appliqué aux comptes d'un chantier : part des charges fixes de sa période,
 * charges sociales, impôt et net. Commun à l'écran Rentabilité d'avant et à celui du design final. Module pur.
 */

import { formeMoteurRentabilite } from '@/lib/btp/pays-societe'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { calculeRentabilite } from '@/lib/rentabilite/engine'
import type { PeriodeFraisStructure } from '@/lib/rentabilite/periode-frais-structure'
import { calculeQuotePartFixes } from '@/lib/rentabilite/repartition'
import type { FormeJuridique, Juridiction, RefTaux, ResultatRentabilite } from '@/lib/rentabilite/types'

/** Chiffre d'affaires et coûts d'un chantier, hors taxes et sans charges fixes. */
export interface ComptesPourMoteur {
  id: string
  ca: number
  /** Prix de la fiche. */
  prix: number
  mainOeuvre: number
  materiaux: number
  /** Carburant, péages et autres coûts. */
  frais: number
}

/** Société : c'est elle qui dit l'impôt et les charges sociales. */
export interface ProfilFiscal {
  juridiction: Juridiction
  formeJuridique: FormeJuridique
  regimeTva: string
}

/** Profil de la société d'après ses réglages ; `pays` sert quand ils ne disent pas le leur. */
export function profilFiscal(reglages: Partial<BTPSettings> | undefined, pays: Juridiction): ProfilFiscal {
  return {
    juridiction: reglages?.country || pays,
    formeJuridique: formeMoteurRentabilite(reglages?.statut_juridique || 'auto_entrepreneur', reglages?.taux_is) as FormeJuridique,
    regimeTva: reglages?.regime_tva || 'reel_normal',
  }
}

/**
 * Part des charges fixes que porte un chantier : charges de sa période (mois × charges du mois) × son CA ÷ CA de cette
 * période, soit le taux de frais de structure de sa période appliqué à son CA (lib/rentabilite/periode-frais-structure.ts).
 */
export function partDesChargesFixes(ca: number, joursReel: number, periode: PeriodeFraisStructure | undefined, chargesDuMois: number): number {
  return calculeQuotePartFixes({
    mode: 'prorata_ca',
    ca_chantier: ca,
    ca_total_periode: periode?.caPeriode ?? 0,
    jours_chantier: joursReel,
    jours_total_periode: 22,
    charges_fixes_mensuelles: chargesDuMois,
    duree_mois: periode?.mois ?? 0,
  })
}

export function resultatDuMoteur(
  { id, ca, prix, mainOeuvre, materiaux, frais }: ComptesPourMoteur, partFixe: number,
  { profil, refTaux, date }: { profil: ProfilFiscal; refTaux: RefTaux[]; date: Date },
): ResultatRentabilite {
  return calculeRentabilite({
    chantier_id: id,
    montant_facture_ht: ca,
    montant_devis_ht: prix,
    couts: { materiaux, main_oeuvre: mainOeuvre, sous_traitance: 0, frais_annexes: frais },
    masse_salariale_brute: mainOeuvre,
    juridiction: profil.juridiction,
    forme_juridique: profil.formeJuridique,
    regime_tva: profil.regimeTva,
    periode: date,
  }, refTaux, partFixe)
}

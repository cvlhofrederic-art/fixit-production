/**
 * Ce que la fenêtre « Facturer » annonce avant d'émettre : les montants du document qui partira, au centime. Logique pure.
 */

import { buildAcompteLinesParTaux, totalBasesCents } from '@/lib/acompte-par-taux'
import { somme } from '@/lib/btp/painel'
import { numeroDe } from '@/lib/documents/liste-effective'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { acomptesDejaFacturesPourDevis, acomptesEmisPourDevis } from '@/lib/facture-depuis-devis'

type Factures = Record<string, unknown>[]

export interface AcomptesDuDevis {
  numeros: string[]
  /** Rangs dans l'échéancier. */
  ordres: number[]
  /** Hors taxes, avoirs déduits : ce que la facture totale retire. */
  montant: number
}

/** Acomptes émis sur un devis et encore facturés : un acompte annulé, ou couvert par un avoir, n'en est plus. */
export function acomptesDuDevis(devis: DevisDocument, factures: Factures): AcomptesDuDevis {
  const emis = acomptesEmisPourDevis(devis, factures)
  return {
    numeros: emis.map((acompte) => numeroDe(acompte as { docNumber?: string })), ordres: emis.map(({ acompteOrdre }) => Number(acompteOrdre)),
    montant: totalBasesCents(acomptesDejaFacturesPourDevis(devis, factures).basesParTaux) / 100,
  }
}

/** Montant hors taxes de l'acompte tel qu'il partirait : la dernière échéance solde le devis au centime. */
export function montantDeLAcompte(devis: DevisDocument, factures: Factures, pourcentage: number): number {
  const lignes = buildAcompteLinesParTaux(devis, pourcentage, { dejaFacture: acomptesDejaFacturesPourDevis(devis, factures) })
  return somme(lignes.map(({ totalHT }) => totalHT))
}

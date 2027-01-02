// Chiffre d'affaires et argent reçu d'un artisan d'après ses factures, pour l'accueil de l'appli
// (components/pro-mobile/pages/MobileHomeSection.tsx). Mêmes règles que Statistiques et Revenus sur l'ordinateur
// (components/dashboard/StatsRevenusSection.tsx) : toute facture émise compte dans le chiffre d'affaires, payée ou non ;
// l'argent reçu dans un mois vient des factures et des acomptes payés, à la date du document.

import { cleDate, lireDateLocale } from '@/lib/agenda/dates'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { chiffresDesFactures, totalHT } from './encaissements'
import type { FactureLisible } from './liste-effective'

/** Facture telle que l'appareil ou la base la donne, avec sa date. */
export interface FactureDatee extends FactureLisible {
  docDate?: string | null
}

export interface RecettesDesFactures {
  /** Hors taxes, avoirs déduits. */
  chiffreAffaires: number
  /** Factures comptées. */
  nombre: number
  /** Argent reçu dans un mois (« AAAA-MM »), hors taxes, et nombre de paiements. */
  recuEn: (mois: string) => { montant: number; nombre: number }
}

/** `null` : aucune facture émise. Les rendez-vous terminés comptent alors, comme sur l'ordinateur. */
export function recettesDesFactures(documents: readonly FactureDatee[]): RecettesDesFactures | null {
  const { factures, encaissements } = chiffresDesFactures(documents, () => false)
  if (factures.length === 0) return null
  return {
    chiffreAffaires: factures.reduce((somme, facture) => somme + docRevenueHT(facture), 0),
    nombre: factures.length,
    recuEn: (mois) => {
      const recus = encaissements.filter(({ document: { docDate } }) => !!docDate && cleDate(lireDateLocale(docDate)).startsWith(mois))
      return { montant: totalHT(recus), nombre: recus.length }
    },
  }
}

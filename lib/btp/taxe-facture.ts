/**
 * TVA d'une facture de société BTP, la même pour Comptabilité & Fiscalité et pour Comptabilité intelligente (design final) :
 * deux calculs séparés donnaient deux chiffres pour les mêmes factures. L'écran Factures garde `tvaDuDocument`.
 */

import type { Country } from '@/lib/config/companyTypes'
import { buildDocumentLines } from '@/lib/devis-totals'
import { tvaDuDocument, type PersistedDocument } from '@/lib/documents/liste-factures'
import { docRevenueHT } from '@/lib/stats-doc-total'

/** Taux normal de chaque pays. */
export const TAUX_NORMAL: Readonly<Record<Country, number>> = { FR: 0.2, PT: 0.23 }

export interface TaxeDeFacture {
  /** null : la facture n'a que son total hors taxe, sa TVA est inconnue. */
  montant: number | null
  /** TVA de chaque taux ; vide pour une facture sans TVA. */
  taux: readonly { taux: number; montant: number }[]
  /** La TVA est due par le client (sous-traitance). */
  autoliquidee: boolean
}

/** Un nombre, même écrit en texte ; null s'il est absent ou illisible. */
function nombreLu(valeur: unknown): number | null {
  if (valeur === null || valeur === undefined || valeur === '') return null
  const nombre = Number(valeur)
  return Number.isFinite(nombre) ? nombre : null
}

/**
 * Les anciens noms des champs d'une ligne sont repris sous celui que lit le calcul, sinon son montant ne porterait aucune TVA.
 * Une ligne sans taux est au taux normal du pays.
 */
export function taxeDeLaFacture(document: object, pays: Country): TaxeDeFacture {
  const lines = buildDocumentLines(document as Parameters<typeof buildDocumentLines>[0]).map((ligne) => ({
    ...ligne, totalHT: nombreLu(ligne.totalHT ?? ligne.total_ht ?? ligne.total) ?? 0, tvaRate: nombreLu(ligne.tvaRate ?? ligne.tva_rate) ?? TAUX_NORMAL[pays] * 100,
  }))
  const aplati = { ...document, lines, laborLines: [], materialLines: [], fraisLines: [], fraisAnnexes: [], customTables: [] }
  const { breakdown, totalHT, totalTVA, regime } = tvaDuDocument(aplati as unknown as PersistedDocument, 'pro_societe')
  const totalSeul = regime === 'classique' && totalHT === 0 && docRevenueHT(document) !== 0
  return {
    montant: totalSeul ? null : totalTVA, taux: totalSeul ? [] : breakdown.map(({ rate, amount }) => ({ taux: rate, montant: amount })),
    autoliquidee: regime === 'autoliquidation_btp',
  }
}

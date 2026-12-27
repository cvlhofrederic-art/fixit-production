/**
 * Calculs de l'écran Recettes du design final d'une société BTP : dépenses datées, derniers paiements et nature de chacun.
 * Logique pure : ni React, ni lecture, ni texte affiché. Les montants viennent de lib/btp/painel.ts, hors taxes.
 */

import { cleDate } from '@/lib/agenda/dates'
import { genreFacture } from '@/lib/btp/genre-facture'
import { acomptesSurFacture, numeroDe, parentDe } from '@/lib/documents/liste-effective'
import { acomptesDeLaFacture } from '@/lib/documents/paiement-facture'
import { facturesEmisesPourDevis } from '@/lib/facture-depuis-devis'
import { jourDe, somme, type Facturation, type FacturePainel, type Mouvement, type Paiement } from './painel'

/** Les douze mois d'une année (premier jour de chacun). */
export const moisDeLAnnee = (annee: number): Date[] => Array.from({ length: 12 }, (_, i) => new Date(annee, i, 1))

/** Total atteint à la fin de chaque mois. */
export const cumul = (montants: readonly number[]): number[] => montants.map((_, i) => somme(montants.slice(0, i + 1)))

/** Facturé d'une année, avoirs déduits, et ce qui est encaissé sur ses factures, quel que soit le jour du paiement. */
export function bilanDeLAnnee({ factures, paiements }: Pick<Facturation, 'factures' | 'paiements'>, annee: number): { facture: number; encaisse: number } {
  const deLAnnee = (jour: string | null): boolean => jour?.startsWith(`${annee}-`) ?? false
  const total = (mouvements: readonly Mouvement[]): number => somme(mouvements.map(({ montantHT }) => montantHT))
  return {
    facture: total(factures.filter(({ jour }) => deLAnnee(jour))),
    encaisse: Math.max(0, total(paiements.filter(({ factureLe }) => deLAnnee(factureLe)))),
  }
}

/** Dépenses des chantiers et leur jour. */
export const mouvementsDesDepenses = (depenses: ReadonlyArray<{ amount?: unknown; date?: string | null }>): Mouvement[] =>
  depenses.map(({ amount, date }) => ({ jour: jourDe(date), montantHT: Number(amount) || 0 }))

const jourPuisNumero = (a: Paiement, b: Paiement): number => (a.jour ?? '').localeCompare(b.jour ?? '')
  || numeroDe(a.document).localeCompare(numeroDe(b.document), 'fr', { numeric: true })

/** Paiements d'un mois, du premier au dernier. */
export function paiementsDuMois(paiements: readonly Paiement[], mois: Date): Paiement[] {
  const prefixe = cleDate(mois).slice(0, 7)
  return paiements.filter(({ jour }) => jour?.startsWith(prefixe)).sort(jourPuisNumero)
}

/** Derniers paiements, le plus récent d'abord ; ceux dont le jour n'est pas connu passent après les autres. */
export const derniersPaiements = (paiements: readonly Paiement[], combien: number): Paiement[] =>
  [...paiements].sort((a, b) => jourPuisNumero(b, a)).slice(0, combien)

/** Ce que règle un paiement, d'après le document qui le porte. */
export type NatureDuPaiement =
  | { genre: 'acompte' | 'avoir' | 'situation' }
  /** Acompte émis sur une facture, qui porte déjà le montant entier des travaux. */
  | { genre: 'acompteSurFacture'; facture: string }
  /** Ce qu'il restait d'une facture après ses propres acomptes. */
  | { genre: 'solde' }
  /** Facture qui vient après les acomptes ou les situations de son devis. */
  | { genre: 'finale' }
  /** Seule facture de ses travaux. */
  | { genre: 'unique' }

const situationsDuDevis = (facture: FacturePainel, documents: readonly FacturePainel[]) =>
  facturesEmisesPourDevis({ docNumber: facture.sourceDevisNumber, id: facture.sourceDevisId }, documents as Parameters<typeof facturesEmisesPourDevis>[1])
    .filter((autre) => genreFacture(autre) === 'situation')

/** `documents` : devis et factures de la page, brouillons compris. */
export function natureDuPaiement(document: FacturePainel, documents: readonly FacturePainel[]): NatureDuPaiement {
  const parent = parentDe(document)
  const type = genreFacture(document)
  switch (type) {
    case 'avoir': return { genre: 'avoir' }
    case 'situation': return { genre: 'situation' }
    case 'acompte': return acomptesSurFacture(documents).has(parent) ? { genre: 'acompteSurFacture', facture: parent } : { genre: 'acompte' }
    default: {
      const acomptes = acomptesDeLaFacture(document, documents)
      const numero = numeroDe(document)
      if (acomptes.some((acompte) => parentDe(acompte) === numero)) return { genre: 'solde' }
      // Une facture de solde n'est jamais seule, même si ses acomptes ne sont plus dans la liste.
      return { genre: type === 'solde' || acomptes.length > 0 || situationsDuDevis(document, documents).length > 0 ? 'finale' : 'unique' }
    }
  }
}

// Chiffre d'affaires, encaissé et reste à encaisser des factures : chaque euro une seule fois.
//
// LE DÉFAUT (relevé par la relecture adverse du 02/12/2026)
// Le bouton « → Acompte » de la liste des factures émet des factures d'acompte SUR une facture déjà émise pour le
// montant entier des travaux (lib/acompte-prefill.ts : `parentInvoiceNumber` = numéro de la facture). Les écrans de
// chiffres additionnaient la facture ET ses acomptes : 20 000 € de CA pour 10 000 € de travaux, 17 000 € « à
// encaisser » quand le client avait déjà payé 3 000 €, et une facture marquée payée après ses acomptes encaissée deux
// fois.
//
// LA RÈGLE
// La facture parente porte le chiffre d'affaires ; ses acomptes sont les encaissements fractionnés de cette facture.
//   - chiffre d'affaires : la facture, pas ses acomptes (`facturesDuChiffreAffaires`) ;
//   - encaissé : chaque acompte payé, à sa date ; puis, si la facture est marquée payée, son RESTE seulement (son
//     montant moins ses acomptes payés), à la date de la facture ;
//   - à encaisser : la facture non payée, pour son reste.
// Une facture sans acompte sur elle garde exactement l'ancien calcul. L'acompte émis sur un DEVIS (déduit ensuite de
// la facture de solde) n'est pas concerné : c'est une facture du chiffre d'affaires comme une autre.
//
// Les montants sont hors taxes, comme partout dans ces écrans (lib/stats-doc-total.ts). La TVA de chaque document
// reste celle qu'il porte ; aucun écran de synthèse n'additionne la TVA des factures.

import { docRevenueHT } from '@/lib/stats-doc-total'
import {
  acomptesSurFacture, estAnnule, estDocumentEmis, estFacturePayee, facturesDuChiffreAffaires, type FactureLisible,
} from './liste-effective'

/** Un encaissement : le document payé, et ce qu'il apporte. */
export interface Encaissement<T> {
  document: T
  /** Montant HT encaissé. Pour une facture réglée en partie par ses acomptes : son reste seulement. */
  montantHT: number
}

/** Une facture qui attend un paiement, et ce qu'il en reste à encaisser. */
export interface ResteAEncaisser<T> {
  document: T
  montantHT: number
}

export interface ChiffresDesFactures<T> {
  /** Factures du chiffre d'affaires (`facturesDuChiffreAffaires`) : sans les acomptes émis sur une facture. */
  factures: T[]
  /** Factures du chiffre d'affaires marquées payées. */
  facturesPayees: T[]
  /** Encaissements : factures payées (pour leur reste) et acomptes sur facture payés. */
  encaissements: Encaissement<T>[]
  /** Factures en attente de paiement, pour leur reste ; une facture que ses acomptes ont soldée n'y est plus. */
  enAttente: ResteAEncaisser<T>[]
}

const centimes = (montant: number): number => Math.round(montant * 100)
const numeroDe = (doc: { docNumber?: string | null }): string => String(doc.docNumber || '').trim()
/** Document réellement émis et toujours valable : ni brouillon, ni annulé. */
const estValable = (doc: FactureLisible): boolean => estDocumentEmis(doc) && !estAnnule(doc)

/** Avoirs émis et valables, rangés par numéro du document qu'ils corrigent. */
function avoirsParParent<T extends FactureLisible>(liste: readonly T[]): Map<string, T[]> {
  const parParent = new Map<string, T[]>()
  for (const doc of liste) {
    const parent = String(doc.parentInvoiceNumber || '').trim()
    const avoir = typeof doc.factureSubType === 'string' && doc.factureSubType.trim() === 'avoir'
    if (!avoir || parent === '' || !estValable(doc)) continue
    const deja = parParent.get(parent)
    if (deja) deja.push(doc)
    else parParent.set(parent, [doc])
  }
  return parParent
}

/**
 * Chiffres des factures d'une liste de documents émis.
 *
 * `estEnAttente` : statuts d'une facture émise non payée, propres à chaque écran (« envoye » et « pending » pour
 * Statistiques et Revenus). `montantHT` : montant d'un document, par défaut celui des écrans de synthèse.
 */
export function chiffresDesFactures<T extends FactureLisible>(
  documents: readonly T[] | undefined,
  estEnAttente: (statut: string | null | undefined) => boolean,
  montantHT: (doc: T) => number = docRevenueHT,
): ChiffresDesFactures<T> {
  const liste = documents || []
  const factures = facturesDuChiffreAffaires(liste)
  const acomptesParFacture = acomptesSurFacture(liste)
  const avoirs = avoirsParParent(liste)
  // Ce qu'un acompte payé a encaissé : son montant, moins les avoirs émis sur lui (un acompte annulé par un avoir
  // n'encaisse plus rien).
  const encaisseParAcompte = (acompte: T): number => Math.max(
    0,
    centimes(montantHT(acompte)) + (avoirs.get(numeroDe(acompte)) || []).reduce((s, a) => s + centimes(montantHT(a)), 0),
  )

  const resultat: ChiffresDesFactures<T> = { factures, facturesPayees: [], encaissements: [], enAttente: [] }
  for (const facture of factures) {
    const acomptesPayes = (acomptesParFacture.get(numeroDe(facture)) || [])
      .filter((acompte) => estValable(acompte) && estFacturePayee(acompte.status))
    // Chaque acompte payé est un encaissement ; la facture ne compte plus que pour ce qui reste.
    let dejaEncaisse = 0
    for (const acompte of acomptesPayes) {
      const montant = encaisseParAcompte(acompte)
      if (montant <= 0) continue
      dejaEncaisse += montant
      resultat.encaissements.push({ document: acompte, montantHT: montant / 100 })
    }
    // Sans acompte payé sur elle, le reste est la facture entière : l'ancien calcul, à l'identique.
    const reste = dejaEncaisse === 0 ? montantHT(facture) : Math.max(0, centimes(montantHT(facture)) - dejaEncaisse) / 100
    rangerLaFacture(resultat, facture, reste, dejaEncaisse > 0, estEnAttente)
  }
  return resultat
}

/**
 * Range une facture du chiffre d'affaires selon son statut : payée, elle encaisse son reste ; en attente, elle le doit.
 * Une facture que ses acomptes payés ont soldée (reste nul) n'apporte rien et n'attend rien.
 */
function rangerLaFacture<T extends FactureLisible>(
  resultat: ChiffresDesFactures<T>,
  facture: T,
  reste: number,
  regleeEnPartie: boolean,
  estEnAttente: (statut: string | null | undefined) => boolean,
): void {
  const payee = estFacturePayee(facture.status)
  if (payee) resultat.facturesPayees.push(facture)
  if (regleeEnPartie && reste <= 0) return
  if (payee) resultat.encaissements.push({ document: facture, montantHT: reste })
  else if (estEnAttente(facture.status)) resultat.enAttente.push({ document: facture, montantHT: reste })
}

/** Somme des montants HT d'une liste d'encaissements ou de restes. */
export const totalHT = (lignes: ReadonlyArray<{ montantHT: number }>): number =>
  lignes.reduce((s, l) => s + centimes(l.montantHT), 0) / 100

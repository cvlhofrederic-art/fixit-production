/**
 * Pipeline commercial : une carte par devis et par facture, rangée dans l'étape que dit son statut. Partagé par l'écran de
 * l'artisan et les deux écrans de la société. Logique pure ; montants hors taxes.
 */

import type { SavedDocument } from '@/lib/types'
import { computeDocumentTotalHT } from '@/lib/devis-totals'
import { chiffresDesFactures } from '@/lib/documents/encaissements'
import { STATUTS_REMBOURSES, estPayee } from '@/lib/documents/paiement-facture'
import {
  estDevisSigne, estDocumentEmis, numeroDe, parentDe, type FactureLisible,
} from '@/lib/documents/liste-effective'

/** Étapes, dans l'ordre des colonnes. Aucun statut du logiciel ne mène à « En attente » ni à « Chantier en cours ». */
export type EtapePipeline = 'draft' | 'sent' | 'waiting' | 'signed' | 'building' | 'invoiced' | 'paid'

export interface CartePipeline {
  ref: string
  client: string
  montant: number
  stage: EtapePipeline
  service: string
  doc: SavedDocument
}

/** Montant hors taxes d'un document. */
export type MontantHT = (doc: SavedDocument) => number

// Statuts du navigateur (français) et de la base (anglais), comme le badge et le filtre de la liste des devis.
function computeStage(doc: SavedDocument): EtapePipeline {
  if (doc.signatureData || estDevisSigne(doc.status)) return 'signed'
  if (doc.status === 'envoye' || doc.status === 'sent') return 'sent'
  return 'draft'
}

// Brouillon : « brouillon » dans le navigateur, « draft » en base (à la lecture, la colonne prime sur raw_data).
const estBrouillon = (d: SavedDocument) => d.status === 'brouillon' || d.status === 'draft'

// Devis clos : annulé, refusé ou expiré (statuts du navigateur et de la base, comme useDocumentCancel). Refusé et expiré
// sont terminaux (DEVIS_TRANSITIONS, lib/validation.ts).
const STATUTS_DEVIS_CLOS = new Set(['annule', 'cancelled', 'refuse', 'rejected', 'expire', 'expired'])

/**
 * Devis du suivi (décision de Frédéric du 18/12/2026) : les devis clos sont masqués, comme ailleurs dans le tableau de
 * bord ; ils restaient dans « À envoyer », et dans le total. Les factures ont leur règle : cartesDesFactures.
 */
const devisSuivis = (documents: SavedDocument[]): SavedDocument[] =>
  documents.filter(d => d.docType !== 'facture' && !STATUTS_DEVIS_CLOS.has(String(d.status)))

type FactureSuivie = SavedDocument & FactureLisible

interface CarteFacture { doc: SavedDocument; montant: number; stage: 'paid' | 'invoiced' }

/**
 * Cartes des factures : la règle des Statistiques (chiffresDesFactures, lib/documents/encaissements.ts, #933), pour que
 * « Payé » montre l'argent encaissé et « Situation / Facture » ce qui reste à encaisser.
 *   - Factures du chiffre d'affaires seulement : ni annulées, ni avoirs ou acomptes d'une facture annulée. L'acompte
 *     émis sur un devis garde sa carte : la facture de solde le déduit.
 *   - Un acompte émis sur une facture n'a pas de carte à lui : la facture porte déjà le montant des travaux, il le
 *     compterait une seconde fois (décision de Frédéric du 18/12/2026). Ce qu'il a encaissé entre dans « Payé », sur la
 *     carte de sa facture, et la facture ne reste dans « Situation / Facture » que pour son reste. Soldée par ses
 *     acomptes payés, elle est donc dans « Payé », comme dans les Statistiques, même avant d'être marquée payée.
 *   - Une facture remboursée n'a rien à encaisser. Elle n'a de carte, dans « Payé », que pour les acomptes payés qui
 *     lui sont rattachés, comme dans les Statistiques.
 * Sans acompte payé sur elle, une facture a une seule carte, pour son montant, comme avant.
 */
function cartesDesFactures(documents: SavedDocument[], montantHT: MontantHT): CarteFacture[] {
  // « payee », ancienne écriture du navigateur, se lit « paid », comme dans estPayee.
  const factures: FactureSuivie[] = documents
    .filter(d => d.docType === 'facture' && !estBrouillon(d))
    .map(d => (estPayee(d) && d.status !== 'paid' ? { ...d, status: 'paid' } : d))
  const { factures: duChiffre, encaissements, enAttente } = chiffresDesFactures(
    factures, statut => !STATUTS_REMBOURSES.has(String(statut)), montantHT,
  )
  const cartesPropres = new Set(duChiffre)
  // L'acompte payé d'une facture rejoint sa carte : la première facture de ce numéro, comme dans chiffresDesFactures.
  const parNumero = new Map<string, FactureSuivie>()
  for (const facture of duChiffre) if (!parNumero.has(numeroDe(facture))) parNumero.set(numeroDe(facture), facture)
  const ajouter = (sommes: Map<FactureSuivie, number>, facture: FactureSuivie, montant: number) =>
    sommes.set(facture, Math.round(((sommes.get(facture) ?? 0) + montant) * 100) / 100)
  const paye = new Map<FactureSuivie, number>()
  for (const { document, montantHT: encaisse } of encaissements) {
    ajouter(paye, cartesPropres.has(document) ? document : parNumero.get(parentDe(document)) ?? document, encaisse)
  }
  const reste = new Map<FactureSuivie, number>()
  for (const { document, montantHT: du } of enAttente) ajouter(reste, document, du)
  return duChiffre.flatMap((doc): CarteFacture[] => [
    ...(paye.has(doc) ? [{ doc, montant: paye.get(doc) ?? 0, stage: 'paid' as const }] : []),
    ...(reste.has(doc) ? [{ doc, montant: reste.get(doc) ?? 0, stage: 'invoiced' as const }] : []),
  ])
}

/**
 * Cartes du suivi, colonne après colonne dans l'ordre des documents : devis, brouillons de devis, factures.
 *
 * Un numéro ne fait qu'une carte par étape : un devis lu deux fois n'est pas compté deux fois. Défaut connu : des documents
 * sans numéro se confondent, et plusieurs brouillons ne font qu'une carte.
 */
export function cartesDuPipeline(documents: SavedDocument[], isPt: boolean, montantHT: MontantHT = computeDocumentTotalHT): CartePipeline[] {
  const suivis = devisSuivis(documents).filter(d => d.docType === 'devis' || !d.docType)
  // Sans savedAt : brouillon jamais enregistré, ou ligne de la base sans raw_data. Émise, elle reste parmi les devis
  // seulement : sa carte paraîtrait sinon aussi dans « À envoyer ».
  const brouillons = suivis.filter(d => estBrouillon(d) || (!d.savedAt && !estDocumentEmis(d)))
  const carteDe = (doc: SavedDocument, montant: number, stage: EtapePipeline, sansNumero = '—'): CartePipeline => ({
    ref: doc.docNumber || sansNumero,
    client: doc.clientName || doc.client_name || (isPt ? 'Cliente' : 'Client'),
    montant,
    stage,
    service: doc.title || doc.description || doc.lines?.[0]?.description || (isPt ? 'Serviço' : 'Prestation'),
    doc,
  })
  const vues = new Set<string>()
  return [
    ...suivis.filter(d => !estBrouillon(d)).map(d => carteDe(d, montantHT(d), computeStage(d))),
    ...brouillons.map(d => carteDe(d, montantHT(d), 'draft', isPt ? 'Rascunho' : 'Brouillon')),
    ...cartesDesFactures(documents, montantHT).map(({ doc, montant, stage }) => carteDe(doc, montant, stage)),
  ].filter(({ ref, stage }) => {
    const cle = `${ref}-${stage}`
    if (vues.has(cle)) return false
    vues.add(cle)
    return true
  })
}

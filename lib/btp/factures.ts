/**
 * Factures d'une société BTP, telles que les montre leur liste (design final) : type, état, échéance, ce qui reste à
 * recevoir. Logique pure : ni React, ni lecture, ni texte affiché. Les chiffres viennent de lib/btp/painel.ts.
 */

import { buildAcompteLinesParTaux } from '@/lib/acompte-par-taux'
import { cleDate, dateDeCle, dateValide } from '@/lib/agenda/dates'
import { genreFacture, sansAccents, type GenreFacture } from '@/lib/btp/genre-facture'
import { clientDe, jourDe, somme, travauxDe, type FactureOuverte, type FacturePainel } from '@/lib/btp/painel'
import { getDocSeq, getDocSeries } from '@/lib/devis-utils'
import { aNumeroDefinitif, acomptesSurFacture, estAnnule, estDocumentEmis, numeroDe, parentDe, type DocumentLisible } from '@/lib/documents/liste-effective'
import type { PersistedDocument } from '@/lib/documents/liste-factures'
import { acomptesDeLaFacture, datePaiementDe, estPayee, STATUTS_REMBOURSES } from '@/lib/documents/paiement-facture'
import { round2 } from '@/lib/money'
import { computeEcheanceDate, isImmediate, parsePaymentDelayDays } from '@/lib/pdf/payment-due'
import { docRevenueHT } from '@/lib/stats-doc-total'
import type { SavedDocument } from '@/lib/types'

/** Facture enregistrée, avec les champs que lisent les calculs du tableau de bord. */
export type Facture = PersistedDocument & FacturePainel

/** Champs que l'écran lit comme du texte. */
const TEXTES = [
  'docNumber', 'status', 'clientName', 'docTitle', 'docDate', 'savedAt', 'paidAt', 'paymentDelay', 'paymentDue', 'parentInvoiceNumber', 'factureSubType',
  'sourceDevisNumber', 'clientEmail',
] as const

/**
 * Une ligne lisible : les mêmes champs, un nombre écrit en texte, le reste vidé. Rend le document reçu s'il n'y a rien à
 * corriger ; un champ vide (`null`) le reste : un acompte ou un avoir recopie la facture, il partirait changé en base.
 */
function lisible(document: object): Facture {
  const doc = document as Record<string, unknown>
  const corrections: Record<string, unknown> = {}
  for (const champ of TEXTES) {
    const valeur = doc[champ]
    if (valeur !== undefined && valeur !== null && typeof valeur !== 'string') corrections[champ] = typeof valeur === 'number' ? String(valeur) : ''
  }
  // Documents anciens : le type sous son premier nom ; un numéro absent.
  if (doc.docType === undefined && typeof doc.type === 'string') corrections.docType = doc.type
  if (doc.docNumber === undefined || doc.docNumber === null) corrections.docNumber = ''
  return (Object.keys(corrections).length === 0 ? doc : { ...doc, ...corrections }) as unknown as Facture
}

const estUnDocument = (doc: unknown): doc is object => typeof doc === 'object' && doc !== null

/** Documents que l'écran sait lire. Une ligne vide est écartée : elle empêcherait de montrer toutes les autres. */
export const documentsLisibles = (documents: readonly unknown[]): Facture[] => documents.filter(estUnDocument).map(lisible)

/** Change la liste de la page : `maj` reçoit des documents lisibles, ceux qu'elle ne touche pas gardent leurs champs d'origine. */
export function modifierDocuments(documents: readonly SavedDocument[], maj: (lus: Facture[]) => readonly Facture[]): SavedDocument[] {
  const origine = new Map(documents.filter(estUnDocument).map((doc) => [lisible(doc), doc]))
  return maj([...origine.keys()]).map((doc) => origine.get(doc) ?? (doc as unknown as SavedDocument))
}

// ── État ────────────────────────────────────────────────────────────────────

export type EtatFacture = 'brouillon' | 'emise' | 'enRetard' | 'payee' | 'remboursee'

const STATUTS_EN_RETARD: ReadonlySet<string> = new Set(['overdue', 'en_retard'])

/** Brouillon, devis ou facture : jamais émis, ou passé « envoyé » sans avoir reçu de numéro (la liste le supprime encore, elle ne l'annule pas). */
export const estBrouillon = (doc: DocumentLisible): boolean => !estDocumentEmis(doc) || (doc.status === 'envoye' && !aNumeroDefinitif(doc))

/** « payé », « paye » : écrits par d'anciennes versions. */
export const estReglee = (doc: Facture): boolean => estPayee(doc) || sansAccents(doc.status) === 'paye'

/**
 * Échéance imprimée sur le PDF : un jour, ou la date de la facture et son délai (30 jours sans rien d'écrit). Un délai que
 * le PDF recopie tel quel (« à convenir ») n'a pas de date : la deviner mettrait la facture en retard à tort.
 */
export function echeanceImprimee(doc: Facture): Date | null {
  const delai = doc.paymentDelay || doc.paymentDue || '30 jours'
  if (dateValide(delai)) return dateDeCle(delai)
  const jour = jourDe(doc.docDate)
  if (jour === null || (parsePaymentDelayDays(delai) === null && !isImmediate(delai))) return null
  return computeEcheanceDate(dateDeCle(jour), delai)
}

/** Une facture de la liste, avec tout ce que ses lignes, ses filtres et ses indicateurs en disent. */
export interface FactureSuivie {
  doc: Facture
  genre: GenreFacture
  etat: EtatFacture
  client: string
  travaux: string
  /** Reste à recevoir, hors taxes ; 0 pour un brouillon, un avoir ou une facture soldée. */
  reste: number
  echeance: Date | null
  /** Jour du paiement, s'il est connu. */
  payeeLe: Date | null
  /** Jour imprimé sur la facture. Jamais `sentAt` : préparer un e-mail le remplace. */
  emiseLe: Date | null
  /** Acomptes émis de cette facture, et ceux qui sont payés. */
  acomptes: { total: number; payes: number }
  /** Facture sur laquelle cet acompte a été émis, si elle est dans la liste. */
  factureDeLAcompte: string | null
}

/** Vieux documents : « client » y est parfois un objet, que l'écran ne peut pas afficher. */
const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur : '')

const jourOuNul = (valeur: unknown): Date | null => {
  const jour = jourDe(valeur)
  return jour === null ? null : dateDeCle(jour)
}

/**
 * Ce qu'il reste à recevoir de chaque facture. Un acompte émis sur une facture en est une part : il ne dépasse pas le
 * reste de celle-ci, et n'attend plus rien une fois couvert par un avoir.
 */
function restesDe(factures: readonly Facture[], ouvertes: readonly FactureOuverte[]): Map<FacturePainel, number> {
  const restes = new Map<FacturePainel, number>(ouvertes.map(({ facture, reste }) => [facture, reste]))
  const parNumero = new Map(ouvertes.map(({ facture, reste }) => [numeroDe(facture), reste]))
  for (const [numero, acomptes] of acomptesSurFacture(factures)) {
    const resteDeLaFacture = parNumero.get(numero) ?? 0
    for (const acompte of acomptes) {
      if (estBrouillon(acompte) || estReglee(acompte) || estAnnule(acompte)) continue
      restes.set(acompte, Math.max(0, Math.min(resteDeLaFacture, montantNet(acompte, factures))))
    }
  }
  return restes
}

/** Montant hors taxes d'un document, ses avoirs émis déduits. */
function montantNet(doc: Facture, factures: readonly Facture[]): number {
  const numero = numeroDe(doc)
  const avoirs = numero === '' ? [] : factures.filter((d) => genreFacture(d) === 'avoir' && parentDe(d) === numero && !estBrouillon(d) && !estAnnule(d))
  return somme([doc, ...avoirs].map(docRevenueHT))
}

function etatDe(doc: Facture, reste: number, echeance: Date | null, aujourdhui: Date): EtatFacture {
  if (estBrouillon(doc)) return 'brouillon'
  const statut = sansAccents(doc.status)
  if (STATUTS_REMBOURSES.has(statut)) return 'remboursee'
  if (estReglee(doc)) return 'payee'
  const echue = STATUTS_EN_RETARD.has(statut) || (echeance !== null && cleDate(echeance) < cleDate(aujourdhui))
  return reste > 0 && echue ? 'enRetard' : 'emise'
}

/** Rang d'un numéro, année comprise : « FACT-2030-013 » après « FACT-2029-150 » ; fin du numéro s'il n'a pas cette forme. */
function rangDuNumero(doc: DocumentLisible): number {
  const docNumber = numeroDe(doc)
  return getDocSeries({ docNumber }) ? getDocSeq({ docNumber }) : Number.parseInt(docNumber.split(/\D/).pop() || '0', 10)
}

/** Ce que l'ordre d'une liste de devis ou de factures regarde. */
interface LigneDeListe {
  etat: string
  doc: DocumentLisible & { docDate?: string | null }
}

/**
 * Brouillons d'abord, puis du plus récent au plus ancien ; un même jour, le plus grand numéro d'abord.
 * Les numéros d'une série se suivent toujours (demande de Frédéric du 28/12/2026) : un document antidaté est rangé au
 * jour du numéro qui le précède. Avant, un numéro 11 daté du 21/11 passait sous un numéro 4 daté du 25/11.
 */
export function rangerLaListe<L extends LigneDeListe>(lignes: readonly L[]): L[] {
  const rangees = lignes.map((ligne) => ({ ligne, brouillon: ligne.etat === 'brouillon', rang: rangDuNumero(ligne.doc), jour: jourDe(ligne.doc.docDate) ?? '' }))
  const dernierJour = new Map<string, string>()
  for (const rangee of [...rangees].sort((a, b) => a.rang - b.rang)) {
    const serie = rangee.brouillon ? '' : getDocSeries({ docNumber: numeroDe(rangee.ligne.doc) })
    if (!serie) continue
    const precedent = dernierJour.get(serie) ?? ''
    if (precedent > rangee.jour) rangee.jour = precedent
    dernierJour.set(serie, rangee.jour)
  }
  return rangees
    .sort((a, b) => Number(b.brouillon) - Number(a.brouillon) || b.jour.localeCompare(a.jour) || b.rang - a.rang)
    .map(({ ligne }) => ligne)
}

/** Les factures d'une société, dans l'ordre de la liste. `ouvertes` : celles du tableau de bord, calculées sur les mêmes documents. */
export function suivreFactures(factures: readonly Facture[], ouvertes: readonly FactureOuverte[], aujourdhui: Date): FactureSuivie[] {
  const restes = restesDe(factures, ouvertes)
  const numeros = new Set(factures.filter((doc) => genreFacture(doc) !== 'acompte').map(numeroDe).filter((numero) => numero !== ''))
  return rangerLaListe(factures.map((doc): FactureSuivie => {
    const genre = genreFacture(doc)
    const reste = genre === 'avoir' || estBrouillon(doc) ? 0 : restes.get(doc) ?? 0
    const echeance = echeanceImprimee(doc)
    const acomptes = acomptesDeLaFacture(doc, factures)
    return {
      doc, genre, reste, echeance, etat: etatDe(doc, reste, echeance, aujourdhui), client: texte(clientDe(doc)), travaux: travauxDe(doc),
      payeeLe: jourOuNul(datePaiementDe(doc)), emiseLe: jourOuNul(doc.docDate),
      acomptes: { total: acomptes.length, payes: acomptes.filter(estReglee).length },
      factureDeLAcompte: genre === 'acompte' && numeros.has(parentDe(doc)) ? parentDe(doc) : null,
    }
  }))
}

/**
 * Montant en retard, chaque euro une fois. Un acompte est une part de sa facture : en retard tous les deux, elle seule
 * compte ; plusieurs acomptes d'une facture qui ne l'est pas ne doivent pas plus que ce qu'il en reste.
 */
export function montantEnRetard(factures: readonly FactureSuivie[]): number {
  const retards = factures.filter(({ etat }) => etat === 'enRetard')
  const enRetard = new Set(retards.map(({ doc }) => numeroDe(doc)))
  const restes = new Map(factures.map(({ doc, reste }) => [numeroDe(doc), reste]))
  const seules: number[] = []
  const parFacture = new Map<string, number[]>()
  for (const { factureDeLAcompte: parent, reste } of retards) {
    if (parent === null) seules.push(reste)
    else if (!enRetard.has(parent)) parFacture.set(parent, [...(parFacture.get(parent) ?? []), reste])
  }
  return somme([...seules, ...[...parFacture].map(([parent, acomptes]) => Math.min(somme(acomptes), restes.get(parent) ?? 0))])
}

// ── Acompte ─────────────────────────────────────────────────────────────────

export interface RecapitulatifAcompte {
  base: number
  /** Déjà émis sur cette facture, avoirs déduits. */
  dejaEmis: number
  cetAcompte: number
  /** Négatif : les acomptes dépassent la facture. */
  reste: number
}

/** Montants hors taxes d'un acompte à émettre sur une facture. `emis` : les acomptes déjà émis sur elle. */
export function recapitulerAcompte(facture: Facture, emis: readonly Facture[], factures: readonly Facture[], pourcentage: number): RecapitulatifAcompte {
  const base = docRevenueHT(facture)
  const dejaEmis = somme(emis.map((acompte) => montantNet(acompte, factures)))
  // La somme des lignes du document émis : pourcentage à deux décimales, centimes répartis par taux de TVA.
  const cetAcompte = somme(buildAcompteLinesParTaux(facture as unknown as Record<string, unknown>, pourcentage).map(({ totalHT }) => totalHT))
  return { base, dejaEmis, cetAcompte, reste: round2(base - dejaEmis - cetAcompte) }
}

/** Une étape de l'échéancier du devis dont vient la facture. */
export interface EtapeDePaiement {
  ordre: number
  pourcentage: number
  /** Quand elle se paie, comme le devis l'écrit : « 30 % à mi-chantier ». */
  declencheur: string
}

/** Échéancier d'un devis, ou celui que la facture en tient, dans l'ordre. Une étape sans rang prend celui de sa place. */
export function echeancierDe({ acomptes }: { acomptes?: Facture['acomptes'] | null }): EtapeDePaiement[] {
  const etapes = Array.isArray(acomptes) ? acomptes : []
  return etapes.filter((etape) => etape && etape.pourcentage > 0)
    .map(({ ordre, pourcentage, declencheur, label }, i) => {
      const rang = Number(ordre) || i + 1
      return { ordre: rang, pourcentage: Number(pourcentage), declencheur: (texte(declencheur) || texte(label) || `Acompte ${rang}`).trim() }
    })
    .sort((a, b) => a.ordre - b.ordre)
}

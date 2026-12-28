/**
 * Règles des listes de devis (artisan, société BTP ; ancien écran et design final), sorties de DevisSection le 26/12/2026
 * sans changement : filtres, montant affiché, identité, statuts que l'e-mail ne fait pas reculer, messages de refus.
 */
import type { TraducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { computeDocumentTotalHT } from '@/lib/devis-totals'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'

export interface DevisLine {
  totalHT?: number
  [key: string]: any // eslint-disable-line @typescript-eslint/no-explicit-any
}

export interface DevisDocument {
  id: string
  docType?: string
  docNumber?: string
  docTitle?: string
  docDate?: string
  savedAt?: string
  sentAt?: string
  clientName?: string
  clientEmail?: string
  status?: string
  lines?: DevisLine[]
  [key: string]: any // eslint-disable-line @typescript-eslint/no-explicit-any
}

// Total HT d'un devis BTP — délégué à `computeDocumentTotalHT`
// (lib/devis-totals.ts), source unique de vérité. Toute logique de
// sommation et de filtrage des sections masquées est centralisée là.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const computeDevisTotalHT = (doc: DevisDocument): number => computeDocumentTotalHT(doc as any)

// Filtre par statut de la liste V5 des devis (« Tout télécharger » suit le filtre, ex. seulement les acceptés).
export type FiltreStatutDevis = 'tous' | 'horsBrouillons' | 'brouillons' | 'envoyes' | 'acceptes' | 'refuses'
export const FILTRES_STATUT_DEVIS: readonly FiltreStatutDevis[] = ['tous', 'horsBrouillons', 'brouillons', 'envoyes', 'acceptes', 'refuses']

/** Statut d'un devis pour ce filtre, aligné sur son badge (statuts FR du navigateur et EN de la base). */
export function filtreDuDevis(status: string | undefined): Exclude<FiltreStatutDevis, 'tous' | 'horsBrouillons'> {
  if (status === 'accepte' || status === 'accepted' || status === 'signe' || status === 'signed') return 'acceptes'
  if (status === 'refuse' || status === 'rejected') return 'refuses'
  if (status === 'envoye' || status === 'sent') return 'envoyes'
  return 'brouillons'
}

/**
 * Le devis entre-t-il dans le filtre ? « Hors brouillons » = tout devis émis (envoyé, accepté ou refusé) avec un
 * numéro définitif : un brouillon passé « envoyé » depuis la liste, sans numéro, n'en fait pas partie.
 */
export function devisDansFiltre(doc: { status?: string; docNumber?: string }, filtre: FiltreStatutDevis): boolean {
  if (filtre === 'tous') return true
  const statut = filtreDuDevis(doc.status)
  if (filtre === 'horsBrouillons') return statut !== 'brouillons' && aNumeroDefinitif(doc)
  return statut === filtre
}

/**
 * Société BTP : refus d'une action que le serveur rattache au seul numéro du devis (annulation, « Accepté » ou
 * « Refusé ») quand un autre devis de la liste porte ce numéro : c'est l'autre devis qui serait modifié en base
 * (relecture adverse du lot numérotation, 16/11/2026). Dit dans la langue de l'écran (décision n° 5 du 18/12/2026).
 */
export const messageNumeroDevisEnDouble = (numero: string, action: 'annulation' | 'statut', tx: TraducteurDevisBtp): string =>
  action === 'annulation'
    ? tx("Deux devis portent le numéro {numero} : l'annulation est bloquée tant que ce numéro est en double, pour ne pas annuler le mauvais.", { numero })
    : tx('Deux devis portent le numéro {numero} : son statut ne peut pas changer tant que ce numéro est en double, pour ne pas modifier le mauvais.', { numero })

// Identifie un document unique
// 1) id — UUID (stableDocId), ou horodatage Date.now() des documents historiques
// 2) savedAt (ISO timestamp unique par save) — anciens docs sans id
// Pas de fallback par docNumber : plusieurs docs peuvent partager un numéro
// (brouillon + doublons historiques) — utiliser docNumber ferait tout supprimer.
export const isSameDoc = (a: DevisDocument, b: DevisDocument): boolean => {
  if (a.id && b.id) return a.id === b.id
  if (a.savedAt && b.savedAt) return a.savedAt === b.savedAt
  return false
}

/**
 * Statuts qu'aucun bouton de la liste ne doit ramener à « envoyé » (statuts du navigateur et de la base), comme
 * STATUTS_APRES_ENVOI des factures : avant le 19/12/2026, « Email », « 📧 » et « ✅ » le faisaient sur un devis refusé,
 * qui retrouvait « Accepté / Refusé » et « Annuler » jusqu'au rechargement.
 */
export const STATUTS_DEVIS_APRES_ENVOI = new Set(['accepted', 'accepte', 'signed', 'signe', 'rejected', 'refuse', 'expired', 'expire', 'cancelled', 'annule'])

/**
 * Ancienne mise en page : devis parti chez le client (« envoye » du navigateur, « sent » de la base, ou statut après
 * envoi). Avant le 19/12/2026, son badge et ses compteurs ne connaissaient que « envoye » : un devis relu de la base,
 * signé ou refusé y était « Non envoyé », et « ✅ » restait proposé sur un devis « sent ».
 */
export const estDevisEnvoye = (status?: string) => status === 'envoye' || status === 'sent' || STATUTS_DEVIS_APRES_ENVOI.has(status ?? '')

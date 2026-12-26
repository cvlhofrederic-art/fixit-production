import { estDocumentEmis, estDuType, sousTypeDe, type DocumentLisible } from '@/lib/documents/liste-effective'
import type { TonStatut } from './Etiquettes'

/** État d'un devis ou d'une facture dans les deux langues, et sa couleur. */
export interface EtatDocument {
  pt: string
  fr: string
  ton: TonStatut
}

const BROUILLON: EtatDocument = { pt: 'Rascunho', fr: 'Brouillon', ton: 'mute' }
const DEVIS_ENVOYE: EtatDocument = { pt: 'Enviado', fr: 'Envoyé', ton: 'info' }
const DEVIS_ACCEPTE: EtatDocument = { pt: 'Aceite', fr: 'Accepté', ton: 'ok' }
const DEVIS_SIGNE: EtatDocument = { pt: 'Assinado', fr: 'Signé', ton: 'ok' }
const DEVIS_REFUSE: EtatDocument = { pt: 'Recusado', fr: 'Refusé', ton: 'bad' }
const DEVIS_ANNULE: EtatDocument = { pt: 'Anulado', fr: 'Annulé', ton: 'mute' }
const FACTURE_EMISE: EtatDocument = { pt: 'Emitida', fr: 'Émise', ton: 'info' }
const FACTURE_PAYEE: EtatDocument = { pt: 'Paga', fr: 'Payée', ton: 'ok' }
const FACTURE_EN_RETARD: EtatDocument = { pt: 'Em atraso', fr: 'En retard', ton: 'bad' }
const FACTURE_REMBOURSEE: EtatDocument = { pt: 'Reembolsada', fr: 'Remboursée', ton: 'mute' }
const FACTURE_ANNULEE: EtatDocument = { pt: 'Anulada', fr: 'Annulée', ton: 'mute' }

/** Statuts du navigateur et de la base, sans accents : d'anciennes lignes en portent (« accepté »). Un document émis au statut inconnu est seulement parti chez le client. */
const ETATS_DES_DEVIS: Readonly<Record<string, EtatDocument>> = {
  accepte: DEVIS_ACCEPTE, accepted: DEVIS_ACCEPTE, signe: DEVIS_SIGNE, signed: DEVIS_SIGNE,
  refuse: DEVIS_REFUSE, rejected: DEVIS_REFUSE, annule: DEVIS_ANNULE, cancelled: DEVIS_ANNULE,
}
const ETATS_DES_FACTURES: Readonly<Record<string, EtatDocument>> = {
  paye: FACTURE_PAYEE, payee: FACTURE_PAYEE, paid: FACTURE_PAYEE, en_retard: FACTURE_EN_RETARD, overdue: FACTURE_EN_RETARD,
  rembourse: FACTURE_REMBOURSEE, refunded: FACTURE_REMBOURSEE, annule: FACTURE_ANNULEE, cancelled: FACTURE_ANNULEE,
}

/** Statut enregistré, sans ses accents ; vide s'il n'est pas un texte. */
export const statutSansAccents = (statut: unknown): string => (typeof statut === 'string' ? statut.normalize('NFD').replaceAll(/\p{M}/gu, '') : '')

type DocumentARanger = DocumentLisible & { docType?: string | null; type?: string | null }

export function etatDuDocument(doc: DocumentARanger): EtatDocument {
  if (!estDocumentEmis(doc)) return BROUILLON
  const statut = statutSansAccents(doc.status)
  return estDuType(doc, 'devis') ? ETATS_DES_DEVIS[statut] ?? DEVIS_ENVOYE : ETATS_DES_FACTURES[statut] ?? FACTURE_EMISE
}

const DEVIS_ATTRIBUE: EtatDocument = { pt: 'Adjudicado', fr: 'Attribué', ton: 'ok' }
const FACTURE_A_PAYER: EtatDocument = { pt: 'Por pagar', fr: 'À payer', ton: 'warn' }
const FACTURE_ECHUE: EtatDocument = { pt: 'Vencida', fr: 'Échue', ton: 'bad' }

/** Le même état, vu du chantier : un devis accepté lui est attribué, une facture émise reste à payer. Un avoir ne se paie pas. */
export function etatPourLeChantier(doc: DocumentARanger & Parameters<typeof sousTypeDe>[0]): EtatDocument {
  const etat = etatDuDocument(doc)
  if (etat === DEVIS_ACCEPTE || etat === DEVIS_SIGNE) return DEVIS_ATTRIBUE
  if (etat === FACTURE_EN_RETARD) return FACTURE_ECHUE
  return etat === FACTURE_EMISE && sousTypeDe(doc) !== 'avoir' ? FACTURE_A_PAYER : etat
}

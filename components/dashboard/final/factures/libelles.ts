import { estBrouillon, type EtatFacture, type Facture, type FactureSuivie } from '@/lib/btp/factures'
import type { GenreFacture } from '@/lib/btp/genre-facture'
import { isDocDraftStatus } from '@/components/dashboard/useDocumentCancel'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import type { TonStatut } from '../commun/Etiquettes'

type Mots = Readonly<{ fr: string; pt: string }>

export const GENRES: Readonly<Record<GenreFacture, Mots & { teinte: 'blue' | 'violet' | 'teal' | 'pink' }>> = {
  facture: { fr: 'Facture', pt: 'Fatura', teinte: 'blue' },
  solde: { fr: 'Solde', pt: 'Saldo', teinte: 'blue' },
  situation: { fr: 'Situation', pt: 'Situação', teinte: 'teal' },
  acompte: { fr: 'Acompte', pt: 'Adiantamento', teinte: 'violet' },
  avoir: { fr: 'Avoir', pt: 'Nota de crédito', teinte: 'pink' },
}

export const ETATS: Readonly<Record<EtatFacture, Mots & { ton: TonStatut }>> = {
  brouillon: { fr: 'Brouillon', pt: 'Rascunho', ton: 'mute' },
  emise: { fr: 'Émise', pt: 'Emitida', ton: 'info' },
  enRetard: { fr: 'En retard', pt: 'Em atraso', ton: 'bad' },
  payee: { fr: 'Payée', pt: 'Paga', ton: 'ok' },
  remboursee: { fr: 'Remboursée', pt: 'Reembolsada', ton: 'ok' },
}

export const nomDe = (mots: Mots, isPt: boolean): string => (isPt ? mots.pt : mots.fr)

/** Nom d'une facture pour un lecteur d'écran : son numéro ; un brouillon n'en a pas, il se reconnaît à ses travaux ou à son client. */
export const objetDe = ({ doc, travaux, client }: FactureSuivie): string => (aNumeroDefinitif(doc) ? doc.docNumber : travaux || client)

/**
 * La corbeille pour un brouillon, l'annulation avec son motif pour le reste. Une facture que la base garde émise sous un
 * numéro provisoire (« BR-… ») se lit comme un brouillon, mais la base refuserait de la supprimer.
 */
export const seSupprime = (doc: Facture): boolean => estBrouillon(doc) && isDocDraftStatus(doc.status, 'facture')

/** « 1 234 € TTC », « 1 234 € c/ IVA ». */
export const taxesComprises = (montant: string, isPt: boolean): string => `${montant} ${isPt ? 'c/ IVA' : 'TTC'}`

/** « n° 3 », « n.º 3 ». */
export const numeroDOrdre = (rang: unknown, isPt: boolean): string => `${isPt ? 'n.º' : 'n°'} ${String(rang)}`

/** Rang d'un acompte dans sa série : « n° 1 sur 2 » ; vide s'il n'est pas enregistré. */
export function rangDeLAcompte({ acompteOrdre, acompteTotal }: { acompteOrdre?: unknown; acompteTotal?: unknown }, isPt: boolean): string {
  if (!acompteOrdre) return ''
  const rang = numeroDOrdre(acompteOrdre, isPt)
  const sur = isPt ? 'de' : 'sur'
  return acompteTotal ? `${rang} ${sur} ${String(acompteTotal)}` : rang
}

/** Pourquoi une facture ne peut plus recevoir d'avoir ; numéro vide pour un avoir encore en brouillon. */
export function dejaUnAvoir(numero: string, isPt: boolean): string {
  if (numero === '') return isPt ? 'Já existe uma nota de crédito em rascunho' : 'Un avoir existe déjà en brouillon'
  return isPt ? `Já existe a nota ${numero}` : `L'avoir ${numero} existe déjà`
}

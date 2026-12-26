// Date d'une facture d'une société BTP : celle de son émission. Une facture à émettre n'est jamais antidatée (art. 1737-II
// CGI) : elle prend la date du jour. Une facture émise garde la sienne (arrêté du 22 mars 2017).
import { estDocumentEmis } from '@/lib/documents/liste-effective'

interface DocumentDate {
  docType?: string
  docNumber?: string
  docDate?: string
  status?: string
  sentAt?: string
}

/** Numéro d'un devis (DEV, ORC au Portugal) : gardé par un devis émis basculé en facture dans le formulaire. */
const numeroDeDevis = (numero: string) => /^(DEV|ORC)-/i.test(numero)

/**
 * Facture émise : elle porte le moment de son envoi ou, à défaut, un statut d'après brouillon et un numéro de facture.
 * Jusqu'au 26/12/2026, réenregistrer une facture émise effaçait ce moment : elle passait pour une facture à émettre, et
 * son PDF prenait la date du jour.
 */
export function factureEmise(doc: DocumentDate): boolean {
  const numero = doc.docNumber?.trim() ?? ''
  return Boolean(doc.sentAt) || (numero !== '' && !numeroDeDevis(numero) && estDocumentEmis(doc))
}

export function dateDuDocument(doc: DocumentDate, aujourdhui: string): string {
  if (doc.docType === 'facture' && !factureEmise(doc)) return aujourdhui
  return doc.docDate || aujourdhui
}

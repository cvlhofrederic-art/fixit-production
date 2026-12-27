// Copie des devis et factures que garde le navigateur, pour les essais de l'éditeur. Données fictives.
import { SOCIETE, type Doc } from './factures-envois'

const cle = (nom: string) => `fixit_${nom}_${SOCIETE.id}`
export const lire = (nom: 'documents' | 'drafts') => JSON.parse(localStorage.getItem(cle(nom)) ?? '[]') as Doc[]

/** Range les documents comme le navigateur : les brouillons d'un côté, les documents émis de l'autre. */
export function stockageDe(documents: Doc[]): void {
  const brouillon = ({ status }: Doc) => status === 'brouillon'
  localStorage.setItem(cle('documents'), JSON.stringify(documents.filter((doc) => !brouillon(doc))))
  localStorage.setItem(cle('drafts'), JSON.stringify(documents.filter(brouillon)))
}

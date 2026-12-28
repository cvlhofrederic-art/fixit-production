import { cleDocumentBtp } from '@/components/dashboard/documents/OutilsListeDocuments'

/**
 * Ce qui distingue un document des autres dans sa liste. Deux documents enregistrés par un ancien navigateur, sans
 * identifiant de base, peuvent porter le même numéro : la clé des listes les confondrait, et « Facturer » ou « Acompte »
 * partirait sur le premier.
 */
export function cleDuDocument(doc: object): string {
  const cle = cleDocumentBtp(doc)
  if (cle.startsWith('id:')) return cle
  const { id, savedAt } = doc as { id?: string; savedAt?: string }
  return [cle, id || savedAt].filter(Boolean).join(' ')
}

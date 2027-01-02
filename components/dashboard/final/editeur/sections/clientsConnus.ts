// Clients que la société connaît déjà : sa base, et ceux de ses devis et factures. Fonctions pures, sans affichage.
import type { FicheClient } from '@/lib/base-clients'
import { caParClient } from '@/lib/btp/clients'
import { documentsLisibles } from '@/lib/btp/factures'
import { clientDe } from '@/lib/btp/painel'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import type { SavedDocument } from '@/lib/types'
import { estActif } from '../../clients/lignes'
import type { Obra } from '../../commun/useObras'

/** Raccourcis sous « Clients récents ». */
export const CLIENTS_RECENTS = 4

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur : '')

/** Le client d'un document, comme une fiche de la base : ses coordonnées ce jour-là, sans lieu enregistré. */
function ficheDuDocument(doc: Record<string, unknown>, nom: string): FicheClient {
  return {
    id: `document-${texte(doc.id)}`, name: nom, email: texte(doc.clientEmail), phone: texte(doc.clientPhone), siret: texte(doc.clientSiret),
    type: doc.clientType === 'professionnel' ? 'professionnel' : 'particulier', address: texte(doc.clientAddress),
    firstName: texte(doc.clientFirstName), lastName: texte(doc.clientLastName), street: texte(doc.clientStreet), floor: texte(doc.clientFloor),
    apartmentNumber: texte(doc.clientApartmentNumber), postalCode: texte(doc.clientPostalCode), city: texte(doc.clientCity), country: texte(doc.clientCountry),
  }
}

/** Clients des documents, du plus récent au plus ancien, une fois chacun ; celui de la base passe devant, avec ses lieux. */
export function clientsDesDocuments(documents: readonly SavedDocument[], base: readonly FicheClient[], docId: string): FicheClient[] {
  const parNom = new Map(base.map((fiche) => [nomNormalise(fiche.name), fiche]))
  const vus = new Map<string, FicheClient>()
  const recents = documentsLisibles(documents)
    .filter(({ id }) => id !== docId)
    .sort((a, b) => (b.savedAt || b.docDate || '').localeCompare(a.savedAt || a.docDate || ''))
  for (const doc of recents) {
    const nom = clientDe(doc).trim()
    const cle = nomNormalise(nom)
    if (cle === '' || vus.has(cle)) continue
    vus.set(cle, parNom.get(cle) ?? ficheDuDocument(doc as unknown as Record<string, unknown>, nom))
  }
  return [...vus.values()]
}

/** La fiche qui porte ce nom, dans la base puis dans les documents. */
export function ficheNommee(nom: string, ...listes: ReadonlyArray<readonly FicheClient[]>): FicheClient | undefined {
  const cle = nomNormalise(nom)
  if (cle === '') return undefined
  return listes.flat().find((fiche) => nomNormalise(fiche.name) === cle)
}

/** Chantiers du client, ceux annulés mis à part. */
export const chantiersDuClient = (obras: readonly Obra[], nom: string): number =>
  obras.filter((obra) => estActif(obra) && nomNormalise(obra.client) === nomNormalise(nom)).length

/** Facturé au client, hors taxe : la règle de l'écran Clients. */
export const factureAuClient = (documents: readonly SavedDocument[], nom: string): number =>
  caParClient(documentsLisibles(documents)).get(nomNormalise(nom)) ?? 0

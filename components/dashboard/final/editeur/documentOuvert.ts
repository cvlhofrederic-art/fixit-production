import { useMemo } from 'react'
import type { DocumentInitial } from '@/hooks/dashboard/devis-btp/types'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { suivreDevis, type DevisSuivi } from '@/lib/btp/devis'
import { documentsLisibles, estBrouillon, suivreFactures, type Facture, type FactureSuivie } from '@/lib/btp/factures'
import { facturationDuPainel } from '@/lib/btp/painel'
import { estAnnule } from '@/lib/documents/liste-effective'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import type { SavedDocument } from '@/lib/types'
import { cleDuDocument } from '../commun/cleDuDocument'
import { etatDuDocument, type EtatDocument } from '../commun/etatsDesDocuments'
import { ETATS as ETATS_DES_DEVIS } from '../devis/libelles'
import { ETATS as ETATS_DES_FACTURES } from '../factures/libelles'

/** Le document que montre l'éditeur, tel que sa liste le connaît. */
export interface DocumentOuvert {
  /** Devis et factures lisibles de la société. */
  documents: Facture[]
  /** Dernière version connue ; nul pour un document neuf. */
  doc: Facture | null
  /** Parti chez le client avec son numéro. */
  emis: boolean
  annule: boolean
  etat: EtatDocument
  /** Devis émis, avec son état ; nul autrement. */
  devis: DevisSuivi | null
  /** Facture émise, avec son état ; nul autrement. */
  facture: FactureSuivie | null
  aujourdhui: Date
}

/** Le même document : par son identifiant, sinon par ce qui le distingue dans sa liste. */
export const memeDocument = (ouvert: Facture) => (doc: Facture): boolean => (ouvert.id ? doc.id === ouvert.id : cleDuDocument(doc) === cleDuDocument(ouvert))

/** L'état du document, comme le montre sa liste ; un document annulé n'y est plus. */
function etatDe(doc: Facture | null, devis: DevisSuivi | null, facture: FactureSuivie | null): EtatDocument {
  if (!doc || estBrouillon(doc)) return ETATS_DES_DEVIS.brouillon
  if (estAnnule(doc)) return etatDuDocument(doc)
  if (devis) return ETATS_DES_DEVIS[devis.etat]
  return facture ? ETATS_DES_FACTURES[facture.etat] : etatDuDocument(doc)
}

/** Payée ou annulée depuis l'éditeur, une facture change dans la liste, pas dans le document ouvert : c'est la liste qui compte. */
export function useDocumentOuvert(genre: 'devis' | 'facture', ouvert: DocumentInitial | null, enregistres: SavedDocument[]): DocumentOuvert {
  const jour = jourLocal(new Date())
  return useMemo(() => {
    const aujourdhui = dateDeCle(jour)
    const documents = documentsLisibles(enregistres)
    const initial = ouvert as unknown as Facture | null
    const enregistre = initial && documents.find(memeDocument(initial))
    const doc = enregistre || initial
    const emis = doc !== null && !estBrouillon(doc)
    const [devis = null] = emis && genre === 'devis' ? suivreDevis([doc as unknown as DevisDocument], aujourdhui) : []
    const factures = enregistre || !doc ? documents : [...documents, doc]
    const facture = emis && genre === 'facture'
      ? suivreFactures(factures.filter(({ docType }) => docType !== 'devis'), facturationDuPainel(factures).ouvertes, aujourdhui).find((suivie) => suivie.doc === doc) ?? null
      : null
    return { documents, doc, emis, annule: emis && estAnnule(doc), etat: etatDe(doc, devis, facture), devis, facture, aujourdhui }
  }, [genre, ouvert, enregistres, jour])
}

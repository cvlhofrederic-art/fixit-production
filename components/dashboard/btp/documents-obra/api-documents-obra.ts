'use client'

// Appels du navigateur aux routes des documents d'obra pour l'équipe (app/api/btp/documents-obra, 18/12/2026), depuis
// l'écran Obras du site. Même forme que les documents des salariés, dont l'ouverture et le téléchargement sont repris
// tels quels (espace-salarie/api-documents.ts) : chaque fonction rend { ok: true, … } ou { ok: false, code }, le code se
// traduit par messageDocumentsObra.

import { appeler, ouvrirDocument, telechargerDocument, type Resultat } from '../espace-salarie/api-documents'
import type { CategorieDocumentObra, DocumentObraEcran } from '@/lib/btp/documents-obra'

const URL_DOCUMENTS_OBRA = '/api/btp/documents-obra'

export async function listerDocumentsObra(chantierId: string): Promise<Resultat<{ documents: DocumentObraEcran[]; disponible: boolean }>> {
  return appeler(`${URL_DOCUMENTS_OBRA}?obra=${encodeURIComponent(chantierId)}`)
}

export interface DepotObra {
  chantierId: string
  categorie: CategorieDocumentObra
  fichier: File
  titre?: string
  isPt: boolean
}

export async function deposerDocumentObra(depot: DepotObra): Promise<Resultat<{ document: DocumentObraEcran }>> {
  const formulaire = new FormData()
  formulaire.set('fichier', depot.fichier)
  formulaire.set('obra', depot.chantierId)
  formulaire.set('categorie', depot.categorie)
  if (depot.titre?.trim()) formulaire.set('titre', depot.titre.trim())
  formulaire.set('langue', depot.isPt ? 'pt' : 'fr')
  return appeler(URL_DOCUMENTS_OBRA, { method: 'POST', body: formulaire })
}

export async function retirerDocumentObra(id: string): Promise<Resultat<object>> {
  return appeler(`${URL_DOCUMENTS_OBRA}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** Télécharge un document en un clic (adresse signée de /api/btp/documents-obra/[id]). */
export const telechargerDocumentObra = (id: string): Promise<Resultat<object>> => telechargerDocument(id, URL_DOCUMENTS_OBRA)

/** Ouvre un document dans un nouvel onglet (téléchargé si l'onglet est refusé). */
export const ouvrirDocumentObra = (id: string): Promise<Resultat<object>> => ouvrirDocument(id, URL_DOCUMENTS_OBRA)

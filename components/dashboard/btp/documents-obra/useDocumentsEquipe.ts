'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CATEGORIES_DOCUMENT_OBRA, TAILLE_MAX_DOCUMENT_OBRA, type CategorieDocumentObra, type DocumentObraEcran } from '@/lib/btp/documents-obra'
import { deposerDocumentObra, listerDocumentsObra, ouvrirDocumentObra, retirerDocumentObra, telechargerDocumentObra } from './api-documents-obra'
import { messageDocumentsObra } from './messages'

export interface EntreeDocumentsEquipe { chantierId: string; isPt: boolean }

export interface DocumentsEquipe {
  /** Documents de l'obra ; null tant qu'ils n'ont pas été lus. */
  documents: DocumentObraEcran[] | null
  /** Code du refus de la dernière lecture (messageDocumentsObra le dit) ; « migration_requise » : inutile de réessayer. */
  erreur: string | null
  recharger: () => Promise<void>
  /** Document en cours d'ouverture ou de téléchargement. */
  enCours: string | null
  /** Ouvre ou télécharge ; un refus se dit dans un message. */
  ouvrir: (document: DocumentObraEcran, telecharger: boolean) => Promise<void>
  /** Retire, sans demander confirmation. Rend vrai une fois retiré ; un refus se dit et la liste reste. */
  retirer: (document: DocumentObraEcran) => Promise<boolean>
  categorie: CategorieDocumentObra
  setCategorie: (categorie: CategorieDocumentObra) => void
  titre: string
  setTitre: (titre: string) => void
  fichier: File | null
  setFichier: (fichier: File | null) => void
  /** Envoi en cours. */
  envoi: boolean
  /** Envoie le fichier choisi. Rend vrai une fois envoyé (titre et fichier vidés) ; un refus se dit et la saisie reste. */
  envoyer: () => Promise<boolean>
}

/** Documents d'une obra pour son équipe : lecture, ouverture, envoi, retrait. À monter à l'ouverture de la fenêtre. */
export function useDocumentsEquipe({ chantierId, isPt }: EntreeDocumentsEquipe): DocumentsEquipe {
  const [documents, setDocuments] = useState<DocumentObraEcran[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState<string | null>(null)
  const [categorie, setCategorie] = useState<CategorieDocumentObra>(CATEGORIES_DOCUMENT_OBRA[0])
  const [titre, setTitre] = useState('')
  const [fichier, setFichier] = useState<File | null>(null)
  const [envoi, setEnvoi] = useState(false)

  /** Dit le refus ; rend vrai si l'appel a réussi. */
  const annoncer = (resultat: { ok: true } | { ok: false; code: string }, succes?: string): boolean => {
    if (!resultat.ok) toast.error(messageDocumentsObra(resultat.code, isPt))
    else if (succes) toast.success(succes)
    return resultat.ok
  }

  const appliquer = useCallback((resultat: Awaited<ReturnType<typeof listerDocumentsObra>>) => {
    if (!resultat.ok) { setErreur(resultat.code); return }
    if (!resultat.disponible) { setErreur('migration_requise'); return }
    setErreur(null)
    setDocuments(resultat.documents)
  }, [])

  // Chargement à l'ouverture ; une réponse arrivée après la fermeture de la fenêtre est ignorée.
  useEffect(() => {
    let actif = true
    void listerDocumentsObra(chantierId).then(resultat => { if (actif) appliquer(resultat) })
    return () => { actif = false }
  }, [chantierId, appliquer])

  return {
    documents, erreur, enCours, categorie, setCategorie, titre, setTitre, fichier, setFichier, envoi,
    recharger: () => listerDocumentsObra(chantierId).then(appliquer),
    ouvrir: async (document, telecharger) => {
      setEnCours(document.id)
      const resultat = await (telecharger ? telechargerDocumentObra(document.id) : ouvrirDocumentObra(document.id))
      setEnCours(null)
      annoncer(resultat)
    },
    retirer: async document => {
      const retire = annoncer(await retirerDocumentObra(document.id), isPt ? 'Documento removido.' : 'Document retiré.')
      if (retire) setDocuments(liste => (liste ?? []).filter(d => d.id !== document.id))
      return retire
    },
    envoyer: async () => {
      if (!fichier) return annoncer({ ok: false, code: 'fichier_manquant' })
      if (fichier.size > TAILLE_MAX_DOCUMENT_OBRA) return annoncer({ ok: false, code: 'fichier_trop_lourd' })
      setEnvoi(true)
      const resultat = await deposerDocumentObra({ chantierId, categorie, fichier, titre, isPt })
      setEnvoi(false)
      if (!annoncer(resultat, isPt ? 'Documento enviado.' : 'Document envoyé.') || !resultat.ok) return false
      setTitre('')
      setFichier(null)
      setDocuments(liste => [resultat.document, ...(liste ?? [])])
      return true
    },
  }
}

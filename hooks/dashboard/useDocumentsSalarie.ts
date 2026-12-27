'use client'

/**
 * Documents d'un salarié ou de l'entreprise : liste, retrait, dépôt, ouverture, téléchargement groupé. Partagé par les
 * fenêtres de l'écran Équipes (actuel et design final) et par « Mon espace salarié ». Les échecs et les réussites sont
 * dits ici, dans la langue de l'écran ; rien de personnel n'entre dans la console.
 */

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  deposerDocument, listerDocuments, ouvrirDocument, retirerDocument, telechargerDocument, telechargerDocuments, telechargerTout, toutTelechargerDisponible,
} from '@/components/dashboard/btp/espace-salarie/api-documents'
import { cleDate } from '@/lib/agenda/dates'
import {
  TAILLE_MAX_DOCUMENT, comparerDocuments, moisPrecedent, morceauDeNom, type CategorieDocument, type DocumentSalarieEcran,
} from '@/lib/btp/documents-salaries'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'

export interface DocumentsDeLaCible {
  /** null tant que rien n'est lu. */
  documents: DocumentSalarieEcran[] | null
  /** Code de la lecture en échec (messageDocumentsSalaries) ; « migration_requise » : inutile de réessayer. */
  erreur: string | null
  relire: () => Promise<void>
  /** Rend vrai une fois le document retiré. Sans confirmation : à l'écran de la demander. */
  retirer: (document: DocumentSalarieEcran) => Promise<boolean>
  /** Range un document qui vient d'être déposé. */
  ajouter: (document: DocumentSalarieEcran) => void
}

/** `cible` : identifiant de la fiche, ou DOSSIER_ENTREPRISE. */
export function useDocumentsDeLaCible(cible: string, isPt: boolean): DocumentsDeLaCible {
  const [documents, setDocuments] = useState<DocumentSalarieEcran[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const appliquer = useCallback((resultat: Awaited<ReturnType<typeof listerDocuments>>) => {
    if (!resultat.ok) { setErreur(resultat.code); return }
    if (!resultat.disponible) { setErreur('migration_requise'); return }
    setErreur(null)
    setDocuments(resultat.documents)
  }, [])
  const relire = useCallback(() => listerDocuments(cible).then(appliquer), [cible, appliquer])

  // Lecture à l'ouverture ; une réponse arrivée après la fermeture de la fenêtre est ignorée.
  useEffect(() => {
    let actif = true
    void listerDocuments(cible).then(resultat => { if (actif) appliquer(resultat) })
    return () => { actif = false }
  }, [cible, appliquer])

  const retirer = async (document: DocumentSalarieEcran) => {
    const resultat = await retirerDocument(document.id)
    if (!resultat.ok) {
      toast.error(messageDocumentsSalaries(resultat.code, isPt))
      return false
    }
    toast.success(isPt ? 'Documento removido.' : 'Document retiré.')
    setDocuments(liste => (liste ?? []).filter(d => d.id !== document.id))
    return true
  }

  return {
    documents, erreur, relire, retirer,
    ajouter: document => setDocuments(liste => [document, ...(liste ?? [])].sort(comparerDocuments)),
  }
}

export interface EntreeDepot {
  /** Identifiant de la fiche, ou DOSSIER_ENTREPRISE. */
  membreId: string
  /** Catégories permises ; la première est proposée. */
  categories: readonly CategorieDocument[]
  isPt: boolean
  onDepose: (document: DocumentSalarieEcran) => void
  /** Saisie à reprendre, quand la fenêtre a été fermée avant l'envoi. */
  reprise?: SaisieDepot
}

export interface SaisieDepot {
  categorie: CategorieDocument
  mois: string
  titre: string
  fichier: File | null
}

/** Envoi refusé avant de partir (champ à corriger), ou par le serveur. Le message est déjà affiché, la saisie est gardée. */
export type ResultatDepot = { ok: true } | { ok: false; raison: 'fichier' | 'mois' | 'refus' }

/** Dépôt d'un document : catégorie, mois d'une fiche de paie (le mois écoulé est proposé), titre facultatif, fichier. */
export function useDepotDocument({ membreId, categories, isPt, onDepose, reprise }: EntreeDepot) {
  const [categorie, setCategorie] = useState<CategorieDocument>(reprise?.categorie ?? categories[0])
  const [mois, setMois] = useState(() => reprise?.mois ?? moisPrecedent())
  const [titre, setTitre] = useState(reprise?.titre ?? '')
  const [fichier, setFichier] = useState<File | null>(reprise?.fichier ?? null)
  const [enEnvoi, setEnEnvoi] = useState(false)

  const refuser = (code: string, raison: 'fichier' | 'mois' | 'refus'): ResultatDepot => {
    toast.error(messageDocumentsSalaries(code, isPt))
    return { ok: false, raison }
  }

  const envoyer = async (): Promise<ResultatDepot> => {
    if (!fichier) return refuser('fichier_manquant', 'fichier')
    if (fichier.size > TAILLE_MAX_DOCUMENT) return refuser('fichier_trop_lourd', 'fichier')
    const duMois = categorie === 'fiche_paie'
    if (duMois && !mois) return refuser('mois_requis', 'mois')
    setEnEnvoi(true)
    const resultat = await deposerDocument({ membreId, categorie, fichier, titre, mois: duMois ? mois : undefined, isPt })
    setEnEnvoi(false)
    if (!resultat.ok) return refuser(resultat.code, 'refus')
    toast.success(isPt ? 'Documento enviado.' : 'Document envoyé.')
    setTitre('')
    setFichier(null)
    onDepose(resultat.document)
    return { ok: true }
  }

  return { categorie, setCategorie, mois, setMois, titre, setTitre, fichier, setFichier, enEnvoi, envoyer }
}

/** Ouvrir ou télécharger un document ; `enCours` : identifiant de celui qui se prépare. */
export function useOuvertureDocument(isPt: boolean, onOuvert?: (document: DocumentSalarieEcran) => void) {
  const [enCours, setEnCours] = useState<string | null>(null)

  /** Rend vrai une fois le document remis au navigateur. L'appeler dès le clic : l'onglet est réservé avant toute attente. */
  const ouvrir = async (document: DocumentSalarieEcran, telecharger: boolean) => {
    setEnCours(document.id)
    const resultat = await (telecharger ? telechargerDocument(document.id) : ouvrirDocument(document.id))
    setEnCours(null)
    if (!resultat.ok) {
      toast.error(messageDocumentsSalaries(resultat.code, isPt))
      return false
    }
    onOuvert?.(document)
    return true
  }

  return { enCours, ouvrir }
}

export type EntreeToutTelecharger = {
  /** Nom de l'archive, sans extension ni date (la date du jour est ajoutée). */
  nomArchive: string
  isPt: boolean
  /** Après un téléchargement réussi (les documents de la fiche du salarié sont alors notés comme reçus). */
  onTelecharge?: () => void
} & (
  /** Fiches (identifiants) et/ou DOSSIER_ENTREPRISE, en entier. */
  | { cibles: readonly string[] }
  /** Ces documents seulement ; `onDemande` : le serveur vient de noter celui-ci comme ouvert par le salarié. */
  | { documents: readonly DocumentSalarieEcran[]; onDemande?: (document: DocumentSalarieEcran) => void }
)

/** « 2 documento(s) descarregado(s). », et ce qui n'a pas pu être lu. */
function annoncerArchive(telecharges: number, echecs: readonly string[], isPt: boolean): void {
  const fait = isPt ? `${telecharges} documento(s) descarregado(s).` : `${telecharges} document(s) téléchargé(s).`
  if (echecs.length === 0) toast.success(fait)
  else toast.warning(`${fait} ${isPt ? 'Não foi possível ler:' : 'Illisible(s) :'} ${echecs.join(', ')}.`)
}

/** Tous les documents en une archive ; `disponible` est faux dans l'appli Vitfix Pro (voir api-documents.ts). */
export function useToutTelecharger(entree: EntreeToutTelecharger) {
  const { nomArchive, isPt, onTelecharge } = entree
  const [progression, setProgression] = useState<{ faits: number; total: number } | null>(null)

  const lancer = async () => {
    setProgression({ faits: 0, total: 0 })
    const options = {
      nomArchive: `${morceauDeNom(nomArchive) || 'documents'}_${cleDate(new Date())}`,
      isPt,
      onProgression: (faits: number, total: number) => setProgression({ faits, total }),
    }
    const resultat = await ('cibles' in entree
      ? telechargerTout(entree.cibles, options)
      : telechargerDocuments(entree.documents, { ...options, onDemande: entree.onDemande }))
    setProgression(null)
    if (!resultat.ok) { toast.error(messageDocumentsSalaries(resultat.code, isPt)); return }
    if (resultat.telecharges === 0) { toast.info(isPt ? 'Ainda não há documentos para descarregar.' : 'Aucun document à télécharger pour l’instant.'); return }
    annoncerArchive(resultat.telecharges, resultat.echecs, isPt)
    onTelecharge?.()
  }

  return { disponible: toutTelechargerDisponible(), progression, lancer }
}

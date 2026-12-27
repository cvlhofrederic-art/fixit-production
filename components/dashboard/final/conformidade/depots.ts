import { useCallback, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { changerLesDocuments, jetonDeSession, prevenirLeSyndic } from '@/hooks/dashboard/useConformite'
import { cleDesDocuments, envoyerFichier, estPdf, lireDocumentsDeposes, lirePdf, type LectureDocument } from '@/lib/conformite'
import { ecrireOuRien, NON_ENREGISTRE } from '../commun/stockage'

/** Où en est le dernier fichier envoyé pour un document, et ce qu'on y a lu. */
export interface Suivi {
  etape?: 'envoi' | 'lecture'
  /** Adresse du fichier concerné : après un retrait ou un remplacement, ce suivi ne vaut plus. */
  url?: string
  /** Vrai : c'était un PDF, donc le serveur a essayé de le lire. `lecture` reste vide s'il n'a rien rendu. */
  pdf?: boolean
  lecture?: LectureDocument
  /** Date de validité du fichier remplacé. */
  ancienneDate?: string
}

// Hors de l'écran : le quitter pendant un envoi n'interrompt rien, et y revenir le montre toujours en cours.
let suivis: Readonly<Record<string, Suivi>> = {}
const abonnes = new Set<() => void>()
const abonner = (abonne: () => void) => {
  abonnes.add(abonne)
  return () => { abonnes.delete(abonne) }
}
const lireSuivis = () => suivis
const noter = (cle: string, suivi: Suivi) => {
  suivis = { ...suivis, [cle]: suivi }
  abonnes.forEach((prevenir) => prevenir())
}

const cleDuSuivi = (ficheId: string, id: string) => `${ficheId}/${id}`

/** Rend le suivi d'un document de cette société. */
export function useSuivis(ficheId: string): (id: string) => Suivi | undefined {
  const tous = useSyncExternalStore(abonner, lireSuivis, lireSuivis)
  return useCallback((id) => tous[cleDuSuivi(ficheId, id)], [tous, ficheId])
}

interface Depot { ficheId: string; id: string; fichier: File; isPt: boolean }

/** Écrit le document déposé dans le navigateur ; undefined s'il refuse. */
function enregistrer({ ficheId, id, fichier }: Depot, url: string): { ancienneDate?: string } | undefined {
  const cle = cleDesDocuments({ id: ficheId })
  let ancienneDate: string | undefined
  let gardee: string | undefined
  const ecrit = ecrireOuRien([cle], () => {
    changerLesDocuments(cle, (documents) => {
      const { expiryDate, ...autres } = documents[id] ?? {}
      // La date d'un fichier remplacé ne vaut pas pour le nouveau. Saisie avant tout dépôt, elle l'attendait.
      if (autres.url) ancienneDate = expiryDate
      else gardee = expiryDate
      return { ...documents, [id]: { ...autres, ...(gardee && { expiryDate: gardee }), url, uploadedAt: new Date().toISOString(), name: fichier.name } }
    })
  })
  if (!ecrit) return undefined
  void prevenirLeSyndic(id, true, gardee)
  return { ancienneDate }
}

/** Au-delà, le document est dit « non lu » : son bouton de dépôt ne reste pas bloqué. Le serveur s'arrête à 30 s. */
const ATTENTE_DE_LECTURE_MS = 45_000

/** Lecture d'un PDF ; undefined s'il n'est pas lu. Le document, lui, reste déposé. */
async function lireSansEchouer({ ficheId, id, fichier }: Depot, jeton?: string): Promise<LectureDocument | undefined> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  const tropLong = new Promise<undefined>((rendre) => { minuteur = setTimeout(() => rendre(undefined), ATTENTE_DE_LECTURE_MS) })
  try {
    return await Promise.race([lirePdf(ficheId, id, fichier, jeton), tropLong])
  } catch (erreur) {
    console.warn('[conformité] PDF non lu :', erreur)
    return undefined
  } finally {
    clearTimeout(minuteur)
  }
}

/**
 * Dépose un fichier, puis le fait lire si c'est un PDF. Rend ce qu'on en sait, ou undefined s'il n'est pas déposé ou s'il
 * a été retiré pendant la lecture ; un échec est dit ici, même si l'écran est quitté entre-temps. Un seul dépôt à la fois
 * par document.
 */
export async function deposer(depot: Depot): Promise<Suivi | undefined> {
  const { ficheId, id, fichier, isPt } = depot
  const cle = cleDuSuivi(ficheId, id)
  const avant = suivis[cle]
  if (avant?.etape) return undefined
  noter(cle, { ...avant, etape: 'envoi' })
  try {
    const jeton = await jetonDeSession()
    const url = await envoyerFichier(ficheId, id, fichier, jeton)
    if (!url) throw new Error('refusé par le serveur')
    const depose = enregistrer(depot, url)
    if (!depose) {
      noter(cle, { ...avant })
      toast.error(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
      return undefined
    }
    const suivi: Suivi = { url, pdf: estPdf(fichier), ...depose }
    if (suivi.pdf) {
      noter(cle, { ...suivi, etape: 'lecture' })
      suivi.lecture = await lireSansEchouer(depot, jeton)
    }
    noter(cle, suivi)
    return lireDocumentsDeposes(cleDesDocuments({ id: ficheId }))[id]?.url === url ? suivi : undefined
  } catch (erreur) {
    console.error('[conformité] dépôt en échec :', erreur)
    noter(cle, { ...avant })
    toast.error(isPt ? 'Não foi possível enviar o documento' : "Le document n'a pas pu être envoyé")
    return undefined
  }
}

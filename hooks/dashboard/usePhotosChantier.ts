'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { issueDeLaReponse, TAILLE_MAXIMALE, type IssueEnvoi, type PhotoChantier } from '@/lib/photos-chantier'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

const ROUTE = '/api/artisan-photos'

/** « refusée » : ce compte n'y a pas droit ; un nouvel essai n'y changera rien. */
export type LecturePhotos = EtatLecture | 'refusée'
/**
 * Issue d'un geste : fait, session expirée, interdit à ce compte, photo déjà supprimée ailleurs, refusé par le serveur pour
 * une autre raison, ou resté sans réponse.
 */
export type IssueGeste = 'fait' | 'session' | 'interdit' | 'introuvable' | 'refusé' | 'sans réponse'

const REFUS: Readonly<Record<number, IssueGeste>> = { 401: 'session', 403: 'interdit', 404: 'introuvable' }

export interface EnvoiEnCours {
  faits: number
  total: number
}

export interface ResultatEnvoi {
  /** Fichiers traités, dans l'ordre où ils ont été choisis. */
  issues: Array<{ fichier: File; issue: IssueEnvoi }>
  /** L'envoi s'est arrêté avant la fin. */
  arret?: 'session' | 'réseau'
}

interface EntreePhotos {
  artisan: Artisan
  /** Société BTP : une lecture refusée est un échec, et non une liste vide. */
  societe: boolean
  /** « all », « unassigned », ou l'identifiant d'un rendez-vous : la route ne rend que ces photos. */
  filtre?: string
  /** `dejaLues` : des photos sont déjà affichées, et le restent. */
  surEchecDeLecture: (dejaLues: boolean) => void
  /**
   * La liste relue après un geste est toujours la dernière : ni la copie gardée par le navigateur, ni une réponse arrivée
   * en retard ne la remplace. L'écran actuel ne le demande pas.
   */
  toujoursAJour?: boolean
  /**
   * Un fichier en échec n'arrête pas les suivants, et un fichier trop lourd n'est pas envoyé pour rien. L'écran actuel
   * s'arrête à la première coupure.
   */
  fichierParFichier?: boolean
}

export interface PhotosDuCompte {
  /** La plus récente d'abord. */
  photos: PhotoChantier[]
  /** Une lecture est en cours, la première ou une suivante. */
  chargement: boolean
  /** Une fois faite, elle le reste pendant les relectures. */
  lecture: LecturePhotos
  recharger: () => Promise<void>
  /** Relie une photo à un rendez-vous, ou la détache. La liste reste à relire. */
  rattacher: (photoId: string, rendezVousId: string | null) => Promise<IssueGeste>
  /** Supprime une photo, sans demander confirmation. La liste reste à relire. */
  supprimer: (photoId: string) => Promise<IssueGeste>
  /** Envoie des fichiers l'un après l'autre. `suivre` reçoit chaque issue dès qu'elle est connue. La liste reste à relire. */
  envoyer: (fichiers: readonly File[], suivre?: (fichier: File, issue: IssueEnvoi) => void) => Promise<ResultatEnvoi>
  /** Envoi en cours ; null : aucun. */
  envoi: EnvoiEnCours | null
}

async function lireJeton(): Promise<string | undefined> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token
}

function adresseDeLaListe(artisan: Artisan, filtre: string): string {
  // Compte invité dans une société : les photos sont rangées sous la fiche de la société, pas sous son compte.
  const toutes = `${ROUTE}?artisan_id=${idFicheDocuments(artisan)}`
  if (filtre === 'all') return toutes
  return filtre === 'unassigned' ? `${toutes}&unassigned=true` : `${toutes}&booking_id=${filtre}`
}

/** Modifie ou supprime une photo. */
async function ecrire(adresse: string, methode: 'PATCH' | 'DELETE', corps?: Record<string, unknown>): Promise<IssueGeste> {
  try {
    const autorisation = { Authorization: `Bearer ${await lireJeton()}` }
    const reponse = await fetch(adresse, corps
      ? { method: methode, headers: { 'Content-Type': 'application/json', ...autorisation }, body: JSON.stringify(corps) }
      : { method: methode, headers: autorisation })
    return reponse.ok ? 'fait' : REFUS[reponse.status] ?? 'refusé'
  } catch (erreur) {
    console.error(`[photos] ${methode} impossible :`, erreur)
    return 'sans réponse'
  }
}

/** Le rendez-vous d'une photo, l'écran le choisit après l'envoi : le fichier part sans lui. */
async function envoyerLeFichier(fichier: File, ficheId: string, jeton: string): Promise<IssueEnvoi> {
  if (!fichier.type.startsWith('image/')) return 'type'
  const corps = new FormData()
  corps.append('file', fichier)
  corps.append('artisan_id', ficheId)
  corps.append('source', 'desktop')
  corps.append('taken_at', new Date().toISOString())
  try {
    const reponse = await fetch(ROUTE, { method: 'POST', headers: { Authorization: `Bearer ${jeton}` }, body: corps })
    return issueDeLaReponse(reponse.status, fichier.size)
  } catch (erreur) {
    console.error('[photos] envoi impossible :', erreur)
    return 'réseau'
  }
}

/** Photos de chantier d'un compte : liste, envoi, suppression et rendez-vous. Les messages restent à l'écran. */
export function usePhotosChantier({
  artisan, societe, filtre = 'all', surEchecDeLecture, toujoursAJour = false, fichierParFichier = false,
}: EntreePhotos): PhotosDuCompte {
  const [photos, setPhotos] = useState<PhotoChantier[]>([])
  const [chargement, setChargement] = useState(true)
  const [lecture, setLecture] = useState<LecturePhotos>('en cours')
  const [envoi, setEnvoi] = useState<EnvoiEnCours | null>(null)
  const demandes = useRef(0)

  const recharger = async () => {
    if (!artisan) return
    demandes.current += 1
    const demande = demandes.current
    const enRetard = () => toujoursAJour && demande !== demandes.current
    const echouer = (issue: 'en échec' | 'refusée') => {
      setLecture((avant) => (avant === 'faite' ? avant : issue))
      surEchecDeLecture(lecture === 'faite')
    }
    setChargement(true)
    setLecture((avant) => (avant === 'faite' ? avant : 'en cours'))
    try {
      const entetes = { Authorization: `Bearer ${await lireJeton()}` }
      const reponse = await fetch(adresseDeLaListe(artisan, filtre), { headers: entetes, ...(toujoursAJour && { cache: 'no-store' }) })
      if (enRetard()) return
      // Une lecture refusée (fiche de la société illisible, droit retiré) n'est pas « aucune photo ». Règle n° 1 :
      // l'artisan garde l'écran d'avant.
      if (!reponse.ok && societe) {
        echouer(reponse.status === 403 ? 'refusée' : 'en échec')
        return
      }
      const lu = await reponse.json() as { data?: PhotoChantier[] }
      if (enRetard()) return
      if (lu.data) setPhotos(lu.data)
      setLecture('faite')
    } catch (erreur) {
      console.error('[photos] lecture impossible :', erreur)
      if (!enRetard()) echouer('en échec')
    } finally {
      if (!enRetard()) setChargement(false)
    }
  }
  const lire = useEffectEvent(recharger)
  useEffect(() => { void lire() }, [artisan, filtre])

  const envoyer: PhotosDuCompte['envoyer'] = async (fichiers, suivre) => {
    const issues: ResultatEnvoi['issues'] = []
    setEnvoi({ faits: 0, total: fichiers.length })
    try {
      const jeton = await lireJeton()
      if (!jeton) return { issues, arret: 'session' }
      const ficheId = idFicheDocuments(artisan) ?? artisan.id
      for (const fichier of fichiers) {
        const tropLourd = fichierParFichier && fichier.size > TAILLE_MAXIMALE
        const issue = tropLourd ? 'taille' : await envoyerLeFichier(fichier, ficheId, jeton)
        issues.push({ fichier, issue })
        suivre?.(fichier, issue)
        if (issue === 'réseau' && !fichierParFichier) return { issues, arret: 'réseau' }
        setEnvoi({ faits: issues.length, total: fichiers.length })
      }
      return { issues }
    } catch (erreur) {
      console.error('[photos] session illisible :', erreur)
      return { issues, arret: 'réseau' }
    } finally {
      setEnvoi(null)
    }
  }

  return {
    photos, chargement, lecture, recharger, envoyer, envoi,
    rattacher: (photoId, rendezVousId) => ecrire(ROUTE, 'PATCH', { photo_id: photoId, booking_id: rendezVousId }),
    supprimer: (photoId) => ecrire(`${ROUTE}?id=${photoId}`, 'DELETE'),
  }
}

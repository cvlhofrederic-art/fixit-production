/** Photos de chantier : leur forme, leur place dans un rapport et l'issue d'un envoi. Règles partagées par l'écran de l'artisan et ceux de la société. */

import type { RapportIntervention } from '@/lib/rapports-intervention'

/** Photo telle que la rend /api/artisan-photos. */
export interface PhotoChantier {
  id: string
  url?: string
  booking_id?: string | null
  created_at?: string
  label?: string
  lat?: number | null
  lng?: number | null
  source?: string
  taken_at?: string
}

/** Rapport vu depuis une photo ; un rapport ancien peut n'avoir que son identifiant. */
export type RapportDesPhotos = Partial<RapportIntervention> & Pick<RapportIntervention, 'id'>

/** La route ne rend pas plus de photos, les plus récentes d'abord : autant de photos reçues, et il en manque peut-être. */
export const PLAFOND_PHOTOS = 200
/** Au-delà, la route refuse le fichier. */
export const TAILLE_MAXIMALE = 15 * 1024 * 1024

// ── Photos d'un rapport ──

/** Rapports de la base, suivis de ceux qui ne sont que sur l'appareil : pour un rapport des deux côtés, la base l'emporte. */
export function avecCeuxDeLaBase(surLAppareil: RapportDesPhotos[], enBase: RapportDesPhotos[]): RapportDesPhotos[] {
  if (enBase.length === 0) return surLAppareil
  const connus = new Set(enBase.map(({ id }) => id))
  return [...enBase, ...surLAppareil.filter(({ id }) => !connus.has(id))]
}

/** Photos d'un rapport ; aucune si la liste enregistrée ne se lit pas. */
export const photosDu = ({ linkedPhotoIds }: RapportDesPhotos): string[] => (Array.isArray(linkedPhotoIds) ? linkedPhotoIds : [])

/** Range une photo dans ce rapport et la retire des autres ; sans rapport, elle n'est plus dans aucun. */
export function rangerLaPhoto<R extends RapportDesPhotos>(rapports: readonly R[], photoId: string, rapportId: string | null): R[] {
  return rapports.map((rapport) => {
    const photos = photosDu(rapport)
    if (rapport.id !== rapportId) return { ...rapport, linkedPhotoIds: photos.filter((id) => id !== photoId) }
    return photos.includes(photoId) ? rapport : { ...rapport, linkedPhotoIds: [...photos, photoId] }
  })
}

/** Rapport où se trouve une photo. */
export const rapportDeLaPhoto = <R extends RapportDesPhotos>(rapports: readonly R[], photoId: string): R | undefined =>
  rapports.find((rapport) => photosDu(rapport).includes(photoId))

// ── Envoi d'un fichier ──

/** Ce qu'est devenu un fichier : ajouté, ou pourquoi il ne l'est pas. */
export type IssueEnvoi =
  | 'ajoutée'
  /** Ce n'est pas une image : rien n'est parti. */
  | 'type'
  /** Image que le site ne sait pas montrer (HEIC, TIFF…). */
  | 'format'
  | 'taille'
  /** Trop d'envois en une minute. */
  | 'cadence'
  /** Session expirée. */
  | 'session'
  /** Ce compte ne peut pas ajouter de photo. */
  | 'refus'
  | 'serveur'
  | 'réseau'

/** Issue d'un envoi d'après la réponse du serveur, dont le message n'est écrit qu'en français. */
export function issueDeLaReponse(statut: number, taille: number): IssueEnvoi {
  if (statut >= 200 && statut < 300) return 'ajoutée'
  if (statut === 429) return 'cadence'
  if (statut === 401) return 'session'
  if (statut === 403) return 'refus'
  if (statut === 413 || taille > TAILLE_MAXIMALE) return 'taille'
  return statut === 400 ? 'format' : 'serveur'
}

import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { clientDeReservation } from '@/lib/btp/agenda-regles'
import { hhmm } from '@/lib/btp/rappels-agenda'
import { rapportDeLaPhoto, type PhotoChantier, type RapportDesPhotos } from '@/lib/photos-chantier'
import type { Booking } from '@/lib/types'
import { couleursDesChantiers } from '../commun/couleurs-chantiers'
import { jourMoisAnnee } from '../commun/formats'

/** Rendez-vous auquel des photos sont reliées. */
export interface RendezVousPhoto {
  id: string
  /** « 01/02/2030 · Pose » ; « Rendez-vous associé » quand ce compte ne le voit pas, ou qu'il n'existe plus. */
  nom: string
  /** Absent si le rendez-vous n'est pas connu. */
  jour?: Date
  /** La même sur le filtre, l'étiquette et l'indicateur. */
  couleur: string
  photos: number
}

export interface RapportPhoto {
  id: string
  /** Vide pour un rapport qui n'en a pas reçu. */
  numero: string
  /** « RAP-2030-001 · Client ». */
  nom: string
}

/** Une photo de la grille. */
export interface LignePhoto {
  id: string
  url?: string
  /** Titre enregistré, sinon le jour où elle est arrivée : l'écran n'en écrit pas. */
  titre: string
  prise?: Date
  /** « 01/02/2030 à 08:30 » ; vide si la date manque ou ne se lit pas. */
  dateEtHeure: string
  /** « 41.15000, -8.61000 ». */
  position?: string
  rendezVous?: RendezVousPhoto
  /** Absent aussi quand les rapports ne sont pas lus. */
  rapport?: RapportPhoto
}

const instant = (valeur: unknown): Date | undefined => {
  const date = new Date(typeof valeur === 'string' ? valeur : Number.NaN)
  return Number.isNaN(date.getTime()) ? undefined : date
}

const horodatage = (date: Date, isPt: boolean): string => `${jourMoisAnnee(date)} ${isPt ? 'às' : 'à'} ${hhmm(date)}`

function positionDe({ lat, lng }: PhotoChantier): string | undefined {
  if (!lat || !lng) return undefined
  const [nord, est] = [Number(lat), Number(lng)]
  return Number.isFinite(nord) && Number.isFinite(est) ? `${nord.toFixed(5)}, ${est.toFixed(5)}` : undefined
}

function titreDe({ label, created_at, taken_at }: PhotoChantier, isPt: boolean): string {
  if (typeof label === 'string' && label.trim()) return label.trim()
  const jour = instant(created_at) ?? instant(taken_at)
  if (!jour) return isPt ? 'Foto' : 'Photo'
  return `${isPt ? 'Foto de' : 'Photo du'} ${jourMoisAnnee(jour)}`
}

export const jourDuRendezVous = ({ booking_date }: Booking): Date | undefined => {
  const cle = String(booking_date ?? '').slice(0, 10)
  return dateValide(cle) ? dateDeCle(cle) : undefined
}

export const serviceDuRendezVous = ({ services }: Booking, isPt: boolean): string => services?.name || (isPt ? 'Marcação' : 'Rendez-vous')

export function nomDuRendezVous(rendezVous: Booking | undefined, isPt: boolean): string {
  if (!rendezVous) return isPt ? 'Marcação associada' : 'Rendez-vous associé'
  const jour = jourDuRendezVous(rendezVous)
  return [jour && jourMoisAnnee(jour), serviceDuRendezVous(rendezVous, isPt)].filter(Boolean).join(' · ')
}

/** Sous le nom d'un rendez-vous, dans la liste à choix : ce qui le distingue d'un autre du même nom. */
export function detailDuRendezVous(rendezVous: Booking, isPt: boolean): string {
  const jour = jourDuRendezVous(rendezVous)
  const heure = String(rendezVous.booking_time ?? '').slice(0, 5)
  const quand = [jour && jourMoisAnnee(jour), heure].filter(Boolean).join(isPt ? ' às ' : ' à ')
  const client = clientDeReservation(rendezVous) ?? rendezVous.client_name
  return [quand, client, rendezVous.address].filter(Boolean).join(' · ')
}

/** Rendez-vous auxquels une photo peut être reliée, le plus récent d'abord. Annulé, il reste proposé à la photo qui l'a déjà. */
export function rendezVousAuChoix(rendezVous: readonly Booking[], actuel: string | undefined): Booking[] {
  const quand = ({ booking_date, booking_time }: Booking) => `${booking_date ?? ''} ${booking_time ?? ''}`
  return rendezVous.filter(({ id, status }) => id === actuel || ['confirmed', 'pending', 'completed'].includes(status))
    .sort((a, b) => quand(b).localeCompare(quand(a)))
}

export const numeroDuRapport = ({ rapportNumber }: RapportDesPhotos, isPt: boolean): string => rapportNumber || (isPt ? 'Relatório' : 'Rapport')

const premiere = (dates: readonly string[]): string => dates.reduce((a, b) => (b < a ? b : a))

/** Une couleur par rendez-vous, dans l'ordre où ils ont eu leur première photo : une photo de plus ne change pas celle des autres. */
function rendezVousDesPhotos(photos: readonly PhotoChantier[], rendezVous: readonly Booking[], isPt: boolean): ReadonlyMap<string, RendezVousPhoto> {
  const datees = new Map<string, string[]>()
  for (const { booking_id: id, created_at, taken_at } of photos) if (id) datees.set(id, [...(datees.get(id) ?? []), created_at ?? taken_at ?? ''])
  const couleurs = couleursDesChantiers([...datees].map(([id, dates]) => ({ id, created_at: premiere(dates) })))
  const parId = new Map(rendezVous.map((un) => [un.id, un]))
  return new Map([...datees].map(([id, dates]) => {
    const connu = parId.get(id)
    return [id, { id, nom: nomDuRendezVous(connu, isPt), jour: connu && jourDuRendezVous(connu), couleur: couleurs.get(id) ?? '', photos: dates.length }]
  }))
}

interface Sources {
  photos: readonly PhotoChantier[]
  rendezVous: readonly Booking[]
  rapports: readonly RapportDesPhotos[]
}

/** Photos de la grille, la plus récente d'abord ; celles dont la date manque ferment la marche. */
export function lignesDesPhotos({ photos, rendezVous, rapports }: Sources, isPt: boolean): LignePhoto[] {
  // Une ligne sans identifiant ne se relie ni ne se supprime.
  const lisibles = photos.filter((photo) => photo?.id)
  const parId = rendezVousDesPhotos(lisibles, rendezVous, isPt)
  return lisibles.map((photo): LignePhoto => {
    const prise = instant(photo.taken_at) ?? instant(photo.created_at)
    const rapport = rapportDeLaPhoto(rapports, photo.id)
    return {
      id: photo.id, url: photo.url || undefined, titre: titreDe(photo, isPt), prise, dateEtHeure: prise ? horodatage(prise, isPt) : '',
      position: positionDe(photo), rendezVous: photo.booking_id ? parId.get(photo.booking_id) : undefined,
      rapport: rapport && { id: rapport.id, numero: rapport.rapportNumber || '', nom: [numeroDuRapport(rapport, isPt), rapport.clientName].filter(Boolean).join(' · ') },
    }
  }).sort((a, b) => (b.prise?.getTime() ?? 0) - (a.prise?.getTime() ?? 0))
}

/** Rendez-vous photographiés, celui de la photo la plus récente d'abord. */
export const rendezVousPhotographies = (lignes: readonly LignePhoto[]): RendezVousPhoto[] =>
  [...new Map(lignes.flatMap(({ rendezVous }) => (rendezVous ? [[rendezVous.id, rendezVous] as const] : []))).values()]

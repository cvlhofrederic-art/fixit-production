import type { JourDeReservation } from '@/lib/agenda/horaires'
import { NOMS_JOURS_COURTS, type JourSemaine } from '@/lib/btp/calendrier-obra'
import type { Service } from '@/lib/types'
import { nombre } from '../commun/formats'
import type { Manque } from '../commun/manque'

/** Nom complet des jours, dans les textes du logiciel (`proDash.days`), dimanche d'abord comme en base. */
const CLES_DES_JOURS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

/** « Lundi », « Segunda-feira ». */
export const nomDuJour = (jour: number, t: (cle: string) => string): string => t(`proDash.days.${CLES_DES_JOURS[jour]}`)
/** « Lun », « Seg ». */
export const jourAbrege = (jour: number, isPt: boolean): string => NOMS_JOURS_COURTS[isPt ? 'pt' : 'fr'][(jour || 7) as JourSemaine]

/** « 47,5 h », « 9,25 h », « 10 h ». */
export const heuresEcrites = (minutes: number): string => `${nombre(minutes / 60, 2).replace(/,00$|0$/, '')} h`

/** Rien en base pour aucun jour : société neuve, ou horaires jamais ouverts par le gérant. */
export const jamaisReglee = (semaine: readonly JourDeReservation[]): boolean => semaine.every(({ etat }) => etat === 'jamais réglé')

/** Prestation que les clients peuvent demander ; la maquette et le design actuel l'appellent « lot ». */
export interface Lot {
  id: string
  nom: string
}

const nomDe = ({ name }: Service, isPt: boolean): string => {
  const nom: unknown = name
  return (typeof nom === 'string' && nom.trim()) || (isPt ? 'Sem nome' : 'Sans nom')
}

/** Prestations actives, une par une. */
export const lotsActifs = (services: readonly Service[] | null, isPt: boolean): Lot[] | Manque =>
  (services === null ? 'non lue' : services.filter((service) => service?.active).map((service) => ({ id: service.id, nom: nomDe(service, isPt) })))

/** Cochées un jour, puis désactivées ou supprimées : elles comptent encore, et doivent pouvoir se décocher. */
export function lotsRetires(coches: readonly string[], services: readonly Service[], isPt: boolean): Lot[] {
  const parId = new Map(services.filter(Boolean).map((service) => [service.id, service]))
  return coches.filter((id) => !parId.get(id)?.active).map((id) => {
    const service = parId.get(id)
    if (!service) return { id, nom: isPt ? 'Lote eliminado' : 'Lot supprimé' }
    return { id, nom: `${nomDe(service, isPt)} (${isPt ? 'inativo' : 'inactif'})` }
  })
}

/** Une heure de fin avant le début est refusée : l'ancienne revient, rien ne part. */
export function messageDuRefus(jour: string, isPt: boolean): string {
  const nom = jour.toLowerCase()
  return isPt
    ? `Erro ao guardar: a hora de fim de ${nom} tem de ser posterior à hora de início. Alteração anulada.`
    : `Enregistrement impossible : l'heure de fin de ${nom} doit être postérieure à l'heure de début. Modification annulée.`
}

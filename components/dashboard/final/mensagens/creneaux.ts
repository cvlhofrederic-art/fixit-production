import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import type { EvenementEcran } from '@/lib/btp/agenda-regles'
import { jourOuvreDans, type PaysObra } from '@/lib/btp/jours-feries'
import type { Booking } from '@/lib/types'
import { deLaReservation, minutesDe } from '../agenda/lignes'
import type { Ordre } from './ordre'

/** Moment pris dans la journée, en minutes depuis minuit. */
export interface Occupation { debut: number; fin: number }

/** Heures proposées d'abord : le début de chaque demi-journée, comme on prend rendez-vous sur un chantier. */
const HEURES_PROPOSEES = [9, 10, 14, 15, 8, 11, 13, 16]
const CRENEAUX_MONTRES = 3
/** Un rendez-vous sans durée connue occupe une heure. */
const DUREE_PAR_DEFAUT = 60
const JOURNEE: Occupation = { debut: 0, fin: 24 * 60 }
export const touteLaJournee = ({ debut, fin }: Occupation): boolean => debut <= JOURNEE.debut && fin >= JOURNEE.fin

/** « 2 jours » vaut seize heures pour le serveur : le jour travaillé qui suit est pris lui aussi. */
export const DEUX_JOURS = 16 * 60

function jourOuvreSuivant(jour: string, pays: PaysObra): string {
  const estOuvre = jourOuvreDans(pays)
  const date = dateDeCle(jour)
  do date.setDate(date.getDate() + 1)
  while (!estOuvre(cleDate(date)))
  return cleDate(date)
}

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')
/** « 14:00 » ; passé minuit, l'heure du lendemain. */
export const heureA = (minutes: number): string => `${deuxChiffres(Math.floor(minutes / 60) % 24)}:${deuxChiffres(minutes % 60)}`

const occupe = (heure: string, minutes: number): Occupation => {
  const debut = minutesDe(heure)
  return { debut, fin: debut + (minutes || DUREE_PAR_DEFAUT) }
}

/**
 * Rendez-vous pris ce jour-là avec des clients, sans celui d'un ordre qui attend, celui-ci ou un autre : il est créé d'avance
 * à 09:00, avant toute réponse, et personne n'a choisi cette heure. Celui d'un autre ordre accepté compte à l'heure choisie, que l'agenda de la page n'a peut-être pas encore relue.
 */
export function reservationsDuJour(jour: string, reservations: readonly Booking[], ordres: readonly Ordre[], ordre: Ordre): Occupation[] {
  const parRendezVous = new Map(ordres.filter(({ rendezVousId }) => rendezVousId).map((un) => [un.rendezVousId, un]))
  return reservations.flatMap((reservation): Occupation[] => {
    const { date, heure, duree, etat } = deLaReservation(reservation, false)
    const lie = parRendezVous.get(reservation.id)
    if (!date || etat === 'canc' || reservation.id === ordre.rendezVousId || lie?.etape === 'refuse' || lie?.etape === 'en_attente') return []
    const minutes = lie?.minutes || (duree ?? 0)
    if (date !== jour) return minutes >= DEUX_JOURS && jourOuvreSuivant(date, ordre.pays) === jour ? [JOURNEE] : []
    const debut = lie?.heure || heure
    return debut ? [occupe(debut, minutes)] : []
  })
}

/** Rendez-vous de l'agenda de la société ce jour-là. */
export const evenementsDuJour = (jour: string, evenements: readonly EvenementEcran[]): Occupation[] =>
  evenements.filter(({ date, statut }) => date === jour && statut !== 'annule').flatMap(({ journeeEntiere, heureDebut, heureFin }): Occupation[] => {
    if (journeeEntiere) return [JOURNEE]
    if (!heureDebut) return []
    return [occupe(heureDebut, heureFin ? minutesDe(heureFin) - minutesDe(heureDebut) : 0)]
  })

/** Premier rendez-vous qui tombe pendant ce créneau. */
export const chevauchement = (occupations: readonly Occupation[], heure: string, minutes: number): Occupation | undefined => {
  const debut = minutesDe(heure)
  return [...occupations].sort((a, b) => a.debut - b.debut).find((o) => o.debut < debut + minutes && o.fin > debut)
}

/** Trois heures libres au plus pour cette durée, dans l'ordre de la journée ; aucune pour un jour passé. */
export function heuresLibres(jour: string, occupations: readonly Occupation[], minutes: number, maintenant: Date): string[] {
  const aujourdhui = cleDate(maintenant)
  if (jour < aujourdhui) return []
  // Aujourd'hui, une heure au moins pour s'y rendre.
  const premiere = jour === aujourdhui ? maintenant.getHours() + 2 : 0
  return HEURES_PROPOSEES.filter((h) => h >= premiere).map((h) => heureA(h * 60))
    .filter((heure) => !chevauchement(occupations, heure, minutes)).slice(0, CRENEAUX_MONTRES).sort((a, b) => a.localeCompare(b))
}

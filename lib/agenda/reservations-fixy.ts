/**
 * Réservations envoyées à Fixy (bulle du tableau de bord pro, artisan et société BTP), 29/11/2026.
 *
 * Défaut corrigé : la bulle envoyait les 15 premières réservations de la liste du tableau de bord, triée de la date la
 * plus LOINTAINE à la plus ancienne (lib/bookings-fetch.ts) ; la route n'en garde que 10. Avec plus de 10 réservations
 * à venir, celles du jour et de la semaine n'arrivaient jamais à Fixy, qui répondait « aucun rendez-vous ».
 * Désormais : les réservations à venir (annulées exclues), de la plus proche à la plus lointaine, puis, s'il reste de
 * la place, les plus récentes passées.
 */

export interface ReservationTriable {
  booking_date?: string | null
  booking_time?: string | null
  status?: string | null
}

const moment = (r: ReservationTriable) => `${r.booking_date ?? ''} ${(r.booking_time ?? '').slice(0, 5)}`

export function reservationsPourFixy<T extends ReservationTriable>(liste: readonly T[], aujourdhui: string, max = 15): T[] {
  const aVenir = liste
    .filter(r => (r.booking_date ?? '') >= aujourdhui && r.status !== 'cancelled')
    .sort((a, b) => moment(a).localeCompare(moment(b)))
  if (aVenir.length >= max) return aVenir.slice(0, max)
  const passees = liste
    .filter(r => (r.booking_date ?? '') !== '' && (r.booking_date ?? '') < aujourdhui)
    .sort((a, b) => moment(b).localeCompare(moment(a)))
  return [...aVenir, ...passees].slice(0, max)
}

import type { Availability } from '@/lib/types'

/**
 * Horaires de réservation d'une fiche (`availability`), tels que les écrans Horaires les affichent : règles pures, communes à
 * l'artisan et à la société BTP. Les lectures et les écritures restent dans hooks/dashboard/useAvailability.ts.
 */

/** Plage d'un jour : rendez-vous direct, ou visite avant devis (l'artisan seul se sert de la seconde). */
export type TypePlage = 'rdv' | 'visite'

/** Jours de la semaine, lundi d'abord ; en base, dimanche vaut 0. */
export const JOURS_DEPUIS_LUNDI = [1, 2, 3, 4, 5, 6, 0] as const

export interface PlageAffichee {
  actif: boolean
  /** « 08:00 » */
  debut: string
  fin: string
}

/** Plage montrée tant que la base n'en a pas : rendez-vous du lundi au vendredi, visites fermées. */
function plageParDefaut(jour: number, type: TypePlage): PlageAffichee {
  if (type === 'visite') return { actif: false, debut: '14:00', fin: '17:30' }
  return { actif: jour >= 1 && jour <= 5, debut: '08:00', fin: '17:30' }
}

/** Créneau enregistré ce jour-là ; une ligne sans type date d'avant les deux plages par jour. */
export const creneauDu = (availability: Availability[], jour: number, type: TypePlage): Availability | undefined =>
  availability.find((creneau) => creneau.day_of_week === jour && (creneau.slot_type || 'rdv') === type)

/** Ce que l'écran montre d'un jour : le créneau enregistré, sans les secondes, sinon la plage par défaut. */
export function plageAffichee(availability: Availability[], jour: number, type: TypePlage): PlageAffichee {
  const creneau = creneauDu(availability, jour, type)
  const defaut = plageParDefaut(jour, type)
  return {
    actif: creneau ? creneau.is_available : defaut.actif,
    debut: creneau?.start_time?.substring(0, 5) || defaut.debut,
    fin: creneau?.end_time?.substring(0, 5) || defaut.fin,
  }
}

/** Minutes entre deux heures d'un même jour ; une fin avant le début compte pour zéro. */
export function minutesEntre(debut: string, fin: string): number {
  const [heureDebut, minuteDebut] = debut.split(':').map(Number)
  const [heureFin, minuteFin] = fin.split(':').map(Number)
  return Math.max(0, (heureFin * 60 + minuteFin) - (heureDebut * 60 + minuteDebut))
}

/** « 47h30 » */
export const dureeEcrite = (minutes: number): string => `${Math.floor(minutes / 60)}h${(minutes % 60).toString().padStart(2, '0')}`

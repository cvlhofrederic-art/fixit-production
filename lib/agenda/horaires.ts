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

// ── Semaine enregistrée d'une société (design final) ─────────────────────────

/** `jamais réglé` : la base n'a rien pour ce jour, et l'écran ne l'invente pas. */
export type EtatDuJour = 'ouvert' | 'fermé' | 'jamais réglé'

export interface JourDeReservation {
  /** 0 = dimanche, comme en base. */
  jour: number
  etat: EtatDuJour
  /** « 08:00 » ; vide si la base n'a pas d'heure lisible. */
  debut: string
  fin: string
}

/** Heure d'ouverture proposée pour un jour jamais réglé. */
export const DEBUT_PAR_DEFAUT = plageParDefaut(1, 'rdv').debut

/** Un jour jamais réglé que useAvailability tient pour ouvert : son interrupteur demanderait de le fermer. */
export const tenuPourOuvert = (jour: number): boolean => plageParDefaut(jour, 'rdv').actif

const heureLisible = (heure: unknown): string => (typeof heure === 'string' && /^\d{2}:\d{2}/.test(heure) ? heure.slice(0, 5) : '')

/** Les sept jours, lundi d'abord, tels qu'ils sont en base : ni jour par défaut, ni heure devinée. */
export function semaineEnregistree(availability: Availability[]): JourDeReservation[] {
  const creneaux = availability.filter(Boolean)
  return JOURS_DEPUIS_LUNDI.map((jour) => {
    const creneau = creneauDu(creneaux, jour, 'rdv')
    if (!creneau) return { jour, etat: 'jamais réglé', debut: '', fin: '' }
    return { jour, etat: creneau.is_available ? 'ouvert' : 'fermé', debut: heureLisible(creneau.start_time), fin: heureLisible(creneau.end_time) }
  })
}

/** La fin d'une journée ne peut pas précéder son début ; « 08:00 » se compare comme un texte. */
export const heuresInversees = ({ debut, fin }: Pick<JourDeReservation, 'debut' | 'fin'>): boolean => !!debut && !!fin && fin <= debut

/** Minutes que les clients peuvent réserver ce jour-là : zéro s'il est fermé, ou si ses heures sont inversées ou illisibles. */
export const minutesReservables = ({ etat, debut, fin }: JourDeReservation): number =>
  etat === 'ouvert' && debut && fin ? minutesEntre(debut, fin) : 0

/** Prestations cochées par jour ; la clé est le numéro du jour. */
export type LotsParJour = Readonly<Record<string, readonly string[]>>

export const lotsCoches = (parJour: LotsParJour, jour: number): readonly string[] => {
  const coches: unknown = parJour[String(jour)]
  return Array.isArray(coches) ? coches : []
}

/**
 * Le client peut-il demander cette prestation un jour ouvert ? Même règle que la page publique (app/fr/artisan/[id]) : un
 * jour sans case cochée les propose toutes, et une prestation cochée nulle part se demande tous les jours.
 */
export function lotOuvertCeJour(lot: string, jour: number, parJour: LotsParJour): boolean {
  const duJour = lotsCoches(parJour, jour)
  return duJour.length === 0 || duJour.includes(lot) || !JOURS_DEPUIS_LUNDI.some((autre) => lotsCoches(parJour, autre).includes(lot))
}

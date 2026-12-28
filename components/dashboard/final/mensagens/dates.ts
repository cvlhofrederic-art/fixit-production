import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { INSECABLE, jourMois, jourMoisAnnee, joursEntre } from '../commun/formats'

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')
const heure = (date: Date): string => `${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}`

/** Au-delà, le jour et le mois ne disent plus de quelle année il s'agit. */
const JOURS_SANS_ANNEE = 180

/** « 11/12 » ; avec l'année si la date est loin. */
const jourSeul = (date: Date, maintenant: Date): string => (Math.abs(joursEntre(maintenant, date)) > JOURS_SANS_ANNEE ? jourMoisAnnee(date) : jourMois(date))

/** Date enregistrée, ou `null` si elle ne se lit pas. */
export function lireInstant(valeur: unknown): Date | null {
  const date = typeof valeur === 'string' ? new Date(valeur) : null
  return date && !Number.isNaN(date.getTime()) ? date : null
}

/** Sous un message : « Aujourd'hui, 08:12 », « Hier, 17:20 », « 11/12, 15:20 ». */
export function quand(date: Date, maintenant: Date, isPt: boolean): string {
  const jours = joursEntre(date, maintenant)
  const proches: Readonly<Record<number, string>> = isPt ? { 0: 'Hoje', 1: 'Ontem' } : { 0: "Aujourd'hui", 1: 'Hier' }
  return `${proches[jours] ?? jourSeul(date, maintenant)}, ${heure(date)}`
}

/** Temps passé le jour même, en minutes ; une horloge en avance ne donne pas un temps négatif. */
const minutesPassees = (date: Date, maintenant: Date): number => Math.max(0, Math.floor((maintenant.getTime() - date.getTime()) / 60_000))

/** Dans la liste des conversations : « à l'instant », « 12 min », « 9 h », « Hier », « 21/12 ». */
export function heureCourte(date: Date, maintenant: Date, isPt: boolean): string {
  const jours = joursEntre(date, maintenant)
  if (jours === 1) return isPt ? 'Ontem' : 'Hier'
  if (jours > 1) return jourSeul(date, maintenant)
  const minutes = minutesPassees(date, maintenant)
  if (minutes < 1) return isPt ? 'agora' : "à l'instant"
  return minutes < 60 ? `${minutes}${INSECABLE}min` : `${Math.floor(minutes / 60)}${INSECABLE}h`
}

/** Sur la carte d'un ordre : « Il y a 10 h », « À l'instant », « Hier », « 11/12 ». */
export function recuIlYA(date: Date, maintenant: Date, isPt: boolean): string {
  const court = heureCourte(date, maintenant, isPt)
  if (joursEntre(date, maintenant) > 0) return court
  if (minutesPassees(date, maintenant) < 1) return isPt ? 'Agora mesmo' : "À l'instant"
  return isPt ? `Há ${court}` : `Il y a ${court}`
}

/** Jour de réception, dans la frise : « aujourd'hui », « hier », « 11/12 ». */
export function jourDeReception(date: Date, maintenant: Date, isPt: boolean): string {
  const jours = joursEntre(date, maintenant)
  if (jours <= 0) return isPt ? 'hoje' : "aujourd'hui"
  if (jours === 1) return isPt ? 'ontem' : 'hier'
  return jourSeul(date, maintenant)
}

/** Temps qui reste avant une date : « aujourd'hui », « demain », « dans 3 jours », « il y a 2 jours ». */
export function echeance(cle: string, maintenant: Date, isPt: boolean): string {
  const jours = joursEntre(maintenant, dateDeCle(cle))
  const proches: Readonly<Record<number, string>> = isPt ? { 0: 'hoje', 1: 'amanhã', [-1]: 'ontem' } : { 0: "aujourd'hui", 1: 'demain', [-1]: 'hier' }
  if (proches[jours]) return proches[jours]
  if (jours > 0) return isPt ? `daqui a ${jours} dias` : `dans ${jours} jours`
  return isPt ? `há ${-jours} dias` : `il y a ${-jours} jours`
}

/** La date est avant aujourd'hui. */
export const estPassee = (cle: string, maintenant: Date): boolean => cle < cleDate(maintenant)

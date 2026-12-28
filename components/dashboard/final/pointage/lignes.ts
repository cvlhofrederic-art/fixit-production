import type { EtatPointage, Methode } from '@/lib/btp/pointages-indicateurs'
import { dateDeCle } from '@/lib/agenda/dates'
import type { TonStatut } from '../commun/Etiquettes'
import { apostropheDroite, INSECABLE, jourCourt, jourMois, nombre } from '../commun/formats'

/** Nom de l'écran, dans son titre et au-dessus du titre de ses fenêtres. */
export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Registo de horas' : 'Pointage des heures')

/** Phrase du logiciel, écrite comme dans la maquette ; son « : » ne passe pas seul à la ligne sur un téléphone. */
export const phrase = (texte: string): string => apostropheDroite(texte).replace(/ ([:;?!»])/g, `${INSECABLE}$1`).replaceAll('« ', `«${INSECABLE}`)

/** « 8 h », « 7,5 h » : jamais de décimale inutile. */
export function heuresEcrites(heures: number): string {
  const [entier, decimales] = nombre(heures, 2).split(',')
  const utiles = decimales.endsWith('0') ? decimales.slice(0, 1) : decimales
  const valeur = decimales === '00' ? entier : [entier, utiles].join(',')
  return `${valeur}${INSECABLE}h`
}

/** « Mar 01/02 », pour un jour écrit AAAA-MM-JJ. */
export function jourAbrege(jour: string, isPt: boolean): string {
  const date = dateDeCle(jour)
  return `${jourCourt(date, isPt)} ${jourMois(date)}`
}

export const METHODES: Readonly<Record<Methode, { teinte: 'blue' | 'teal' | 'violet'; pt: string; fr: string }>> = {
  geo_auto: { teinte: 'blue', pt: 'Auto (GPS)', fr: 'Auto (GPS)' },
  geo_confirme: { teinte: 'teal', pt: 'No local', fr: 'Sur place' },
  manuel: { teinte: 'violet', pt: 'Manual', fr: 'Manuel' },
}

export const ETATS: Readonly<Record<EtatPointage, { ton: TonStatut; pt: string; fr: string }>> = {
  conforme: { ton: 'ok', pt: 'Conforme', fr: 'Conforme' },
  en_cours: { ton: 'yel', pt: 'Em curso', fr: 'En cours' },
  a_regulariser: { ton: 'bad', pt: 'A regularizar', fr: 'À régulariser' },
  a_verifier: { ton: 'warn', pt: 'A verificar', fr: 'À vérifier' },
}

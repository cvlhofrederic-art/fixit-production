import { joursEntre, rangDansLaSemaine } from './formats'

/** Période que montre une frise, en jours entiers depuis `debut`. */
export interface Echelle {
  debut: Date
  jours: number
}

const JOURS_D_UNE_SEMAINE = 7
/** Rang du samedi, lundi = 0. */
const SAMEDI = 5

/** Le jour situé `n` jours plus loin, à 0 h, heure d'été comprise. */
export const jourDecale = (jour: Date, n: number): Date => new Date(jour.getFullYear(), jour.getMonth(), jour.getDate() + n)

/** Du premier mois de la période au dernier, `minimum` mois au moins. */
export function echelleDesMois(premier: Date, dernier: Date, minimum: number): Echelle & { mois: Date[] } {
  const ecart = (dernier.getFullYear() - premier.getFullYear()) * 12 + dernier.getMonth() - premier.getMonth() + 1
  const nombre = Math.max(minimum, ecart)
  const mois = Array.from({ length: nombre }, (_, i) => new Date(premier.getFullYear(), premier.getMonth() + i, 1))
  return { debut: mois[0], jours: joursEntre(mois[0], new Date(premier.getFullYear(), premier.getMonth() + nombre, 1)), mois }
}

/** De la semaine du premier jour, lundi compris, à celle du dernier, `minimum` semaines au moins. `semaines` : leurs lundis. */
export function echelleDesSemaines(premier: Date, dernier: Date, minimum: number): Echelle & { semaines: Date[] } {
  const debut = jourDecale(premier, -rangDansLaSemaine(premier))
  const nombre = Math.max(minimum, Math.floor(joursEntre(debut, dernier) / JOURS_D_UNE_SEMAINE) + 1)
  return {
    debut, jours: nombre * JOURS_D_UNE_SEMAINE,
    semaines: Array.from({ length: nombre }, (_, i) => jourDecale(debut, i * JOURS_D_UNE_SEMAINE)),
  }
}

/** Numéro d'une semaine à la norme ISO, d'après son lundi : la semaine 1 est celle du 4 janvier. */
export function numeroDeSemaine(lundi: Date): number {
  const quatreJanvier = new Date(jourDecale(lundi, 3).getFullYear(), 0, 4)
  return 1 + Math.round(joursEntre(jourDecale(quatreJanvier, -rangDansLaSemaine(quatreJanvier)), lundi) / JOURS_D_UNE_SEMAINE)
}

/** Place d'un instant, heure comprise, en pourcentage de la frise ; hors de la période, son bord le plus proche. */
export function placeDans({ debut, jours }: Echelle, instant: Date): number {
  const heures = (instant.getHours() * 60 + instant.getMinutes()) / 1440
  return Math.min(100, Math.max(0, ((joursEntre(debut, instant) + heures) / jours) * 100))
}

/** Pourcentage écrit dans un style : trois décimales, moins d'un centième de pixel. */
export const enStyle = (pourcentage: number): string => `${pourcentage.toFixed(3)}%`

/** Pourquoi on ne travaille pas un jour : la semaine de travail s'arrête là, ou il est férié. */
export type JourChome = 'repos' | 'ferie'

/** Jours chômés qui se suivent, dessinés d'un seul tenant. */
export interface PeriodeChomee {
  debut: Date
  jours: number
  ferie: boolean
}

/** Jours chômés d'une période, un week-end en un seul morceau ; un jour férié a toujours le sien. */
export function periodesChomees({ debut, jours }: Echelle, chome: (jour: Date) => JourChome | undefined): PeriodeChomee[] {
  const periodes: PeriodeChomee[] = []
  for (let i = 0; i < jours; i++) {
    const jour = jourDecale(debut, i)
    const raison = chome(jour)
    const precedente = periodes[periodes.length - 1]
    const suit = precedente !== undefined && joursEntre(precedente.debut, jour) === precedente.jours && rangDansLaSemaine(jour) !== 0
    if (raison === 'repos' && suit && !precedente.ferie) precedente.jours += 1
    else if (raison) periodes.push({ debut: jour, jours: 1, ferie: raison === 'ferie' })
  }
  return periodes
}

export const estUnWeekEnd = (jour: Date): boolean => rangDansLaSemaine(jour) >= SAMEDI

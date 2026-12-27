import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import type { PeriodeCompta } from '@/lib/btp/depenses-par-obra'
import { jourMoisAnnee, moisEtAnnee, moisSousColonne } from '../commun/formats'

export type GenreDePeriode = 'mois' | 'trimestre' | 'annee'

/** Période de l'écran, commune à ses cinq onglets. Le trimestre est celui du mois choisi. */
export interface PeriodeChoisie {
  genre: GenreDePeriode
  annee: number
  /** 0 à 11. */
  mois: number
}

/** À l'ouverture : le trimestre en cours. */
export const periodeEnCours = (aujourdhui: Date): PeriodeChoisie => ({ genre: 'trimestre', annee: aujourdhui.getFullYear(), mois: aujourdhui.getMonth() })

export const trimestreDe = (mois: number): number => Math.floor(mois / 3)

export function periodeCompta({ genre, annee, mois }: PeriodeChoisie): PeriodeCompta {
  if (genre === 'mois') return { annee, mois }
  return genre === 'trimestre' ? { annee, trimestre: trimestreDe(mois) } : { annee }
}

/** Mois de la période, de 0 à 11 : ceux que les graphiques mettent en avant. */
export function moisDeLaPeriode({ genre, mois }: PeriodeChoisie): number[] {
  if (genre === 'mois') return [mois]
  const debut = genre === 'trimestre' ? trimestreDe(mois) * 3 : 0
  return Array.from({ length: genre === 'trimestre' ? 3 : 12 }, (_, i) => debut + i)
}

/** « 1er trimestre », « 1.º trimestre ». */
export function trimestreEnMots(trimestre: number, isPt: boolean): string {
  if (isPt) return `${trimestre + 1}.º trimestre`
  return `${trimestre + 1}${trimestre === 0 ? 'er' : 'e'} trimestre`
}

/** « 4e trimestre 2030 », « Dezembro de 2030 », « Année 2030 ». */
export function periodeEnMots({ genre, annee, mois }: PeriodeChoisie, isPt: boolean): string {
  if (genre === 'mois') return moisEtAnnee(new Date(annee, mois, 1), isPt)
  if (genre === 'annee') return `${isPt ? 'Ano' : 'Année'} ${annee}`
  return `${trimestreEnMots(trimestreDe(mois), isPt)}${isPt ? ' de ' : ' '}${annee}`
}

/** Boutons du sélecteur : les douze mois, ou les quatre trimestres (rangs de leur premier mois). */
export function choixDeLaPeriode({ genre }: PeriodeChoisie, isPt: boolean): { mois: number; libelle: string }[] {
  if (genre === 'annee') return []
  if (genre === 'trimestre') return [0, 1, 2, 3].map((rang) => ({ mois: rang * 3, libelle: `T${rang + 1}` }))
  return Array.from({ length: 12 }, (_, mois) => ({ mois, libelle: moisSousColonne(new Date(2000, mois, 1), isPt) }))
}

const PREMIERE_ANNEE_LISIBLE = 2000

/** Faux sans jour, ou d'une année mal tapée (« 0026 ») : aucune période de l'écran ne montrerait cette ligne. */
export function dansUneAnneeProposee(jour: string | null, aujourdhui: Date): boolean {
  const annee = Number(jour?.slice(0, 4))
  return annee >= PREMIERE_ANNEE_LISIBLE && annee <= aujourdhui.getFullYear() + 1
}

/** Années proposées : la précédente, celle-ci, la suivante, celle déjà choisie, et toutes celles qui ont des données. */
export function anneesProposees(jours: readonly (string | null)[], aujourdhui: Date, choisie: number): number[] {
  const cetteAnnee = aujourdhui.getFullYear()
  const annees = jours.filter((jour) => dansUneAnneeProposee(jour, aujourdhui)).map((jour) => Number(jour?.slice(0, 4)))
  return [...new Set([...annees, choisie, cetteAnnee - 1, cetteAnnee, cetteAnnee + 1])].sort((a, b) => a - b)
}

/** « 01/02/2030 » d'un jour enregistré ; vide s'il ne se lit pas. */
export const jourEnMots = (jour: string | null): string => (jour !== null && dateValide(jour) ? jourMoisAnnee(dateDeCle(jour)) : '')

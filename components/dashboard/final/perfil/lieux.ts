import { TEXTES_ZONES } from '@/components/dashboard/reglages-zones'
import type { GenreDeZone, ZonesIntervention } from '@/hooks/dashboard/useZonesIntervention'
import type { Country } from '@/lib/config/companyTypes'
import { PHASE_TEST_COMMUNES_FR, PHASE_TEST_DEPTS_FR, PHASE_TEST_REGIONS_FR, searchCommunes } from '@/lib/geo/fr-geo-data'
import { COMMUNES_PT_PORTO, PT_DISTRITOS, PT_REGIOES, searchCommunesPT } from '@/lib/geo/pt-geo-data'
import { compte } from '../commun/formats'

export const GENRES: readonly GenreDeZone[] = ['regions', 'departments', 'cities']

/** Zones proposées, du pays de la fiche : la zone d'essai du logiciel, pas le pays entier. */
export const REGIONS: Readonly<Record<Country, readonly string[]>> = { FR: PHASE_TEST_REGIONS_FR, PT: PT_REGIOES }
/** Écrits « 13 - Porto » sur la fiche : la recherche des clients compare ce texte. */
export const DEPARTEMENTS: Readonly<Record<Country, readonly string[]>> = {
  FR: PHASE_TEST_DEPTS_FR.map(({ code, nom }) => `${code} - ${nom}`), PT: PT_DISTRITOS.map(({ code, nom }) => `${code} - ${nom}`),
}

export interface Localite {
  nom: string
  parent?: string
}

/** Une fiche garde le nom seul : deux localités homonymes n'y font qu'une. */
const sansHomonymes = (communes: readonly Localite[]): Localite[] => [...new Map(communes.map(({ nom, parent }) => [nom, { nom, parent }])).values()]
export const LOCALITES: Readonly<Record<Country, readonly Localite[]>> = { FR: sansHomonymes(PHASE_TEST_COMMUNES_FR), PT: sansHomonymes(COMMUNES_PT_PORTO) }

const CHERCHER: Readonly<Record<Country, (texte: string, limite: number) => Localite[]>> = {
  FR: (texte, limite) => searchCommunes(texte, limite), PT: (texte, limite) => searchCommunesPT(texte, limite),
}
const simplifier = (texte: string): string => texte.trim().toLowerCase().normalize('NFD').replaceAll(/[\u0300-\u036f]/g, '')

/** La localité tapée, sans ses accents s'ils manquent, ou la seule qui y ressemble. */
export function localiteTapee(texte: string, pays: Country): string | undefined {
  if (!texte.trim()) return undefined
  const exacte = LOCALITES[pays].find(({ nom }) => simplifier(nom) === simplifier(texte))
  if (exacte) return exacte.nom
  const [premiere, ...autres] = sansHomonymes(CHERCHER[pays](texte, 3))
  return autres.length === 0 ? premiere?.nom : undefined
}

/** Le numéro du département reste sur la fiche ; l'écran montre le nom. */
export const nomDeLaZone = (genre: GenreDeZone, zone: string): string => (genre === 'departments' ? zone.replace(/^\w{1,3} - /, '') : zone)

export function motsDesZones(pays: Country, isPt: boolean) {
  const mots = TEXTES_ZONES[pays][isPt ? 'pt' : 'fr']
  return {
    noms: { regions: isPt ? 'Região' : 'Région', departments: mots.departement, cities: isPt ? 'Localidade' : 'Localité' } satisfies Record<GenreDeZone, string>,
    aides: { regions: mots.aideRegion, departments: mots.aideDepartement, cities: mots.aideVille } satisfies Record<GenreDeZone, string>,
    departements: mots.nombreDepartements,
  }
}

export const toutesLesZones = (zones: ZonesIntervention): Array<{ genre: GenreDeZone; zone: string }> =>
  GENRES.flatMap((genre) => zones[genre].map((zone) => ({ genre, zone })))

/** « 1 région, 2 départements, 3 localités ». */
export function resumeDesZones({ regions, departments, cities }: ZonesIntervention, pays: Country, isPt: boolean): string {
  const [un, plusieurs] = motsDesZones(pays, isPt).departements
  return [
    regions.length > 0 && (isPt ? compte(regions.length, 'região', 'regiões', isPt) : compte(regions.length, 'région', 'régions', isPt)),
    departments.length > 0 && compte(departments.length, un, plusieurs, isPt),
    cities.length > 0 && (isPt ? compte(cities.length, 'localidade', 'localidades', isPt) : compte(cities.length, 'localité', 'localités', isPt)),
  ].filter(Boolean).join(', ')
}

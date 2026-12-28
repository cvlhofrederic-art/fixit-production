import { cleDate, joursEntre as joursEntreCles } from '@/lib/agenda/dates'
import { NOMS_JOURS_COURTS, type JourSemaine } from '@/lib/btp/calendrier-obra'

/**
 * Nombres, montants et dates du design final, écrits comme dans la maquette (23/12/2026) : espace fine entre les
 * milliers, virgule, décimales seulement quand il y en a (« 1 234 € », « 1 234,50 € », « 12,5% »). L'écriture est la
 * même en portugais et en français : les formats d'Intl ne la donnent pas (« 1234 € » sans espace en portugais).
 */

/** Espace fine insécable, entre les milliers. */
const ESPACE_FINE = '\u202f'
/** Espace insécable, devant « € » et devant le point de séparation. */
export const INSECABLE = '\u00a0'
/** Séparateur d'une infobulle : « Mai · 2 actifs ». */
export const POINT = `${INSECABLE}· `
/** Donnée absente d'une case ou d'un indicateur : jamais un faux zéro. */
export const ABSENT = '—'
/** Vrai signe moins, celui d'un écart ou d'un montant rendu. */
const MOINS = '\u2212'

/** Le design final écrit l'apostrophe droite ; les textes partagés avec l'écran actuel ont la courbe. */
export const apostropheDroite = (texte: string): string => texte.replaceAll('’', "'")

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')

/** Sépare les milliers d'un nombre entier déjà écrit. */
export function grouperMilliers(entier: string, separateur = ESPACE_FINE): string {
  const groupes: string[] = []
  for (let fin = entier.length; fin > 0; fin -= 3) groupes.unshift(entier.slice(Math.max(0, fin - 3), fin))
  return groupes.join(separateur)
}

/** Nombre arrondi à `decimales` chiffres après la virgule. Une valeur illisible vaut 0, un zéro n'a jamais de signe. */
export function nombre(valeur: number, decimales = 0): string {
  const facteur = 10 ** decimales
  const arrondi = Number.isFinite(valeur) ? Math.round(Math.abs(valeur) * facteur) / facteur : 0
  const [entier = '0', reste] = arrondi.toFixed(decimales).split('.')
  const signe = valeur < 0 && arrondi !== 0 ? '-' : ''
  return signe + grouperMilliers(entier) + (reste ? `,${reste}` : '')
}

/** Montant en euros : « 1 234 € », « 1 234,50 € ». */
export function euros(valeur: number): string {
  const texte = nombre(valeur, 2)
  return `${texte.endsWith(',00') ? texte.slice(0, -3) : texte}${INSECABLE}€`
}

/** Pourcentage à une décimale, sans décimale inutile : « 12,5% », « 12% ». `avantLeSigne` : l'espace d'un document, « 12 % ». */
export function pourcent(valeur: number, avantLeSigne = ''): string {
  const texte = nombre(valeur, 1)
  return `${texte.endsWith(',0') ? texte.slice(0, -2) : texte}${avantLeSigne}%`
}

/** Écart avec son signe et toujours une décimale : « +12,5 », « −3,0 », « 0,0 ». */
export function ecartSigne(ecart: number): string {
  const texte = nombre(Math.abs(ecart), 1)
  if (texte === '0,0') return texte
  return (ecart < 0 ? MOINS : '+') + texte
}

/** Montant précédé de son signe, pour de l'argent reçu ou rendu : « +1 234 € », « −50 € ». */
export const eurosSignes = (valeur: number): string => (valeur < 0 ? MOINS : '+') + euros(Math.abs(valeur))

/** Évolution d'une valeur, en % ; aucune s'il n'y avait rien avant. */
export const evolution = (valeur: number, avant: number): number | null => (avant > 0 ? ((valeur - avant) / avant) * 100 : null)

/** Le mot accordé à un nombre. Zéro prend le singulier en français, le pluriel en portugais. */
export const accorder = (n: number, un: string, plusieurs: string, isPt: boolean): string => (n === 1 || (n === 0 && !isPt) ? un : plusieurs)

/** « 1 chantier », « 3 chantiers ». */
export const compte = (n: number, un: string, plusieurs: string, isPt: boolean): string => `${nombre(n)} ${accorder(n, un, plusieurs, isPt)}`
/** Le même, sans coupure possible entre le nombre et le mot : celui des infobulles. */
export const compteInsecable = (n: number, un: string, plusieurs: string, isPt: boolean): string => `${nombre(n)}${INSECABLE}${accorder(n, un, plusieurs, isPt)}`

/** « 01/02 » */
export const jourMois = (date: Date): string => `${deuxChiffres(date.getDate())}/${deuxChiffres(date.getMonth() + 1)}`
/** « 01/02/2030 » */
export const jourMoisAnnee = (date: Date): string => `${jourMois(date)}/${date.getFullYear()}`

/** Jours du calendrier de `depuis` à `jusque`, négatif si `jusque` est passé (les heures ne comptent pas). */
export const joursEntre = (depuis: Date, jusque: Date): number => joursEntreCles(cleDate(depuis), cleDate(jusque))

/** « aujourd'hui », « hier », « il y a 3 jours ». */
export function ilYA(jours: number, isPt: boolean): string {
  if (jours <= 0) return isPt ? 'hoje' : "aujourd'hui"
  if (jours === 1) return isPt ? 'ontem' : 'hier'
  return isPt ? `há ${jours} dias` : `il y a ${jours} jours`
}

/** Rang du jour dans la semaine, lundi = 0. */
export const rangDansLaSemaine = (date: Date): number => (date.getDay() + 6) % 7

const MOIS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const MOIS_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const MOIS_COURTS_FR = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']
const MOIS_SOUS_COLONNE_FR = ['Janv', 'Fév', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc']
const MOIS_COURTS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

/** Nom du mois, avec sa majuscule : « Juin », « Junho ». */
export const nomDuMois = (date: Date, isPt: boolean): string => (isPt ? MOIS_PT : MOIS_FR)[date.getMonth()] ?? ''
/** Nom du mois dans une phrase : « juin », « junho ». */
export const moisDansUnePhrase = (date: Date, isPt: boolean): string => nomDuMois(date, isPt).toLowerCase()
/** « Juin 2030 », « Junho de 2030 ». */
export const moisEtAnnee = (date: Date, isPt: boolean): string => `${nomDuMois(date, isPt)}${isPt ? ' de ' : ' '}${date.getFullYear()}`
/** Mois abrégé des axes : « Juil. », « Jul ». */
export const moisCourt = (date: Date, isPt: boolean): string => (isPt ? MOIS_COURTS_PT : MOIS_COURTS_FR)[date.getMonth()] ?? ''
/** Mois abrégé sous une colonne : « Juil », « Jul ». */
export const moisSousColonne = (date: Date, isPt: boolean): string => (isPt ? MOIS_COURTS_PT : MOIS_SOUS_COLONNE_FR)[date.getMonth()] ?? ''
/** Jour abrégé des pastilles : « Lun », « Seg ». */
export const jourCourt = (date: Date, isPt: boolean): string => NOMS_JOURS_COURTS[isPt ? 'pt' : 'fr'][(rangDansLaSemaine(date) + 1) as JourSemaine]

/** Nom d'un chantier dans une liste : « Travaux · lieu » se réduit aux travaux, le lieu étant écrit à côté. */
export const nomCourt = (nom: string): string => nom.split(' · ', 1)[0]

/**
 * Pointages d'une société, comptés pour le gérant : présents, heures par jour, par personne et par chantier, sorties à
 * régulariser, coût des heures. Règles pures de l'écran Pointage du design final. Un pointage au nom seul (saisie à la main
 * sans fiche) est rattaché à la personne qui porte ce nom, si elle est seule à le porter.
 */

import { dateValide } from '@/lib/agenda/dates'
import { ajouterJours } from '@/lib/btp/agenda-regles'
import { remarqueDuServeur } from '@/lib/btp/pointages-historique'
import { clePointee, debutPointagesFiables } from '@/lib/btp/rentabilite-obra'

export interface PersonneSuivie {
  id: string
  nom: string
  /** Attendue sur les chantiers : ouvrier ou chef de chantier, fiche active. */
  attendue: boolean
  /** Coût d'une heure ; null : inconnu, pas nul. */
  coutHeure: number | null
}

export type Methode = 'geo_auto' | 'geo_confirme' | 'manuel'

export interface PointageSuivi {
  id: string
  /** La personne : sa fiche, ou à défaut son nom. */
  personne: string
  nom: string
  chantierId: string
  /** Nom du chantier noté par le pointage : il reste quand le chantier est supprimé. */
  chantier: string
  /** AAAA-MM-JJ, vide si la date enregistrée est illisible. */
  date: string
  arrivee: string
  /** Vide : la sortie n'est pas pointée. */
  depart: string
  /** Minutes ; null : inconnue. */
  pause: number | null
  heures: number
  methode: Methode
  notes: string
}

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')
const heureCourte = (valeur: unknown): string => /^\d{2}:\d{2}/.exec(texte(valeur))?.[0] ?? ''
const enMinuscules = (nom: string): string => nom.trim().toLowerCase()
/** Un mode absent ou inconnu est une saisie à la main. */
export const methodeConnue = (mode: unknown): Methode => (mode === 'geo_auto' || mode === 'geo_confirme' ? mode : 'manuel')
const nombreOuNull = (valeur: unknown): number | null => (typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null)

/** Fiche de chaque nom porté par une seule personne : deux homonymes ne se départagent pas. */
function fichesParNom(personnes: readonly PersonneSuivie[]): Map<string, string> {
  const fiches = new Map<string, string>()
  const partages = new Set<string>()
  for (const { id, nom } of personnes) {
    const cle = enMinuscules(nom)
    if (fiches.has(cle)) partages.add(cle)
    fiches.set(cle, id.toLowerCase())
  }
  partages.forEach((cle) => fiches.delete(cle))
  return fiches
}

/** Pointages de useBTPData, sans valeur qui casserait l'écran, du plus récent au plus ancien. */
export function pointagesSuivis(lignes: readonly object[], personnes: readonly PersonneSuivie[]): PointageSuivi[] {
  const fiches = fichesParNom(personnes)
  return (lignes as readonly Record<string, unknown>[]).map((ligne) => {
    const nom = texte(ligne.employe)
    const membreId = texte(ligne.membreId)
    const date = texte(ligne.date).slice(0, 10)
    return {
      id: String(ligne.id), nom, date: dateValide(date) ? date : '',
      personne: (membreId ? undefined : fiches.get(enMinuscules(nom))) ?? clePointee({ membreId, employe: nom }),
      chantierId: texte(ligne.chantierId), chantier: texte(ligne.chantier),
      arrivee: heureCourte(ligne.heureArrivee), depart: heureCourte(ligne.heureDepart),
      pause: nombreOuNull(ligne.pauseMinutes), heures: nombreOuNull(ligne.heuresTravaillees) ?? 0,
      methode: methodeConnue(ligne.mode), notes: texte(ligne.notes),
    }
  }).sort((a, b) => b.date.localeCompare(a.date) || a.nom.localeCompare(b.nom) || a.arrivee.localeCompare(b.arrivee))
}

// ── Périodes ─────────────────────────────────────────────────────────────────

/**
 * Le serveur ne rend que les pointages les plus récents : le jour après lequel ils y sont tous, null si aucun ne manque.
 */
export const complets = (pointages: readonly PointageSuivi[], coupee: boolean): string | null =>
  debutPointagesFiables(pointages.filter(({ date }) => date).map(({ personne, chantierId, date, heures }) => ({ membreId: personne, chantierId, date, heures })), coupee)

/** Tous les pointages sont lus depuis ce jour compris. */
export const periodeLue = (debut: string, depuis: string | null): boolean => depuis === null || debut > depuis

export const entre = (pointages: readonly PointageSuivi[], debut: string, fin: string): PointageSuivi[] =>
  pointages.filter(({ date }) => date >= debut && date <= fin)

/** Heures au centième : une somme de décimales ne montre pas « 7,300000001 h ». */
const auCentieme = (heures: number): number => Math.round(heures * 100) / 100
export const heuresDe = (pointages: readonly PointageSuivi[]): number => auCentieme(pointages.reduce((somme, { heures }) => somme + heures, 0))

/** Dernier jour pointé, aujourd'hui au plus tard : une saisie datée de demain n'est pas une présence. */
export function dernierJourPointe(pointages: readonly PointageSuivi[], aujourdhui: string): string | null {
  return pointages.reduce<string | null>((dernier, { date }) => (date && date <= aujourdhui && (!dernier || date > dernier) ? date : dernier), null)
}

/** Heures de chacun des sept jours, à partir du lundi. */
export const heuresParJour = (pointages: readonly PointageSuivi[], lundi: string): number[] =>
  Array.from({ length: 7 }, (_, rang) => heuresDe(pointages.filter(({ date }) => date === ajouterJours(lundi, rang))))

// ── Personnes ────────────────────────────────────────────────────────────────

function grouper<Cle>(pointages: readonly PointageSuivi[], cleDe: (pointage: PointageSuivi) => Cle): Map<Cle, PointageSuivi[]> {
  const groupes = new Map<Cle, PointageSuivi[]>()
  for (const pointage of pointages) {
    const cle = cleDe(pointage)
    const groupe = groupes.get(cle)
    if (groupe) groupe.push(pointage)
    else groupes.set(cle, [pointage])
  }
  return groupes
}

/** Les pointages d'une personne pour un jour, du premier au dernier. */
export interface JourneeDUnePersonne {
  personne: string
  nom: string
  pointages: PointageSuivi[]
  heures: number
}

/** Une journée par personne, rangée par chantier puis par nom. */
export function journeesDu(pointages: readonly PointageSuivi[], jour: string, nomDuChantier: (pointage: PointageSuivi) => string): JourneeDUnePersonne[] {
  return [...grouper(pointages.filter(({ date }) => date === jour), ({ personne }) => personne)]
    .map(([personne, siens]) => {
      const parHeure = [...siens].sort((a, b) => a.arrivee.localeCompare(b.arrivee))
      return { personne, nom: parHeure[0].nom, pointages: parHeure, heures: heuresDe(parHeure) }
    })
    .sort((a, b) => nomDuChantier(a.pointages[0]).localeCompare(nomDuChantier(b.pointages[0])) || a.nom.localeCompare(b.nom))
}

export interface SemaineDUnePersonne {
  personne: string
  nom: string
  /** Heures du lundi au dimanche. */
  jours: number[]
  total: number
}

export function semaineParPersonne(pointages: readonly PointageSuivi[], lundi: string): SemaineDUnePersonne[] {
  return [...grouper(entre(pointages, lundi, ajouterJours(lundi, 6)), ({ personne }) => personne)]
    .map(([personne, siens]) => ({ personne, nom: siens[0].nom, jours: heuresParJour(siens, lundi), total: heuresDe(siens) }))
    .sort((a, b) => a.nom.localeCompare(b.nom))
}

// ── Chantiers ────────────────────────────────────────────────────────────────

/** Le chantier d'un pointage : sa fiche, ou à défaut le nom noté. */
export const cleDuChantier = ({ chantierId, chantier }: Pick<PointageSuivi, 'chantierId' | 'chantier'>): string => chantierId || `nom:${enMinuscules(chantier)}`

export interface HeuresDUnChantier {
  cle: string
  /** Un de ses pointages, pour le nommer. */
  exemple: PointageSuivi
  pointages: PointageSuivi[]
  heures: number
}

/** Chantiers où des heures sont comptées, le plus gros d'abord. */
export function heuresParChantier(pointages: readonly PointageSuivi[]): HeuresDUnChantier[] {
  return [...grouper(pointages, cleDuChantier)]
    .map(([cle, siens]) => ({ cle, exemple: siens[0], pointages: siens, heures: heuresDe(siens) }))
    .filter(({ heures }) => heures > 0)
    .sort((a, b) => b.heures - a.heures || a.cle.localeCompare(b.cle))
}

/** Les derniers jours pointés, aujourd'hui au plus tard et lus en entier, du plus ancien au plus récent. */
export function derniersJoursPointes(pointages: readonly PointageSuivi[], combien: number, aujourdhui: string, depuis: string | null): string[] {
  const jours = new Set(pointages.map(({ date }) => date).filter((date) => date && date <= aujourdhui && periodeLue(date, depuis)))
  return [...jours].sort((a, b) => a.localeCompare(b)).slice(-combien)
}

export interface CoutDUnChantier extends HeuresDUnChantier {
  /** Heures pointées × coût d'une heure de chacun ; null si aucun coût n'est connu. */
  cout: number | null
  /** Heures de personnes au coût inconnu : le coût ne les compte pas. */
  heuresSansCout: number
}

/** Coût des heures pointées sur chaque chantier, le plus cher d'abord. */
export function coutParChantier(pointages: readonly PointageSuivi[], personnes: readonly PersonneSuivie[]): CoutDUnChantier[] {
  const couts = new Map(personnes.map(({ id, coutHeure }) => [id.toLowerCase(), coutHeure]))
  const coutDe = ({ personne }: PointageSuivi): number | null => couts.get(personne) ?? null
  return heuresParChantier(pointages).map((chantier) => {
    const sansCout = chantier.pointages.filter((pointage) => coutDe(pointage) === null)
    const cout = chantier.pointages.reduce((somme, pointage) => somme + pointage.heures * (coutDe(pointage) ?? 0), 0)
    return { ...chantier, cout: sansCout.length === chantier.pointages.length ? null : cout, heuresSansCout: heuresDe(sansCout) }
  }).sort((a, b) => (b.cout ?? -1) - (a.cout ?? -1) || b.heures - a.heures)
}

// ── État d'un pointage ───────────────────────────────────────────────────────

export type EtatPointage = 'conforme' | 'en_cours' | 'a_regulariser' | 'a_verifier'

/**
 * Sortie oubliée ou doublon : à régulariser, qu'il soit encore ouvert ou déjà refermé sans heures par le serveur. Un
 * pointage sans remarque ni heures n'a pas d'état (null) : le dire conforme serait faux.
 */
export function etatDuPointage({ depart, date, heures, notes }: PointageSuivi, aujourdhui: string): EtatPointage | null {
  const remarque = remarqueDuServeur({ notes })
  if (remarque) return remarque
  // Sans date lisible, rien ne dit si la personne est encore sur place.
  if (!date) return null
  if (!depart) return date < aujourdhui ? 'a_regulariser' : 'en_cours'
  return heures > 0 ? 'conforme' : null
}

export const aRegulariser = (pointages: readonly PointageSuivi[], aujourdhui: string): PointageSuivi[] =>
  pointages.filter((pointage) => etatDuPointage(pointage, aujourdhui) === 'a_regulariser')

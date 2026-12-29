import { dateFrVersIso, dateIsoVersFr, dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'
import { regimeDepuisFondement, type Regime } from '@/lib/administrateur-judiciaire/domain/fondements'

/**
 * Où en est la prorogation d'une mission dont l'échéance approche ou est passée, d'après la date de dépôt au greffe de la
 * requête en prorogation (Mandat.prorogationDemandeeLe). Fonctions pures, textes de l'écran Ordonnances & missions et du
 * dossier du juge.
 *
 * Décision du 08/12/2026, vérification de droit (option C+, groupe g986-prorogation, Q8a à Q8d). Ce n'est pas un avis
 * juridique : lecture des textes et des arrêts relus sur Légifrance le 08/12/2026, à faire confirmer par le référent
 * métier ou un avocat.
 * - Sans ordonnance de prorogation enregistrée, une mission dont la date de fin est passée reste « expirée », même si une
 *   requête a été déposée à temps : elle prend fin à la date fixée par l'ordonnance, sans prorogation ou renouvellement
 *   par le juge (Cass. 3e civ., 14 janv. 2016, n° 14-24.989 ; un autre arrêt publié du même jour existe, d'où le numéro).
 * - Requête déposée au greffe avant le terme : probablement régulière (lecture a contrario de Cass. 3e civ., 21 janv.
 *   2021, n° 19-20.801 ; incertain), ordonnance attendue. Requête déposée après le terme : irrégulière, sanctionnée si un
 *   recours est exercé, d'où « prorogation contestable » (même arrêt : la qualité du requérant s'apprécie au dépôt de la
 *   requête au greffe). C'est la date de dépôt qui compte, pas la date de rédaction.
 * - Sans requête datée, l'administrateur dont la mission est expirée ne peut plus demander lui-même la prorogation sans
 *   risque (même arrêt de 2021). Suite selon le régime (lecture) : art. 47, nouvelle désignation par le juge à la demande
 *   de tout intéressé ; art. 29-1, saisine du juge par une autre personne habilitée, ou d'office (L. 1965 art. 29-1, I,
 *   al. 3 ; D. 1967 art. 62-11, IV) ; art. 46 ou régime non reconnu : suite à faire confirmer (le texte ne dit pas qui
 *   peut demander la prorogation).
 * - Jour même de l'échéance : non tranché (cela dépend de la formule du juge, « au » ou « jusqu'au »). Règle provisoire
 *   de l'application, gardée telle quelle et à revoir après l'avis d'un avocat ou du greffe : la mission est expirée à
 *   partir du lendemain de l'échéance (joursAvantDateFr < 0), et une requête déposée le jour de l'échéance est classée
 *   avec les requêtes déposées avant le terme. Ce classement n'est pas une lecture du droit.
 * - Non traités ici (à faire confirmer avant tout code) : effet rétroactif d'une prorogation rendue après le terme
 *   (incertain), saisie de l'ordonnance de prorogation, fin de la mission par l'acceptation du syndic élu.
 */

/** Arrêt qui fixe la fin de la mission à la date prévue par l'ordonnance. */
export const ARRET_FIN_DE_MISSION = 'Cass. 3e civ., 14 janv. 2016, n° 14-24.989'

/** Arrêt qui apprécie la qualité du requérant au dépôt de la requête au greffe. */
export const ARRET_REQUETE_APRES_TERME = 'Cass. 3e civ., 21 janv. 2021, n° 19-20.801'

/** Règle rappelée en tête de l'alerte « Mission expirée » (phrase complète). */
export const FIN_DE_MISSION_SANS_PROROGATION = `La mission cesse à la date fixée par l'ordonnance, sans prorogation ou renouvellement par le juge (${ARRET_FIN_DE_MISSION}).`

/** Champs lus d'une copropriété affichée : dates en Date (base) ou « JJ/MM/AAAA » (écran, démonstration). */
export interface VueProrogation {
  echeance?: Date | string | null
  /** Date de dépôt au greffe de la requête en prorogation ; absente, null ou illisible : aucune requête datée. */
  prorogationDemandeeLe?: Date | string | null
  fondement?: string | null
}

export type SituationProrogation =
  /**
   * Requête déposée au greffe au plus tard le jour de l'échéance (jour même : règle provisoire, voir l'en-tête) ; date
   * « JJ/MM/AAAA ».
   */
  | { cas: 'requete_avant_terme'; deposeeLe: string }
  /** Requête déposée au greffe après l'échéance ; date « JJ/MM/AAAA ». */
  | { cas: 'requete_apres_terme'; deposeeLe: string }
  /** Aucune requête datée : la suite dépend du régime (null : régime non reconnu). */
  | { cas: 'sans_requete'; regime: Regime | null }

const versIso = (valeur: Date | string | null | undefined): string | null =>
  typeof valeur === 'string' ? dateFrVersIso(valeur) : dateVersIso(valeur ?? null)

/**
 * Situation de la requête en prorogation. Requête datée le jour de l'échéance : avant le terme (règle provisoire de
 * l'application, point non tranché : voir l'en-tête). Échéance illisible : la requête datée ne peut pas être comparée,
 * elle est tenue pour déposée avant le terme.
 */
export function situationProrogation(vue: VueProrogation): SituationProrogation {
  const deposeeLe = versIso(vue.prorogationDemandeeLe)
  if (deposeeLe === null) return { cas: 'sans_requete', regime: regimeDepuisFondement(vue.fondement) }
  const echeance = versIso(vue.echeance)
  return echeance !== null && deposeeLe > echeance
    ? { cas: 'requete_apres_terme', deposeeLe: dateIsoVersFr(deposeeLe) }
    : { cas: 'requete_avant_terme', deposeeLe: dateIsoVersFr(deposeeLe) }
}

/** Sans requête datée : ce que l'administrateur ne peut plus faire lui-même, puis la voie selon le régime. */
const SUITE_SANS_REQUETE: Readonly<Record<Regime, string>> = {
  ap47: `aucune requête datée ; l'administrateur ne peut plus demander lui-même la prorogation sans risque (${ARRET_REQUETE_APRES_TERME}) : nouvelle désignation par le juge, à la demande de tout intéressé (D. 1967 art. 47)`,
  ap291: `aucune requête datée ; l'administrateur ne peut plus demander lui-même la prorogation sans risque (${ARRET_REQUETE_APRES_TERME}) : saisine du juge par une autre personne habilitée, ou d'office (L. 1965 art. 29-1, I, al. 3 ; D. 1967 art. 62-11, IV)`,
  sj: 'aucune requête datée ; suite à faire confirmer',
}

/** Art. 46 ou régime non reconnu : le texte ne dit pas qui peut demander la prorogation. */
const SUITE_SANS_REQUETE_A_CONFIRMER = SUITE_SANS_REQUETE.sj

/** Suite d'une mission (expirée ou non) dont la requête est datée, ou d'une mission expirée sans requête ; en minuscule. */
export function suiteMissionExpiree(situation: SituationProrogation): string {
  switch (situation.cas) {
    case 'requete_avant_terme':
      return `requête en prorogation déposée au greffe le ${situation.deposeeLe}, ordonnance attendue`
    case 'requete_apres_terme':
      return `requête déposée après le terme : prorogation contestable (dépôt au greffe le ${situation.deposeeLe})`
    case 'sans_requete':
      return situation.regime ? SUITE_SANS_REQUETE[situation.regime] : SUITE_SANS_REQUETE_A_CONFIRMER
  }
}

/**
 * Étiquette de la tuile « Missions expirées » pour une mission. Sans requête datée : les mots du début de l'alerte,
 * « aucune requête datée », au lieu de « prorogation à demander » (réponses du référent métier du 14/12/2026, #986 · d1 A).
 */
function etiquetteMissionExpiree(situation: SituationProrogation): string {
  switch (situation.cas) {
    case 'requete_avant_terme':
      return `prorogation demandée le ${situation.deposeeLe}, ordonnance attendue`
    case 'requete_apres_terme':
      return 'requête déposée après le terme : prorogation contestable'
    case 'sans_requete':
      return 'aucune requête datée'
  }
}

/** Étiquette de la tuile : une par situation des missions expirées, sans doublon, dans leur ordre ; null sans mission. */
export function etiquetteTuileMissionsExpirees(situations: readonly SituationProrogation[]): string | null {
  return situations.length ? Array.from(new Set(situations.map(etiquetteMissionExpiree))).join(' · ') : null
}

/** Ventilation du compte des missions expirées : « dont N avec requête déposée avant le terme » ; null si aucune. */
export function ventilationMissionsExpirees(situations: readonly SituationProrogation[]): string | null {
  const avantLeTerme = situations.filter((situation) => situation.cas === 'requete_avant_terme').length
  return avantLeTerme ? `dont ${avantLeTerme} avec requête déposée avant le terme` : null
}

const majusculeInitiale = (texte: string): string => texte.charAt(0).toUpperCase() + texte.slice(1)

/**
 * Texte de l'alerte « Mission expirée » : la règle de fin de mission, puis la suite de chaque mission (nommée s'il y en a
 * plusieurs).
 */
export function texteAlerteMissionsExpirees(missions: readonly { nom: string; situation: SituationProrogation }[]): string {
  const suites =
    missions.length === 1
      ? [`${majusculeInitiale(suiteMissionExpiree(missions[0].situation))}.`]
      : missions.map(({ nom, situation }) => `${nom} : ${suiteMissionExpiree(situation)}.`)
  return [FIN_DE_MISSION_SANS_PROROGATION, ...suites].join(' ')
}

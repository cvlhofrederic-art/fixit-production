import {
  dateFrVersIso,
  dateIsoVersFr,
  dateVersIso,
  decomposerDateIso,
  messagePlausibilite,
  plausibiliteDate,
} from '@/lib/administrateur-judiciaire/domain/dates'

/**
 * Saisie, sur un mandat déjà enregistré, de la date de la demande de prorogation (Mandat.prorogationDemandeeLe) et de
 * l'état de la notification de l'ordonnance (Mandat.notifOrdonnance). Fonctions pures ; le jour de référence est passé
 * par l'appelant (AAAA-MM-JJ).
 *
 * Décision du 02/12/2026 (#927 · 5, réponse A du référent métier) : hors démonstration, seule la pastille « Fin de mission
 * proche » pouvait s'afficher, faute d'écran pour dater une demande de prorogation ou faire avancer la notification
 * (toujours « À notifier » depuis la création). Les deux champs se saisissent là où le mandat se modifie déjà (écran
 * Copropriétés, « Modifier ») ; l'enregistrement passe par le repository, donc par le journal d'activité.
 * Garde-fous (🔵 choix de VitFix, à montrer au référent métier) : une date illisible est refusée ; une date postérieure au
 * jour de l'application aussi (une demande se date du jour de son dépôt, au plus tard aujourd'hui), comme une année
 * improbable (faute de frappe). Une date vide retire la demande.
 * Conséquence directe : une demande datée (date lisible, quel que soit le statut du mandat) masquait le bouton « Demander
 * la prorogation » de l'écran Ordonnances & missions, pour tous les mandats (dateDemandeProrogationFr). Réponses du
 * référent métier du 14/12/2026 (#986 · d1 A) : le bouton est retiré de l'écran, avec ou sans demande datée.
 * Décision du 08/12/2026, vérification de droit (option C+) : la date saisie est celle du DÉPÔT AU GREFFE de la requête en
 * prorogation (c'est elle qui compte, pas la date de rédaction : Cass. 3e civ., 21 janv. 2021, n° 19-20.801) ; même donnée,
 * libellé « Requête en prorogation déposée au greffe le ». Elle est vidée quand la date de fin de mission enregistrée
 * change (viderDepotSiEcheanceChange). Lecture de la situation : domain/prorogation-mission.ts.
 */

/** États de la notification de l'ordonnance écrits par l'application : création « À notifier », puis « En cours », « Effectuée ». */
export const ETATS_NOTIFICATION_ORDONNANCE = ['À notifier', 'En cours', 'Effectuée'] as const

const estEtatConnu = (valeur: string): boolean => (ETATS_NOTIFICATION_ORDONNANCE as readonly string[]).includes(valeur)

/**
 * Options du choix de l'état de la notification : les trois états de l'application, puis la valeur enregistrée si elle
 * n'en est pas une (valeur libre en base), pour qu'un enregistrement ne la remplace pas sans qu'on l'ait choisi.
 */
export function optionsEtatNotificationOrdonnance(enregistre: string | null | undefined): string[] {
  return enregistre && !estEtatConnu(enregistre) ? [...ETATS_NOTIFICATION_ORDONNANCE, enregistre] : [...ETATS_NOTIFICATION_ORDONNANCE]
}

/** État choisi, s'il fait partie des options du mandat (optionsEtatNotificationOrdonnance) ; refusé sinon. */
export function lireEtatNotificationOrdonnance(saisie: string, enregistre: string | null | undefined): string {
  if (saisie === (enregistre ?? '') || optionsEtatNotificationOrdonnance(enregistre).includes(saisie)) return saisie
  throw new Error(
    `État de la notification de l'ordonnance inconnu (« ${saisie} ») : ${ETATS_NOTIFICATION_ORDONNANCE.slice(0, -1).join(', ')} ou ${ETATS_NOTIFICATION_ORDONNANCE.at(-1)} attendu.`,
  )
}

/**
 * Date saisie « JJ/MM/AAAA » → Date locale (minuit, comme les autres dates du mandat) ; vide → null (aucune demande).
 * Refusée : date illisible, postérieure à `aujourdhui`, ou d'une année improbable.
 */
export function lireDateDemandeProrogation(saisie: string, aujourdhui: string): Date | null {
  const texte = saisie.trim()
  if (!texte) return null
  const iso = dateFrVersIso(texte)
  if (!iso)
    throw new Error(`Date de la demande de prorogation illisible (« ${texte} ») : JJ/MM/AAAA attendu, ou rien s'il n'y a pas de demande.`)
  const anomalie = plausibiliteDate(iso, aujourdhui, { futurAdmis: false })
  if (anomalie) throw new Error(messagePlausibilite('Demande de prorogation datée', iso, anomalie))
  const { a, m, j } = decomposerDateIso(iso)
  return new Date(a, m - 1, j)
}

/** Champs du mandat lus et écrits par viderDepotSiEcheanceChange. */
interface EcheanceEtDepotRequete {
  echeance?: Date | null
  prorogationDemandeeLe?: Date | null
}

/**
 * Décision du 08/12/2026, vérification de droit : la date de dépôt au greffe vaut pour la requête qui visait l'échéance
 * enregistrée. Quand une modification du mandat change la date de fin de mission (nouvelle échéance, après une ordonnance),
 * la date de dépôt est vidée (null), même si la modification en porte une : la requête suivante se saisit à part. Même
 * jour, échéance absente de la modification, ou aucune date de dépôt en jeu : modification inchangée. Appliquée à chaque
 * modification du mandat (db/repositories.ts, repoMandats), là où la fin de mission serait modifiée.
 */
export function viderDepotSiEcheanceChange<M extends EcheanceEtDepotRequete>(avant: EcheanceEtDepotRequete, modification: M): M {
  if (modification.echeance === undefined) return modification
  if (dateVersIso(modification.echeance) === dateVersIso(avant.echeance ?? null)) return modification
  if (!avant.prorogationDemandeeLe && !modification.prorogationDemandeeLe) return modification
  return { ...modification, prorogationDemandeeLe: null }
}

/**
 * Date « JJ/MM/AAAA » de la demande de prorogation d'une copropriété affichée (Date de la base ou texte de la
 * démonstration) ; null s'il n'y en a pas ou si elle est illisible.
 */
export function dateDemandeProrogationFr(vue: { prorogationDemandeeLe?: Date | string | null }): string | null {
  const valeur = vue.prorogationDemandeeLe
  const iso = typeof valeur === 'string' ? dateFrVersIso(valeur) : dateVersIso(valeur ?? null)
  return iso ? dateIsoVersFr(iso) : null
}

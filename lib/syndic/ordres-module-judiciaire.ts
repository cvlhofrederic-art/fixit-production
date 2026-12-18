/**
 * Ordres de service du module judiciaire, écartés de l'espace Syndic (décision du 18/12/2026).
 *
 * Un ordre envoyé par le module est une ligne de syndic_missions marquée par demandeur_role, et ses messages de
 * conversation portent metadata.origine. Les lecteurs de l'espace Syndic (listes, assistant, Canal, portail
 * copropriétaire, sauvegarde) écartent ces lignes avec les filtres ci-dessous.
 *
 * C'est un cloisonnement par finalité, pas par personne : les mêmes comptes lisent ces ordres par la route du module.
 *
 * Fichier sans dépendance (ni serveur, ni navigateur, ni lib/administrateur-judiciaire).
 */

/** Valeur de syndic_missions.demandeur_role et de metadata.origine pour un ordre du module judiciaire. */
export const MARQUE_ORDRE_JUDICIAIRE = 'administrateur_judiciaire' as const

/**
 * Argument de .or() sur syndic_missions : toutes les missions sauf les ordres du module. Constante sans interpolation.
 * Un .neq seul perdrait les lignes sans rôle de demandeur (NULL), d'où la première condition.
 */
export const FILTRE_MISSIONS_HORS_MODULE = 'demandeur_role.is.null,demandeur_role.neq.administrateur_judiciaire'

/** Argument de .or() sur conversation_messages : tous les messages sauf ceux que le module a écrits. Même règle. */
export const FILTRE_MESSAGES_HORS_MODULE = 'metadata->>origine.is.null,metadata->>origine.neq.administrateur_judiciaire'

/** Vrai si la valeur, sans espaces de bord et en minuscules, est la marque : elle est réservée au module en écriture. */
export function estMarqueReservee(valeur: unknown): boolean {
  return typeof valeur === 'string' && valeur.trim().toLowerCase() === MARQUE_ORDRE_JUDICIAIRE
}

/** Vrai si la mission est un ordre du module (égalité exacte, pour un filtrage après lecture). */
export function estMissionDuModule(mission: { demandeur_role?: string | null }): boolean {
  return mission.demandeur_role === MARQUE_ORDRE_JUDICIAIRE
}

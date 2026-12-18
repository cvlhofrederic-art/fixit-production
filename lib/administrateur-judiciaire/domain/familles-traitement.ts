import { FAMILLE_TRAITEMENT } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Familles de pièce du journal des traitements : celles du référentiel relevé dans Gestéam (FAMILLE_TRAITEMENT, liste
 * observée, jamais modifiée ici : le fichier du référentiel est généré depuis le relevé) et celles que VitFix ajoute.
 * Module sans autre dépendance que le référentiel : traitements.ts et verrou-saisie.ts le lisent tous les deux.
 *
 * Décision du 30/11/2026 (page de validation de la réimputation des encaissements, question 12, recommandation acceptée
 * par le référent métier, ajout au référentiel compris) : l'annulation d'une pièce d'encaissement pour erreur de saisie a
 * sa propre famille, distincte du rejet de la banque (« Annulation d'encaissement »), pour que le journal les distingue :
 * le rejet de la banque correspond à un débit du relevé, l'erreur de saisie à aucun mouvement de banque.
 * 🔵 Le libellé de la famille est une proposition (aucune famille de ce nom n'existe dans Gestéam) : à confirmer par le
 * référent métier.
 */
export const FAMILLE_ANNULATION_ERREUR_DE_SAISIE = "Annulation d'encaissement pour erreur de saisie"

/** Familles propres à VitFix, absentes du référentiel relevé dans Gestéam. */
export const FAMILLES_TRAITEMENT_VITFIX = [FAMILLE_ANNULATION_ERREUR_DE_SAISIE] as const

/** Famille de traitement : une valeur de FAMILLE_TRAITEMENT (tous blocs confondus), ou une famille propre à VitFix. */
export type FamilleTraitement = (typeof FAMILLE_TRAITEMENT)[keyof typeof FAMILLE_TRAITEMENT][number] | (typeof FAMILLES_TRAITEMENT_VITFIX)[number]

/** Toutes les familles connues : celles du référentiel et celles de VitFix. */
export const FAMILLES_TRAITEMENT_CONNUES: ReadonlySet<string> = new Set<string>([...Object.values(FAMILLE_TRAITEMENT).flat(), ...FAMILLES_TRAITEMENT_VITFIX])

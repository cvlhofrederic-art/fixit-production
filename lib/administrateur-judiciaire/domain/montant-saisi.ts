import { parserMontant } from '@/lib/administrateur-judiciaire/domain/import/csv'

/**
 * Montants tapés à la main dans les champs du module : règle du point des milliers, commune à tous ces champs.
 *
 * Règle du champ du plafond d'emploi du fonds de travaux (décision du 02/12/2026, #928 · 4 A, PR #988), étendue aux
 * autres champs de montant tapés à la main (réponses du référent métier du 09/12/2026, #988 · c5, choix A : « les champs
 * de montant tapés à la main refusent « 1.500 », comme le champ du plafond, avec leur message habituel de montant
 * illisible ») : le solde d'ouverture d'un compte (domain/solde-ouverture-compte.ts), le solde banque d'un nouvel arrêté
 * (tresorerie/arretes-vue.ts), « Indemnité immédiate » et « Indemnité différée » de la fiche sinistre
 * (domain/fiche-sinistre.ts). Chaque champ garde son message de montant illisible.
 * Les relevés et listes importés en CSV ne sont pas visés : ils lisent toujours par parserMontant (domain/import/csv.ts).
 */

/**
 * Point suivi d'exactement trois chiffres, sans virgule (« 1.500 », « 12.000 € ») : séparateur des milliers à la
 * française ou décimale ? parserMontant le lirait comme une décimale (1,50 € au lieu de 1 500 €) ; la saisie est donc
 * refusée. Avec une virgule (« 1.500,00 »), le point est forcément celui des milliers.
 */
export const pointAmbigu = (texte: string): boolean => !texte.includes(',') && /\.\d{3}(?!\d)/.test(texte)

/**
 * Montant tapé à la main en euros → euros, lu comme parserMontant ; null s'il est vide, illisible ou si son point est
 * ambigu (pointAmbigu).
 */
export const parserMontantSaisi = (texte: string): number | null => (pointAmbigu(texte) ? null : parserMontant(texte))

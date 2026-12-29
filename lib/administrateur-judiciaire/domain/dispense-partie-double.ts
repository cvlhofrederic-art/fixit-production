/**
 * Petites copropriétés et comptabilité en partie double : la mention à afficher, rien d'autre. Sans écran ni table.
 *
 * 🟢 Lu sur Légifrance le 02/12/2026 (loi n° 65-557 du 10 juillet 1965, articles créés par l'ordonnance n° 2019-1101 du
 * 30 octobre 2019, art. 34, en vigueur depuis le 1er juin 2020) :
 * - art. 41-8 : la section s'applique « lorsque le syndicat des copropriétaires comporte au plus cinq lots à usage de
 *   logements, de bureaux ou de commerces, ou lorsque le budget prévisionnel moyen du syndicat des copropriétaires sur
 *   une période de trois exercices consécutifs est inférieur à 15 000 € » ;
 * - art. 41-10 : « Par dérogation à l'article 14-3, le syndicat n'est pas tenu à une comptabilité en partie double ; ses
 *   engagements peuvent être constatés en fin d'exercice. »
 * 🔵 Déduit : « n'est pas tenu » dispense de la partie double sans l'interdire ; la tenir reste permis.
 *
 * Décision du 30/11/2026 (questions produit, F113) : VitFix n'a pas de mode sans partie double et tient toujours la
 * partie double (traitements.creerTraitement refuse une écriture déséquilibrée). Pour une copropriété qui remplit les
 * conditions de l'art. 41-8, l'écran affiche seulement MENTION_DISPENSE_PARTIE_DOUBLE. Aucun écran ne l'affiche
 * aujourd'hui ; le contrôle des conditions de l'art. 41-8 (nombre de lots, budget moyen sur trois exercices) n'est pas
 * codé : à brancher avec l'écran. Ce n'est pas un avis juridique ni un avis comptable.
 */

/** Mention affichée pour une copropriété qui remplit les conditions de l'art. 41-8 : la dispense existe, VitFix ne s'en sert pas. */
export const MENTION_DISPENSE_PARTIE_DOUBLE = 'dispense possible (art. 41-10), non utilisée'

export const FONDEMENT_DISPENSE_PARTIE_DOUBLE = 'L. 1965 art. 41-8 et 41-10'

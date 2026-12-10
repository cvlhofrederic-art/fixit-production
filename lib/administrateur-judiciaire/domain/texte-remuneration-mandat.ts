import type { Regime } from '@/lib/administrateur-judiciaire/domain/fondements'

/**
 * Texte qui fixe la rémunération du cabinet, selon le régime du mandat, tel que le citent les actes (requête et rapports
 * au juge, état de frais) et le plan d'un nouveau mandat. Chaînes pures, sans écran ni table.
 *
 * Décisions : J67, R1 (décision du 17/11/2026) et J73 (décision du 18/11/2026). Reste « après la PR #741 » : les actes
 * citaient encore « la procédure de taxation (CPC art. 704 et s.) » pour les mandats hors art. 29-1. Revu par la
 * décision du 08/12/2026, vérification de droit (textes et arrêts relus sur Légifrance le 08/12/2026) : hypothèse du
 * cabinet inscrit écrite, appuis jurisprudentiels corrigés, art. 61-1-5 cité dans la demande et le plan sous
 * l'art. 29-1, réserve ajoutée au signalement du régime non reconnu.
 *
 * Le droit, relu sur Légifrance le 01/12/2026 (versions en vigueur à cette date), puis le 08/12/2026 :
 * - 🟢 C. com. art. R. 814-27 (en vigueur depuis le 25/05/2008, décret n° 2008-484, art. 22) : « La rémunération des
 *   administrateurs judiciaires au titre des mandats qui leur sont confiés en matière civile est fixée sur justification
 *   de l'accomplissement de leur mission par le président de la juridiction les ayant désignés. » (al. 1) ; « Cette
 *   décision est susceptible de recours selon les règles des articles 714 à 718 du code de procédure civile. » (al. 2) ;
 *   provision possible : art. R. 814-28 (en vigueur depuis le 27/03/2007) ;
 * - 🟢 CPC art. 704 à 713 : vérification des dépens par le greffier, certificat de vérification, ordonnance de taxe ;
 *   art. 714 à 718 : recours devant le premier président de la cour d'appel, dans le mois, délai et recours suspensifs
 *   (art. 714, en vigueur depuis le 01/01/1976) ; art. 719 (en vigueur depuis le 01/10/1984) : les demandes relatives aux
 *   frais, émoluments et débours hors dépens des auxiliaires de justice suivent les art. 704 à 718 ;
 * - 🟢 Cass. 2e civ., 3 mars 2016, n° 15-12.129 (publié au Bulletin) : « en l'absence de disposition réglementaire
 *   prévoyant un tarif », la vérification préalable par le greffier ne s'applique pas à la rémunération de
 *   l'administrateur provisoire d'un syndicat de copropriétaires. Cet arrêt n'écarte que cette vérification ;
 * - 🟢 Cass. 2e civ., 12 janv. 2017, n° 16-12.536 (publié au Bulletin ; hors copropriété) : pour un mandat en matière
 *   civile confié à un administrateur judiciaire, le président n'est pas tenu de procéder selon la procédure de taxe ;
 *   il statue selon les art. 720 et 721 du CPC et seul le premier président connaît du recours. C'est l'appui principal
 *   de la citation « R. 814-27, recours des art. 714 à 718 », et non des art. 704 et suivants ;
 * - 🟢 Cass. 2e civ., 28 mars 2019, n° 18-14.364 (publié au Bulletin ; administrateur provisoire d'une indivision) :
 *   pour un mandat sans tarif (CPC art. 720), le juge statue sur les seuls critères de l'art. 721, pas d'après un
 *   barème indicatif ; le barème de l'arrêté du 8 octobre 2015 reste celui de l'art. 29-1 et du mandataire ad hoc
 *   (précision de la vérification de droit du 10/12/2026, arrêt relu sur Légifrance) ;
 * - 🟢 L. 1965 art. 29-1, II (en vigueur depuis le 11/04/2024) : « Les modalités de rémunération de l'administrateur
 *   provisoire sont fixées par décret. » ; D. 1967 art. 61-1-5 (en vigueur depuis le 01/01/2020) : tarif par arrêté
 *   (arrêté du 8 octobre 2015), acomptes annuels fixés par le président, rémunération arrêtée par lui à l'issue de la
 *   mission, recours des art. 714 à 718 du CPC ; il vise l'administrateur provisoire de l'art. 29-1 sans distinguer
 *   inscrit et non inscrit. La demande au juge, l'état de frais et le plan le citent (décision du 08/12/2026) ;
 * - 🟢 D. 1967 art. 61-1-4 (en vigueur depuis le 01/01/2020) : mandataire ad hoc des art. 29-1 A à 29-1 C de la loi,
 *   rémunération arrêtée par le président en fin de mission, même recours ;
 * - 🟢 D. 1967 art. 46, 47 et 49 (versions du 01/01/2020 et du 04/07/2020) : aucun ne parle de rémunération.
 * 🔵 Lectures (non dites par un texte) :
 * - hypothèse retenue pour les art. 46 et 47 (décision du 08/12/2026, écrite ici, sans réglage) : cabinet inscrit sur
 *   la liste des administrateurs judiciaires. R. 814-27 ne vise que les administrateurs judiciaires : hors de cette
 *   hypothèse, il ne s'applique pas par sa lettre (cas non traité ici) ;
 * - l'administration judiciaire d'une copropriété (art. 46 et 47) est une mission « en matière civile » au sens de
 *   R. 814-27 (déduction déjà retenue par J67, R1) ; appui : l'arrêt du 12 janv. 2017, qui pose la règle pour tout
 *   mandat en matière civile confié à un administrateur judiciaire. Les arrêts de 2014 (Cass. 3e civ., 7 mai 2014,
 *   n° 13-10.943 : désignation sous l'art. 29-1, avant le tarif de 2015) et de 2016 (fondement de la désignation non
 *   dit) ne prouvent pas l'application de R. 814-27 aux art. 46 et 47 : ce texte n'y apparaît que dans l'ordonnance
 *   attaquée ;
 * - administrateur ad hoc de l'art. 49 : R. 814-27 si la personne désignée est administrateur judiciaire, comme pour les
 *   art. 46 et 47 (aucun arrêt relu ne le dit pour ce cas) ; le signalement porte cette réserve ;
 * - régime non reconnu (fondement vide, mandat ad hoc, que fondements.ts ne distingue pas entre l'administrateur ad hoc
 *   de l'art. 49 et le mandataire ad hoc des art. 29-1 A à 29-1 C, ou mandat conventionnel) : aucun texte n'est affirmé
 *   dans un acte destiné au juge ; un marqueur « à compléter » et un signalement le remplacent.
 * Ce n'est pas un avis juridique. France seulement.
 */

/** Marqueur d'un acte dont le régime n'est pas reconnu : le rédacteur choisit le texte d'après le fondement du mandat. */
export const TEXTE_REMUNERATION_A_COMPLETER = 'texte qui fixe la rémunération, selon le fondement du mandat'

/** Signalement joint à l'acte quand le régime n'est pas reconnu (J67, R1 ; réserve de la décision du 08/12/2026). */
export const SIGNALEMENT_REMUNERATION_REGIME_NON_RECONNU =
  'Rémunération : régime du mandat non reconnu, texte à compléter. Administrateur ad hoc (D. 1967 art. 49) : C. com. R. 814-27 si la personne désignée est administrateur judiciaire ; mandataire ad hoc (L. 1965 art. 29-1 A à 29-1 C) : D. 1967 art. 61-1-4 ; dans les deux cas, recours des art. 714 à 718 du code de procédure civile.'

/**
 * Suite de « conformément à » dans la demande de fixation de la rémunération (requête, rapports) ; null : régime non
 * reconnu, l'acte porte un marqueur à compléter.
 */
export function texteRemunerationDansLaDemande(regime: Regime | null): string | null {
  if (regime === null) return null
  return regime === 'ap291'
    ? "l'article 29-1, II de la loi du 10 juillet 1965, à l'article 61-1-5 du décret du 17 mars 1967 et à l'arrêté du 8 octobre 2015"
    : "l'article R. 814-27 du code de commerce (recours : articles 714 à 718 du code de procédure civile)"
}

/** Ligne entre parenthèses sous le titre de l'état de frais ; null : régime non reconnu, marqueur à compléter. */
export function texteRemunerationDeLEtatDeFrais(regime: Regime | null): string | null {
  if (regime === null) return null
  return regime === 'ap291'
    ? 'Décret du 17 mars 1967, art. 61-1-5 · arrêté du 8 octobre 2015 · rémunération arrêtée par le président du tribunal judiciaire · recours : code de procédure civile, art. 714 à 718'
    : 'Code de commerce, art. R. 814-27 · rémunération fixée par le président de la juridiction qui a désigné le cabinet · recours : code de procédure civile, art. 714 à 718'
}

/** Base de la tâche « état de frais » du plan d'un mandat hors art. 29-1 (syndic de l'art. 46, administrateur de l'art. 47). */
export const BASE_ETAT_DE_FRAIS_HORS_ART_29_1 = 'C. com. R. 814-27 · recours : CPC art. 714 à 718'

/** Base de la tâche « état de frais » du plan d'un mandat de l'art. 29-1 (décision du 08/12/2026, vérification de droit). */
export const BASE_ETAT_DE_FRAIS_ART_29_1 = 'L. 1965 art. 29-1 II · D. 1967 art. 61-1-5 · arrêté du 8 octobre 2015 · recours : CPC art. 714 à 718'

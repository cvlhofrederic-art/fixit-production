import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { NatureMutation, Position } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { ETAPES_RECOUVREMENT, type StatutRecouvrement } from '@/lib/administrateur-judiciaire/domain/recouvrement'

/**
 * Avertissements d'une réimputation (décision du 30/11/2026, page de validation de la réimputation des encaissements,
 * #829, question 17, recommandation acceptée par le référent métier : « Réimputation après un état daté, une vente ou un
 * recouvrement : avertir ou bloquer ? » ; réponse : « Un avertissement tracé, avec l'écran »). Fonction pure, dates ISO,
 * sans écran ni base : db/encaissements.ts lit les faits, garde les avertissements sur l'entrée d'historique de chaque
 * encaissement réimputé (ReimputationEcrite.avertissements, donc aussi dans l'entrée « update » du journal d'activité) et
 * l'aperçu les rend avant toute écriture. Rien n'est bloqué.
 *
 * Ce que VitFix sait et signale, pour un compte réimputé, à partir de la date de l'encaissement en cause (paiement saisi
 * en retard, encaissement rejeté par la banque, pièce annulée pour erreur de saisie : la plus ancienne date dont
 * l'imputation change) :
 * - changement de propriétaire : une position du compte sortie ce jour-là ou après (dateSortie), ou entrée ce jour-là ou
 *   après par une mutation (natureMutation connue, muterLot). Une position d'origine ou reprise d'une ancienne fiche
 *   (nature inconnue) n'est pas une mutation : sa date d'entrée n'est pas celle d'une vente ;
 * - dossier de recouvrement ouvert (étape autre que « Soldé »), quelle que soit sa date. Seule source enregistrée : les
 *   dossiers de l'ancienne fiche que le compte reprend (table `impayes`) ; le recouvrement passera aux comptes D2 plus tard
 *   (réponse du référent métier du 22/11/2026, point ap-06).
 * Non signalés : l'état daté et l'opposition du syndic au versement du prix de vente (loi n° 65-557 du 10/07/1965, art.
 * 20, I, version en vigueur depuis le 11/04/2024, lue sur Légifrance le 16/12/2026 : elle « énonce le montant et les
 * causes de la créance »). Ni l'un ni l'autre n'est enregistré dans VitFix ; ils ne sont pas devinés ici (questions
 * posées au référent métier avec l'écran).
 *
 * À VALIDER par le référent métier (choix faits en codant, solution prudente) : le point de départ (date de
 * l'encaissement en cause, bornes comprises) ; une mutation postérieure à toute la période compte aussi, l'état daté qui
 * l'a précédée ayant pu lire l'imputation d'avant ; un dossier ouvert compte quelle que soit sa date, à toute étape autre
 * que « Soldé », relance amiable comprise ; choix par défaut enc-28 B (décision du 17/12/2026 du responsable du projet, à
 * confirmer) : un statut vide ou d'une étape inconnue de la table `impayes` est signalé « Statut illisible », et non
 * « Relance amiable » (recouvrement.lireStatutRecouvrement, qui sert aussi aux appels de fonds, n'est pas modifié : le
 * dossier lu porte `illisible`) ; la confirmation de l'avertissement avant l'écriture : db/encaissements.ts, choix par
 * défaut enc-24 B ; les libellés. Aucun texte n'interdit la réimputation dans ces cas (en-tête
 * de db/encaissements.ts, question 17 : 🔴 non établi) ; aucune règle de droit nouvelle n'est posée ici. Ce n'est ni un
 * avis juridique ni un avis comptable.
 */

export type TypeAvertissementReimputation = 'changement-de-proprietaire' | 'recouvrement-ouvert'

/** Fait signalé sur une réimputation, gardé avec elle. */
export interface AvertissementReimputation {
  type: TypeAvertissementReimputation
  /** Date du fait : sortie ou entrée de la position, passage du dossier à son étape (null : date illisible). */
  le: string | null
  message: string
}

/** Position du compte, avec le numéro de son lot (pour le message). */
export type PositionDuCompte = Pick<Position, 'dateEntree' | 'dateSortie' | 'natureMutation'> & { lot: string }

/** Dossier de recouvrement lu pour l'avertissement ; `illisible` : statut brut vide ou d'une étape inconnue (enc-28 B). */
export type DossierDeRecouvrementLu = StatutRecouvrement & { illisible?: true }

/** Choix par défaut enc-28 B : statut brut (« étape:AAAA-MM-JJ ») vide, ou dont l'étape n'est pas une étape du recouvrement. */
export function statutRecouvrementIllisible(statut: string | null | undefined): boolean {
  const etape = (statut ?? '').split(':')[0]
  return !ETAPES_RECOUVREMENT.some((e) => e.etape === etape)
}

/** Ce que VitFix sait du compte réimputé. */
export interface FaitsDuCompte {
  /** Positions du compte, sorties comprises. */
  positions: readonly PositionDuCompte[]
  /** Statut des dossiers de recouvrement rattachés au compte. */
  dossiers: readonly DossierDeRecouvrementLu[]
}

const LIBELLES_MUTATION: Record<NatureMutation, string> = {
  onereuse: 'mutation à titre onéreux',
  donation: 'donation',
  succession: 'succession',
  demembrement: 'démembrement',
}

const SUITE_MUTATION = 'changement de propriétaire pendant la période réimputée ; un état daté ou les comptes de la mutation ont pu reposer sur l’imputation d’avant.'

/** Changements de propriétaire du compte à partir de `depuis` (ce jour compris), dans l'ordre des dates. */
function changementsDeProprietaire(depuis: string, positions: readonly PositionDuCompte[]): AvertissementReimputation[] {
  // Le message reste figé dans l'historique : il dit « le jour même » quand le fait tombe le jour de l'encaissement en cause.
  const quand = (le: string) => (le === depuis ? 'le jour même de l’encaissement en cause' : `après le ${dateIsoVersFr(depuis)}, date de l’encaissement en cause`)
  const faits = positions.flatMap((p) => [
    ...(p.dateSortie !== null && p.dateSortie >= depuis ? [{ le: p.dateSortie, fait: `Lot ${p.lot} : position sortie le ${dateIsoVersFr(p.dateSortie)}` }] : []),
    ...(p.natureMutation && p.dateEntree >= depuis ? [{ le: p.dateEntree, fait: `Lot ${p.lot} : entrée par ${LIBELLES_MUTATION[p.natureMutation]} le ${dateIsoVersFr(p.dateEntree)}` }] : []),
  ])
  return faits
    .sort((a, b) => a.le.localeCompare(b.le))
    .map(({ le, fait }): AvertissementReimputation => ({ type: 'changement-de-proprietaire', le, message: `${fait}, ${quand(le)} : ${SUITE_MUTATION}` }))
}

/** Dossiers de recouvrement ouverts (étape autre que « Soldé »), dans l'ordre reçu. */
function recouvrementsOuverts(dossiers: readonly DossierDeRecouvrementLu[]): AvertissementReimputation[] {
  return dossiers
    .filter((d) => d.etape !== 'solde')
    .map(({ etape, depuis, illisible }): AvertissementReimputation => {
      const libelle = illisible ? 'Statut illisible' : (ETAPES_RECOUVREMENT.find((e) => e.etape === etape)?.libelle ?? etape)
      const date = depuis ? ` depuis le ${dateIsoVersFr(depuis)}` : ''
      return {
        type: 'recouvrement-ouvert',
        le: depuis,
        message: `Dossier de recouvrement ouvert sur l’ancienne fiche reprise par ce compte (étape « ${libelle} »${date}) : relances, mise en demeure ou procédure ont pu reposer sur l’imputation d’avant.`,
      }
    })
}

/**
 * Avertissements d'une réimputation du compte dont la période réimputée part de `depuis` (date de l'encaissement en
 * cause) : changements de propriétaire dans l'ordre des dates, puis dossiers de recouvrement ouverts. Vide : rien à
 * signaler.
 */
export function avertissementsDeLaReimputation(depuis: string, { positions, dossiers }: FaitsDuCompte): AvertissementReimputation[] {
  return [...changementsDeProprietaire(depuis, positions), ...recouvrementsOuverts(dossiers)]
}

import { dateIsoVersFr, verifierAujourdhui } from '@/lib/administrateur-judiciaire/domain/dates'
import type { CompteCoproprietaire } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import type { PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import type { DetteReprise, RepriseSoldeCompte } from '@/lib/administrateur-judiciaire/domain/migration-d2'

/**
 * Reprise des soldes des comptes copropriétaires D2 repris d'une ancienne fiche. Fonctions pures, montants en CENTIMES
 * ENTIERS, dates ISO (écriture : db/reprise-soldes.ts et db/migration-d2.ts ; refus et lecture : db/encaissements.ts).
 *
 * DÉCIDÉ — décision du 24/11/2026 (page de validation de la PR #825, question 1, réponse du référent métier) : « Refuser
 * d'ici là (codé), puis une PR « reprise des soldes » qui écrit chaque solde repris comme une dette servie en premier,
 * avant le branchement de l'écran. »
 * - Le solde DÛ relevé sur l'ancienne fiche à la migration (migration-d2.RepriseSoldeCompte, positif quand il est dû)
 *   s'écrit UNE fois sur le compte, comme dette (DetteReprise : jour d'écriture, montant en centimes entiers). Origine :
 *   la fiche (`coproprietaireId`), son statut et le jour du relevé, gardés à côté ; trace : le journal d'activité du compte
 *   (création par la migration, ou mise à jour par ecrireDettesReprises). Jamais deux fois : une dette écrite ne se
 *   réécrit pas, même si le solde de l'ancienne fiche a changé depuis le relevé.
 * - La dette fait un poste du compte (posteDeLaReprise : « reprise:<compte> », sans appel d'origine), servi EN PREMIER
 *   par l'imputation (imputation-encaissements.ts), quelle que soit sa date ; la désignation du débiteur passe avant lui
 *   (C. civ. art. 1342-10, al. 1 ; arrêté du 14/03/2005, art. 9 : « à défaut d'indication contraire »). Le réglé de la
 *   dette se relit des lignes d'imputation des encaissements, comme celui d'un appel ; un rejet de la banque la rend due.
 *
 * CONTREPARTIE COMPTABLE — aucune écriture au journal, comme le solde d'ouverture du compte bancaire
 * (solde-ouverture-compte.ts, même raisonnement, mêmes textes). Le modèle des postes n'a pas de table : le dû d'un poste
 * se relit de ce qui est écrit, ici la dette gardée sur le compte. Une écriture équilibrée (arrêté du 14/03/2005, art. 1 :
 * partie double) demanderait une contrepartie que la nomenclature fermée ne donne pas (art. 7 et 8 : aucun compte de
 * reprise ou d'ouverture ; art. 8 : seuls ces comptes sont utilisables). La contrepartie exacte est l'ensemble des autres
 * soldes repris (autres 450, 40, classe 1, banque), connus par l'état financier après répartition (décret n° 2005-240,
 * art. 8 et annexe 1) et l'état des comptes que l'ancien syndic remet (loi n° 65-557, art. 18-2) ; le compte d'attente 47
 * « doit être soldé à la fin de l'exercice ou à défaut justifié ligne à ligne » (arrêté, art. 10), ce qu'une reprise
 * partielle ne garantit pas, et une écriture fausse ne s'efface que par une écriture contraire (arrêté, art. 5). Rien
 * n'est donc écrit au journal tant que la reprise comptable complète (à-nouveaux de tous les comptes) n'existe pas ; la
 * dette en deviendra la ligne de débit 450 du compte. Conséquence : d'ici là, le grand livre du 450 d'un compte repris
 * diffère de son solde D2 du montant de la dette ; l'encaissement qui la règle s'écrit normalement (R7 : débit 512,
 * crédit 450 du compte, sans appel d'origine, comme le reliquat « à imputer »).
 *
 * À VALIDER par le référent métier (choix faits en codant, règles nouvelles) :
 * - poste au 45000 du compte, jamais au 450-1 du budget : la composition du solde repris n'est pas connue (arrêté, art. 9 :
 *   aucune compensation entre comptes) ;
 * - exigibilité du poste : le jour du relevé ; il est servi en premier quelle que soit la date de l'encaissement, mais un
 *   encaissement daté AVANT le relevé est refusé (db/encaissements.ts) : l'ancienne fiche le compte peut-être déjà ;
 * - `contentieux` toujours false, comme les autres postes D2 (réponse du référent métier du 22/11/2026, point ap-06 : le
 *   contentieux se lit encore sur l'ancienne fiche) ; le statut de la fiche reste dans la reprise ;
 * - solde CRÉDITEUR repris (avance) : aucune décision ; rien n'est écrit, rien n'est refusé, il reste lisible à part
 *   (soldesRepris), hors du solde du compte (question posée au référent métier) ;
 * - comptes repris avant cette reprise des soldes : leur dette s'écrit par ecrireDettesReprises, sans déclencheur à
 *   l'écran (question posée au référent métier).
 *
 * Sources (Légifrance, versions en vigueur, lues le 16/12/2026) : C. civ. art. 1342-10 (en vigueur depuis le 01/10/2016) ;
 * arrêté du 14/03/2005 relatif aux comptes du syndicat des copropriétaires, art. 1 (v. 18/03/2005), art. 5
 * (v. 18/03/2005), art. 7 (v. 31/12/2020), art. 8 (v. 18/03/2005), art. 9 (v. 01/10/2016), art. 10 (v. 01/01/2017) ;
 * loi n° 65-557 du 10/07/1965, art. 18-2 (v. 11/04/2024). Décret n° 2005-240, art. 8 et annexe 1 : lus le 27/11/2026
 * (solde-ouverture-compte.ts). Ce n'est ni un avis juridique ni un avis comptable.
 */

/** Compte 450 de la dette reprise : le 45000 du compte. */
const PLAN_REPRISE = '45000'

/**
 * Dette à écrire pour le solde repris du compte, le jour donné, ou null : pas de reprise, solde nul ou créditeur, dette
 * déjà écrite (jamais deux fois). Refuse un jour invalide, ou antérieur au relevé.
 */
export function detteAEcrire(reprise: RepriseSoldeCompte | null | undefined, aujourdhui: string): DetteReprise | null {
  verifierAujourdhui(aujourdhui)
  if (!reprise || reprise.dette || reprise.soldeDuCentimes <= 0) return null
  if (aujourdhui < reprise.releveLe)
    throw new Error(
      `Solde repris de l'ancienne fiche « ${reprise.coproprietaireId} » : dette écrite le ${dateIsoVersFr(aujourdhui)}, avant le relevé du ${dateIsoVersFr(reprise.releveLe)}.`,
    )
  return { ecriteLe: aujourdhui, montantCentimes: reprise.soldeDuCentimes }
}

/** Poste de la dette reprise écrite du compte, servi en premier par l'imputation ; null tant qu'elle n'est pas écrite. */
export function posteDeLaReprise(compte: Pick<CompteCoproprietaire, 'id'> & { reprise?: RepriseSoldeCompte | null }): PosteDette | null {
  const reprise = compte.reprise
  if (!reprise?.dette) return null
  return {
    id: `reprise:${compte.id}`,
    compteId: compte.id,
    appelId: null,
    typeAppel: null,
    libelle: `Solde repris de l'ancienne fiche (relevé du ${dateIsoVersFr(reprise.releveLe)})`,
    exigibilite: reprise.releveLe,
    montantCentimes: reprise.dette.montantCentimes,
    regleCentimes: 0,
    contentieux: false,
    planCompte: PLAN_REPRISE,
    repriseDeSolde: true,
  }
}

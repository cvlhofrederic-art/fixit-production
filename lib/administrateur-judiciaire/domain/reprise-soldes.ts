import { dateIsoVersFr, verifierAujourdhui } from '@/lib/administrateur-judiciaire/domain/dates'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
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
 *   par l'imputation (imputation-encaissements.ts), quelle que soit sa date. Le réglé de la dette se relit des lignes
 *   d'imputation des encaissements, comme celui d'un appel ; un rejet de la banque la rend due.
 *
 * À VALIDER par le référent métier (choix faits en codant, règles nouvelles ; questions de la PR « reprise des soldes ») :
 * - CONTREPARTIE COMPTABLE (question 4) : aucune écriture au journal. La décision du 24/11/2026 ne tranche pas ce point.
 *   Le modèle des postes n'a pas de table : le dû d'un poste se relit de ce qui est écrit, ici la dette gardée sur le
 *   compte, comme le solde d'ouverture du compte bancaire (solde-ouverture-compte.ts, mêmes textes). Une écriture
 *   équilibrée (arrêté du 14/03/2005, art. 1 : partie double) demanderait une contrepartie que la nomenclature ne donne
 *   pas (art. 7 : aucun compte de reprise ou d'ouverture ; art. 8 : seuls ces comptes sont utilisables, avec les
 *   subdivisions nécessaires). La contrepartie exacte est l'ensemble des autres soldes repris (autres 450, 40, classe 1,
 *   banque), connus par l'état financier après répartition (décret n° 2005-240, art. 8 et annexe 1) et par l'état des
 *   comptes des copropriétaires et du syndicat que l'ancien syndic remet « après apurement et clôture » (loi n° 65-557,
 *   art. 18-2) ; le compte d'attente 47 (471, 472) « doit être soldé à la fin de l'exercice ou à défaut justifié ligne à
 *   ligne » (arrêté, art. 10), ce qu'une reprise partielle ne garantit pas ; une écriture fausse ne s'efface que par une
 *   écriture contraire (arrêté, art. 5). La dette deviendrait la ligne de débit 450 du compte dans les à-nouveaux de tous
 *   les comptes, quand la reprise comptable complète existera.
 *   CONSÉQUENCE au journal, d'ici là : l'encaissement qui règle la dette s'écrit normalement (R7 : débit 512, crédit 45000
 *   du compte), SANS appel d'origine (R8 n'en a pas), exactement comme le reliquat « à imputer » : au grand livre, rien ne
 *   distingue le règlement d'une dette reprise d'une avance, et le lettrage entre eux est impossible. Le compte 450 d'un
 *   copropriétaire qui a payé sa dette reprise devient CRÉDITEUR au grand livre alors qu'il ne doit plus rien en D2
 *   (exemple : 500,00 € repris, 500,00 € payés : 450 créditeur de 500,00 € ; solde D2 nul). Les documents tirés du journal
 *   le reprennent : l'annexe 1 (état financier, comptes-syndicat-annexes.ts : soldes des 450 sans compensation, arrêté,
 *   art. 9, un solde créditeur va aux dettes du syndicat) le classerait parmi les copropriétaires créditeurs ; un relevé
 *   de compte du copropriétaire tiré du grand livre (à venir) aussi. Aucun garde-fou n'empêche la clôture ni le calcul des
 *   annexes tant qu'il reste une dette reprise sans à-nouveaux (aucun écran ne branche les annexes ; question 6).
 * - ORDRE (question 5) : la désignation du débiteur passe avant la dette reprise (C. civ. art. 1342-10, al. 1 : « Le
 *   débiteur de plusieurs dettes peut indiquer, lorsqu'il paie, celle qu'il entend acquitter »). La décision dit « servie
 *   en premier » sans viser la désignation.
 * - APPELS D2 EXIGIBLES AU JOUR DU RELEVÉ OU AVANT (question 7) : la question du 24/11/2026 supposait le solde repris
 *   « plus ancien que les postes D2 ». Un appel D2 exigible avant le relevé est servi APRÈS la dette reprise, alors que
 *   l'ordre légal par défaut sert la dette échue la plus ancienne (C. civ. art. 1342-10, al. 2 ; arrêté, art. 9) ; et le
 *   solde de la fiche, relevé à cette date, le compte peut-être déjà : il serait dû deux fois (reste dû = appelé + dette
 *   reprise − réglé). Solution prudente codée, pour tout compte repris (quel que soit son solde repris) qui a un tel appel
 *   (appelsCouvertsParLeReleve) : encaissement REFUSÉ (db/encaissements.ts), et aucun solde antérieur pour un avis
 *   (listerReprisesAVerifier).
 * - ÉCRITURE À LA MIGRATION (question 8) : la reprise des fiches écrit la dette le jour du relevé, alors que l'ancienne
 *   trésorerie impute encore les paiements sur la fiche seulement (donnees-store.imputerEncaissement : solde de la fiche,
 *   écriture 450-<fiche>), pas sur la dette. Un paiement imputé dans l'ancien circuit entre la migration et le
 *   branchement de l'écran ne réduit pas la dette D2 : il serait demandé, et servi, une seconde fois. Le retrait de
 *   l'ancien circuit arrête l'écart de grandir, il ne corrige pas celui qui s'est accumulé ; aucune correction n'est codée.
 *   Le bouton « Reprendre les fiches » écrit ces dettes sans que son message ni son aperçu le disent (question 9).
 * - EXIGIBILITÉ du poste : le jour du relevé ; un encaissement daté AVANT le relevé est refusé (db/encaissements.ts), sans
 *   remède codé (un paiement en transit au jour de la migration ne peut plus s'écrire qu'à une date fausse) ; un
 *   encaissement daté du jour même du relevé est accepté, alors que la fiche a pu le compter ce jour-là (question 3).
 * - COMPTE 450 : le poste est au 45000 du compte, jamais au 450-1 du budget, PAR PRUDENCE : la composition du solde repris
 *   n'est pas connue. L'arrêté, art. 9 (aucune compensation entre soldes débiteurs et créditeurs) ne dit pas quel
 *   sous-compte retenir : simple analogie.
 * - FONDS DE TRAVAUX (question 10) : le solde repris peut contenir des cotisations au fonds de travaux impayées (loi
 *   n° 65-557, art. 14-2-1). Le poste n'a pas de type d'appel : la part d'un paiement qui le règle n'est jamais vue comme
 *   une part du fonds de travaux, alors que ces cotisations sont versées sur un compte séparé (loi n° 65-557, art. 18, II)
 *   et que la part à virer suit l'imputation par type d'appel (F112 ; #829, question 11). Non suivi.
 * - SOLDE REPRIS CRÉDITEUR (avance, question 2) : rien n'est écrit ni refusé. La décision du 24/11/2026 (#825, question 4)
 *   veut l'imputation à la main, plus tard, et que les relances lisent « le solde du compte (dû moins crédit), jamais les
 *   seuls appels dus » : elle oriente vers une avance écrite comme crédit « à imputer », compté dans le solde (à
 *   confirmer). D'ici là, le solde du compte surestime le dû : le compte n'a pas de solde antérieur pour un avis
 *   (listerReprisesAVerifier), comme un solde repris dû dont la dette n'est pas écrite.
 * - `contentieux` toujours false, comme les autres postes D2 (réponse du référent métier du 22/11/2026, point ap-06 : le
 *   contentieux se lit encore sur l'ancienne fiche) ; le statut de la fiche reste dans la reprise.
 * - Comptes repris avant cette reprise des soldes : leur dette s'écrit par ecrireDettesReprises, sans déclencheur à
 *   l'écran (question 1). Une dette écrite à tort ne se corrige pas : aucune correction n'est codée.
 *
 * Sources : C. civ. art. 1342-10 (version en vigueur depuis le 01/10/2016) ; arrêté du 14/03/2005 relatif aux comptes du
 * syndicat des copropriétaires, art. 7 (v. 31/12/2020), art. 8 (v. 18/03/2005), art. 9 (v. 01/10/2016), art. 10
 * (v. 01/01/2017) ; loi n° 65-557 du 10/07/1965, art. 14-2-1 (v. 01/01/2023), art. 18 (v. 11/04/2024), art. 18-2
 * (v. 11/04/2024) : textes relus le 16/12/2026 par l'interface de Légifrance (connecteur OpenLegi), versions en vigueur.
 * Arrêté, art. 1 et 5, décret n° 2005-240, art. 8 et annexe 1 : lus sur Légifrance le 27/11/2026
 * (solde-ouverture-compte.ts), non relus ici. À faire relire sur Légifrance par une personne avant la fusion. Ce n'est ni
 * un avis juridique ni un avis comptable.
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

/**
 * À valider (question 7) — postes d'appel D2 du compte, hors dette reprise, exigibles au jour du relevé de l'ancienne
 * fiche ou avant : le solde relevé sur la fiche les compte peut-être déjà.
 */
export function appelsCouvertsParLeReleve(compteId: string, reprise: Pick<RepriseSoldeCompte, 'releveLe'>, postes: readonly PosteDette[]): PosteDette[] {
  return postes.filter((p) => p.compteId === compteId && p.repriseDeSolde !== true && p.exigibilite <= reprise.releveLe)
}

/** Constat sur les appels couverts par le relevé : chaque appel une fois (un poste par lot), avec son exigibilité. */
export function constatAppelsCouverts(reprise: Pick<RepriseSoldeCompte, 'releveLe'>, appels: readonly PosteDette[]): string {
  const vus = new Map(appels.map((p) => [p.appelId ?? p.id, `${p.libelle} (exigible le ${dateIsoVersFr(p.exigibilite)})`]))
  return `appel D2 exigible au jour du relevé de l'ancienne fiche (${dateIsoVersFr(reprise.releveLe)}) ou avant, que la fiche compte peut-être déjà : ${[...vus.values()].join(', ')}`
}

/** Compte repris dont le solde lu n'est pas sûr (listerReprisesAVerifier) ; le message dit pourquoi. */
export interface RepriseAVerifier {
  compteId: string
  serie: string
  message: string
}

/**
 * À valider (questions 2 et 7) — comptes repris dont le solde lu n'est pas sûr, dans l'ordre des séries : solde repris dû
 * dont la dette n'est pas écrite (le solde du compte ne le compte pas), solde repris créditeur (avance) non écrit (le
 * solde du compte ne le déduit pas : décision du 24/11/2026, #825, question 4), appel D2 couvert par le relevé
 * (appelsCouvertsParLeReleve : peut-être compté deux fois). Un avis ne leur donne pas de solde antérieur
 * (db/encaissements.lireSoldesAnterieurs), plutôt qu'un solde faux.
 */
export function listerReprisesAVerifier(
  comptes: readonly (Pick<CompteCoproprietaire, 'id' | 'serie'> & { reprise?: RepriseSoldeCompte | null })[],
  postes: readonly PosteDette[],
): RepriseAVerifier[] {
  return [...comptes]
    .sort((a, b) => a.serie.localeCompare(b.serie))
    .flatMap((compte) => {
      const reprise = compte.reprise
      if (!reprise) return []
      const releve = dateIsoVersFr(reprise.releveLe)
      const constats: string[] = []
      if (reprise.soldeDuCentimes > 0 && !reprise.dette)
        constats.push(`solde repris de ${formatEurosCentimes(reprise.soldeDuCentimes / 100)} dû sur l'ancienne fiche (relevé du ${releve}), dette non écrite : le solde du compte ne le compte pas`)
      if (reprise.soldeDuCentimes < 0)
        constats.push(
          `solde repris créditeur de ${formatEurosCentimes(-reprise.soldeDuCentimes / 100)} (avance) sur l'ancienne fiche (relevé du ${releve}), non écrit : le solde du compte ne le déduit pas (décision du 24/11/2026, #825, question 4 : les relances lisent le solde du compte, dû moins crédit)`,
        )
      const appels = appelsCouvertsParLeReleve(compte.id, reprise, postes)
      if (appels.length > 0) constats.push(constatAppelsCouverts(reprise, appels))
      if (constats.length === 0) return []
      return [{ compteId: compte.id, serie: compte.serie, message: `Compte ${compte.id} : ${constats.join(' ; ')}. Aucun solde antérieur pour un avis tant que ce n'est pas vérifié (à valider par le référent métier).` }]
    })
}

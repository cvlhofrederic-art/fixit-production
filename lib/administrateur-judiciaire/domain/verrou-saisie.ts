import { ajouterJours, dateIsoVersFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import type { Exercice } from '@/lib/administrateur-judiciaire/domain/exercices-budgets'
import type { PlanComptable } from '@/lib/administrateur-judiciaire/domain/plan-comptable'
import { FAMILLES_TRAITEMENT_CONNUES, type FamilleTraitement } from '@/lib/administrateur-judiciaire/domain/familles-traitement'

/**
 * Verrouillage de la saisie comptable (point 27 du bilan). Fonctions pures, dates ISO, sans écran ni table. Une BORNE
 * verrouille toutes les dates comptables jusqu'à `jusquAu` INCLUS, pour les écritures qu'elle vise ; creerTraitement et
 * annulerTraitement (traitements.ts) refusent une écriture couverte par une borne. Les bornes se recalculent à chaque
 * appel à partir de leur source (édition figée, exercice clos, fiche du plan), jamais stockées. Rien ici ne lève une
 * borne : aucune fonction ne défige une édition, et la borne de l'arrêté ne se lève pas (arrêté du 14 mars 2005, art. 5 :
 * la clôture garantit « l'intangibilité des enregistrements » ; un exercice clos ne se rouvre pas : J67, R121, ci-dessous).
 * Seule la limite du plan suit sa fiche.
 *
 * Gestéam — 🟢 lu dans la cartographie :
 * - tranche 37 § Mouvements : onglet Statut « Inclus dans une édition », « Éditable » ; recherche « Édition », « Déjà
 *   inclus dans une édition » ; en-tête « Ne pas éditer » ; les apports y lisent l'inclusion comme un verrouillage ;
 * - tranche 13 : fiche du plan comptable, « Limite inférieure de saisie de mouvement » (PlanComptable.limiteInferieureSaisie) ;
 *   fiche du journal, bloc « Limite inférieure de date » (date + « Contrôler ») = verrouillage de période (R2), confirmé
 *   en usage réel en tranche 24.
 *
 * Spécification d’intégration VitFix — 🟢 lu dans 03_LOT2_COMPTABILITE.md, T24 (texte VitFix, pas la cartographie) : un
 * journal dont controlerDateLimite est vrai refuse toute date comptable antérieure à dateLimiteSaisie ; le refus dit quelle
 * date limite s'applique ; le verrou porte sur la date comptable, pas sur la date d'enregistrement.
 *
 * Le droit — 🟢 lu sur Légifrance le 29/10/2026 :
 * - loi n° 65-557, art. 14-3, al. 1 : « Les comptes du syndicat comprenant le budget prévisionnel, les charges et produits
 *   de l'exercice, la situation de trésorerie, ainsi que les annexes au budget prévisionnel sont établis conformément à
 *   des règles comptables spécifiques fixées par décret » ; al. 3 : les articles 1er à 5 de la loi n° 98-261 du 6 avril
 *   1998 « ne sont pas applicables aux syndicats de copropriétaires » (loi n° 98-261 elle-même non lue) ;
 * - arrêté du 14 mars 2005 relatif aux comptes du syndicat, art. 5 : documents tenus « sans altération et sans blanc » ;
 *   « Une écriture erronée est annulée par une écriture contraire » ; « Une procédure de clôture destinée à figer la
 *   chronologie et à garantir l'intangibilité des enregistrements est mise en oeuvre à la date d'arrêté des comptes » ;
 * - décret n° 2005-240 du 14 mars 2005, art. 5 : « Les comptes sont arrêtés à la date de clôture de l'exercice » ;
 * - arrêté du 14 mars 2005, art. 2 : livre journal et grand livre « cotés sans discontinuité », « numérotés et datés dès
 *   leur établissement » ; le seul « édite » vise les deux balances générales ;
 * - arrêté du 14 mars 2005, art. 8 : les règles du plan comptable général « ne peuvent pas être appliquées pour détailler
 *   les comptes retenus par le présent plan comptable » ;
 * - plan comptable général (PCG, règlement ANC n° 2014-03) dans sa VERSION INITIALE seulement (arrêté d'homologation du
 *   8 septembre 2014, publié au JO ; Légifrance n'en a pas de version consolidée ; règlements modificatifs non lus) :
 *   art. 111-1, il s'applique à toute personne « soumise à l'obligation légale d'établir des comptes annuels comprenant
 *   le bilan, le compte de résultat et une annexe » ; art. 921-4, al. 3 : en comptabilité informatisée, l'opération
 *   d'une période déjà figée par la clôture est enregistrée au premier jour de la période non encore clôturée, avec
 *   mention expresse de sa date de survenance ;
 * - relus le 17/11/2026 (J67, R121 à R123) : arrêté du 14 mars 2005, art. 2 (le journal enregistre les opérations
 *   « chronologiquement »), art. 4 (chaque écriture a un libellé qui identifie sa pièce justificative, « notamment date
 *   et numéro de facture, date et référence du paiement ») et art. 5 (cité ci-dessus) ; décret n° 2005-240, art. 2
 *   (charges de l'exercice « réglées et à régler ») et art. 5.
 *
 * 🔵 Déduit :
 * - PCG, art. 921-4 : non repris comme texte. Les comptes du syndicat suivent des règles spécifiques fixées par décret
 *   (loi, art. 14-3, al. 1) et ne sont pas les comptes annuels « bilan, compte de résultat, annexe » du PCG, art. 111-1.
 *   L'arrêté, art. 8, n'écarte le PCG que pour détailler les comptes : il ne fonde pas seul ce choix. dateHorsVerrou
 *   retient la même solution pratique par prudence et pour la lisibilité (J67, R123), pas parce que le PCG s'impose ;
 * - borne de l'ARRÊTÉ = date de clôture de l'exercice (« date d'arrêté des comptes » de l'arrêté = « date de clôture » du
 *   décret), INCLUSE ; elle n'est posée qu'une fois la procédure de clôture exécutée, car les écritures d'inventaire
 *   (rattachements, compte 47, compte 12, répartition 450/701) se passent après coup en date de fin d'exercice ;
 * - LIMITE DU PLAN : T24, écrite pour la limite du journal, est appliquée à la limite du plan ; la date L elle-même est
 *   donc acceptée (seul ce qui lui est antérieur est refusé), d'où une borne à la veille de L, limitée au code du plan
 *   (segment 2 du compte, y compris sur un compte « ____ ») ;
 * - borne d'ÉDITION = fin de la période éditée, INCLUSE, limitée aux comptes et aux familles de l'édition ; les dates
 *   antérieures au début de la période sont verrouillées aussi (chronologie figée ; le report du grand livre en dépend) ;
 * - refus atomique : une seule ligne visée suffit à refuser tout le traitement ; une écriture mal formée (montant, compte)
 *   est refusée pour ce motif avant tout contrôle du verrou ;
 * - périmètre : une liste absente vise tout ; une liste vide, une famille inconnue ou une plage de comptes inversée sont
 *   refusées (elles donneraient une borne qui ne verrouille rien sans le dire) ;
 * - le verrou passé est celui du syndicat du traitement (l'appelant le compose).
 *
 * Décisions du 17/11/2026 (J67, recommandations validées en bloc ; textes relus le 17/11/2026, ci-dessus) :
 * - J67, R121 : un exercice dont la procédure de clôture est exécutée ne se rouvre pas (arrêté, art. 5 : clôture
 *   « destinée à figer la chronologie et à garantir l'intangibilité des enregistrements » ; aucun texte du syndicat ne
 *   prévoit de réouverture). Une erreur trouvée après la clôture se corrige par une écriture contraire datée dans la
 *   période ouverte (dateHorsVerrou), avec un libellé qui identifie la pièce d'origine (art. 4). Aucune fonction ni aucun
 *   bouton « Rouvrir » ;
 * - J67, R122 : la contre-passation est contrôlée sur SA date, jamais sur celle de l'écriture annulée : un traitement
 *   d'une période verrouillée reste annulable par une écriture contraire datée après la borne (arrêté, art. 5 : « Une
 *   écriture erronée est annulée par une écriture contraire » ; règle R6, J2 ; J9). L'annulation d'une répartition,
 *   qui garde la date de clôture de son exercice (journal-traitements.ts), reste donc impossible une fois l'exercice clos ;
 * - J67, R123 : une opération qui se rapporte à une période close (rejet de prélèvement, facture tardive) est
 *   enregistrée à la date du fait si elle est ouverte, sinon au premier jour ouvert, lendemain de la dernière borne qui
 *   la couvre ; dans les deux cas, le libellé porte la date d'origine et la référence de la pièce (arrêté, art. 4) :
 *   dateHorsVerrou. Aucun texte propre au syndicat ne fixe cette date ; défaut prudent.
 *
 * 🔴 Non établi (question pour le référent métier ou le responsable du projet ; « non trouvé » = cherché sans résultat
 * dans les textes lus ci-dessus, les annexes 1 à 5 du décret n° 2005-240 et le PCG consolidé n'ayant pas été lus) :
 * - Décision du 30/11/2026 (questions produit, F128) : le verrou d'édition est gardé tel qu'il est : il ne naît que d'une
 *   édition définitive, figée par un geste explicite (etats-comptables.figerEdition), et ne vise que les comptes et les
 *   familles d'écritures de cette édition ; rien ne le lève. Règle de gestion, sans texte propre (non trouvé : aucun
 *   texte propre au syndicat ne rattache un verrou à une édition ; le marquage « inclus dans une édition » est une
 *   pratique du logiciel, tranche 37) ; elle sert l'arrêté du 14 mars 2005, art. 2 et 5 (relus le 02/12/2026) ;
 * - Décision du 30/11/2026 (questions produit, F129) : la borne de l'arrêté est posée par une action explicite
 *   « Clôturer l'exercice », tracée (qui, quand), possible seulement quand l'exercice est « Réparti »
 *   (exercices-budgets.cloturerExercice) ; elle verrouille la saisie jusqu'à la date de clôture de l'exercice, incluse.
 *   Ni le passage automatique à « Réparti », ni l'approbation des comptes par l'AG ne la posent ; même règle quand
 *   l'administrateur provisoire approuve lui-même les comptes. borneArreteDesComptes ne se compose que pour un exercice
 *   dont la clôture est tracée (décret n° 2005-240, art. 5 et 8, et arrêté, art. 5, relus le 02/12/2026).
 *   Enregistrement de la clôture en base et bouton : à faire ;
 * - Décision du 30/11/2026 (questions produit, F128) : seule une édition définitive fige ; une édition provisoire (un
 *   état calculé sans figerEdition) ne verrouille rien, quoi que fasse Gestéam. Le sens de « Éditable » et de « Ne pas
 *   éditer » reste non observé (relevé Gestéam non fait) : non repris ;
 * - Décision du 30/11/2026 (questions produit, F130) : verrou du JOURNAL (R2 : dateLimiteSaisie, controlerDateLimite) :
 *   rien à brancher tant que les journaux ne portent pas leur date limite et qu'un Traitement ne porte pas son journal.
 *   Quand ces champs existeront : ajouter une origine de verrou « journal », qui refuse les dates antérieures à la date
 *   limite (la date limite elle-même reste permise), seulement si le contrôle est activé et pour les seules écritures de
 *   ce journal ; le refus cite le journal et sa date limite (spécification T24, ci-dessus).
 * L'« arrêté » d'un rapprochement bancaire (rapprochement-bancaire.ts) est un homonyme : il ne pose aucune borne ici.
 */

export const ORIGINES_VERROU = ['edition', 'arrete', 'plan'] as const
export type OrigineVerrou = (typeof ORIGINES_VERROU)[number]

/** Ce que vise une borne, ou l'édition qui la fonde : une liste ou une plage absente vise tout. */
export interface PerimetreVerrou {
  /** Codes du plan visés (segment 2 du compte) ; absent : tous. */
  plans?: readonly string[]
  /** Plage de comptes visée, bornes incluses (numéro complet) ; absente : tous. */
  compteDu?: string
  compteAu?: string
  /** Familles de traitement visées ; absent : toutes. */
  familles?: readonly FamilleTraitement[]
}

export interface BorneVerrou extends PerimetreVerrou {
  /** Dernière date comptable verrouillée, INCLUSE (AAAA-MM-JJ). */
  jusquAu: string
  origine: OrigineVerrou
  /** Identifiant de l'édition, nom de l'exercice ou code du plan : cité dans le refus. */
  reference: string
}

export type VerrouSaisie = readonly BorneVerrou[]

/** Ce que le verrou contrôle d'une écriture : sa date comptable, sa famille et les comptes qu'elle mouvemente. */
export interface EcritureControlee {
  date: string
  famille: FamilleTraitement
  comptes: readonly string[]
}

/** Code du plan d'un compte « <syndicat>.<plan>.<auxiliaire>.0 », ou le compte lui-même s'il n'a pas de segment. */
export const planDuCompte = (compte: string): string => compte.split('.')[1] ?? compte

const DESIGNATION: Record<OrigineVerrou, string> = {
  edition: "l'édition",
  arrete: "l'arrêté des comptes de l'exercice",
  plan: 'la limite inférieure de saisie du plan',
}

/** Familles du référentiel et familles propres à VitFix (familles-traitement.ts). */
const FAMILLES_CONNUES: ReadonlySet<string> = FAMILLES_TRAITEMENT_CONNUES

/**
 * Défaut d'un périmètre, ou null. Une liste VIDE (qui ne viserait rien, alors qu'une liste absente vise tout), une famille
 * inconnue ou une plage de comptes inversée feraient une borne qui ne verrouille rien sans le dire : chacune est un
 * défaut. Sert à la borne (borneApplicable) et à l'édition qui la fonde (figerEdition, etats-comptables.ts).
 */
export function defautDuPerimetre({ plans, compteDu, compteAu, familles }: PerimetreVerrou): string | null {
  if (plans?.length === 0) return 'liste des plans vide'
  if (familles?.length === 0) return 'liste des familles vide'
  const inconnue = familles?.find((famille) => !FAMILLES_CONNUES.has(famille))
  if (inconnue !== undefined) return `famille inconnue « ${inconnue} »`
  if (compteDu !== undefined && compteAu !== undefined && compteDu > compteAu)
    return `plage de comptes inversée (du ${compteDu} au ${compteAu})`
  return null
}

function verifierBorne(borne: BorneVerrou): void {
  const probleme =
    [
      !(ORIGINES_VERROU as readonly string[]).includes(borne.origine) && `origine inconnue « ${borne.origine} »`,
      !estDateIsoValide(borne.jusquAu) && `date « ${borne.jusquAu} » (AAAA-MM-JJ attendu)`,
      (typeof borne.reference !== 'string' || !borne.reference.trim()) && 'référence absente',
    ].find(Boolean) || defautDuPerimetre(borne)
  if (probleme) throw new Error(`Borne de verrou invalide (${borne.origine} « ${borne.reference} ») : ${probleme}.`)
}

const viseLeCompte = (borne: BorneVerrou, compte: string): boolean =>
  (!borne.plans || borne.plans.includes(planDuCompte(compte))) &&
  (borne.compteDu === undefined || compte >= borne.compteDu) &&
  (borne.compteAu === undefined || compte <= borne.compteAu)

const couvre = (borne: BorneVerrou, { date, famille, comptes }: EcritureControlee): boolean =>
  date <= borne.jusquAu &&
  (!borne.familles || borne.familles.includes(famille)) &&
  comptes.some((compte) => viseLeCompte(borne, compte))

/**
 * Borne qui verrouille l'écriture, ou null : la plus tardive de celles qui couvrent sa date et visent sa famille et l'un de
 * ses comptes. Toute borne mal formée (origine, date, référence, périmètre : defautDuPerimetre) est refusée, même si elle
 * ne couvre pas la date.
 */
export function borneApplicable(verrou: VerrouSaisie, ecriture: EcritureControlee): BorneVerrou | null {
  if (!estDateIsoValide(ecriture.date)) throw new Error(`Date comptable invalide : « ${ecriture.date} » (AAAA-MM-JJ).`)
  let retenue: BorneVerrou | null = null
  for (const borne of verrou) {
    verifierBorne(borne)
    if (couvre(borne, ecriture) && (retenue === null || borne.jusquAu > retenue.jusquAu)) retenue = borne
  }
  return retenue
}

/** Refus qui dit quelle limite s'applique (critère T24). */
export const messageVerrou = (date: string, { jusquAu, origine, reference }: BorneVerrou): string =>
  `Date comptable ${date} verrouillée jusqu'au ${jusquAu} inclus par ${DESIGNATION[origine]} « ${reference} » : ` +
  `saisie possible à partir du ${ajouterJours(jusquAu, 1)}.`

/** Lève le refus si une borne verrouille l'écriture. */
export function controlerVerrou(verrou: VerrouSaisie, ecriture: EcritureControlee): void {
  const borne = borneApplicable(verrou, ecriture)
  if (borne) throw new Error(messageVerrou(ecriture.date, borne))
}

/**
 * Bornes tirées de la « Limite inférieure de saisie de mouvement » du plan comptable : une par entrée qui en porte une,
 * jusqu'à la veille de la limite, limitée au code de l'entrée. Une limite vide est une absence de limite.
 */
export function bornesDuPlan(entrees: readonly Pick<PlanComptable, 'code' | 'limiteInferieureSaisie'>[]): BorneVerrou[] {
  return entrees
    .filter((entree) => Boolean(entree.limiteInferieureSaisie))
    .map(({ code, limiteInferieureSaisie: limite = '' }): BorneVerrou => {
      if (!estDateIsoValide(limite))
        throw new Error(`Limite inférieure de saisie invalide pour le plan « ${code} » : « ${limite} » (AAAA-MM-JJ).`)
      return { jusquAu: ajouterJours(limite, -1), origine: 'plan', reference: code, plans: [code] }
    })
}

/**
 * Borne de l'arrêté des comptes d'un exercice (Exercice du domaine, exercices-budgets.ts) : sa date de clôture, incluse.
 * L'exercice est désigné par son nom (l'année chez Gestéam), comme dans les autres refus du domaine (appels-budget.ts).
 * Décision du 30/11/2026 (questions produit, F129) : elle ne se compose que pour un exercice « Réparti » dont l'action
 * « Clôturer l'exercice » est tracée (exercices-budgets.cloturerExercice) ; ni le passage à « Réparti », ni l'approbation
 * des comptes par l'AG ne la posent. Elle ne se lève pas, un exercice clos ne se rouvre pas (J67, R121).
 */
export function borneArreteDesComptes({ nom, cloture, statut, clotureTracee }: ExerciceArrete): BorneVerrou {
  const designation = nom.trim()
  if (!designation) throw new Error("Exercice sans nom : borne de l'arrêté des comptes impossible.")
  if (!estDateIsoValide(cloture))
    throw new Error(`Date de clôture invalide pour l'exercice « ${designation} » : « ${cloture} » (AAAA-MM-JJ).`)
  const tracee = statut === 'Réparti' && Boolean(clotureTracee?.par?.trim()) && estDateIsoValide(clotureTracee?.le)
  if (!tracee)
    throw new Error(
      `Exercice « ${designation} » non clôturé : la borne de l'arrêté des comptes ne se compose qu'après l'action « Clôturer l'exercice », tracée, sur un exercice « Réparti » (décision du 30/11/2026, questions produit, F129).`,
    )
  return { jusquAu: cloture, origine: 'arrete', reference: designation }
}

/** Ce que la borne de l'arrêté lit d'un exercice : un Exercice du domaine s'y passe tel quel. */
export type ExerciceArrete = Pick<Exercice, 'nom' | 'cloture' | 'statut' | 'clotureTracee'>

/**
 * Décision du 30/11/2026 (questions produit, F129) : bornes de l'arrêté des exercices d'un syndicat : une par exercice
 * dont la clôture est tracée ; un exercice sans trace (même « Réparti », même approuvé par l'AG) n'en pose aucune.
 */
export function bornesDesExercicesClotures(exercices: readonly ExerciceArrete[]): BorneVerrou[] {
  return exercices.filter((exercice) => exercice.clotureTracee !== undefined).map(borneArreteDesComptes)
}

/** Opération à dater qui se rapporte peut-être à une période close (rejet de prélèvement, facture tardive). */
export interface OperationADater extends Omit<EcritureControlee, 'date'> {
  /** Date du fait : date du rejet sur le relevé bancaire (comme J9 pour un virement rejeté), date de la facture… */
  dateDuFait: string
  /** Référence de la pièce (numéro de facture, référence du paiement…) : arrêté du 14 mars 2005, art. 4. */
  reference: string
}

export interface DateHorsVerrou {
  /** Date comptable retenue : date du fait si elle est ouverte, sinon premier jour ouvert. */
  date: string
  /** Borne qui couvrait la date du fait ; null : date du fait ouverte. */
  borne: BorneVerrou | null
  /** Mention à porter au libellé de l'écriture : référence et date d'origine de la pièce (arrêté, art. 4). */
  mention: string
  justification: string
}

/**
 * Date comptable d'une opération qui se rapporte peut-être à une période close (J67, R123) : la date du fait si aucune
 * borne ne la couvre ; sinon le lendemain de la borne applicable (la plus tardive de celles qui visent l'opération), qui
 * n'est couvert par aucune borne de ce périmètre. Le libellé porte toujours la date d'origine et la référence de la pièce.
 * Refuse une opération sans compte : aucune borne ne la viserait, et une date d'un exercice clos serait proposée.
 */
export function dateHorsVerrou(verrou: VerrouSaisie, { dateDuFait, reference, famille, comptes }: OperationADater): DateHorsVerrou {
  const piece = reference.trim()
  if (!piece) throw new Error("Opération sans référence de la pièce : le libellé doit l'identifier (arrêté du 14 mars 2005, art. 4).")
  if (comptes.length === 0) throw new Error('Opération sans compte : date hors verrou impossible à établir (aucune borne ne la viserait).')
  const borne = borneApplicable(verrou, { date: dateDuFait, famille, comptes })
  const mention = `pièce « ${piece} » du ${dateIsoVersFr(dateDuFait)}`
  if (borne === null)
    return {
      date: dateDuFait,
      borne,
      mention,
      justification: `Date du fait ${dateIsoVersFr(dateDuFait)} ouverte : opération enregistrée à cette date (J67, R123 ; arrêté du 14/03/2005, art. 4).`,
    }
  const date = ajouterJours(borne.jusquAu, 1)
  return {
    date,
    borne,
    mention,
    justification:
      `Date du fait ${dateIsoVersFr(dateDuFait)} verrouillée jusqu'au ${dateIsoVersFr(borne.jusquAu)} inclus par ${DESIGNATION[borne.origine]} « ${borne.reference} » : ` +
      `opération enregistrée au premier jour ouvert, le ${dateIsoVersFr(date)}, avec sa date d'origine au libellé (J67, R123 ; arrêté du 14/03/2005, art. 4 et 5).`,
  }
}

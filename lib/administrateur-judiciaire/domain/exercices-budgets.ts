import { dateIsoVersFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'

/**
 * Exercices et budgets d'un syndicat (cartographie Gestéam, tranches 25 et 27). Fonctions pures, montants en CENTIMES
 * ENTIERS, sans écran.
 *
 * D1 (27/10/2026) — exercices et budgets appartiennent au SYNDICAT (la copropriété), pas au mandat : ils survivent au
 * changement de mandataire.
 *
 * Gestéam — statut d'exercice : Préparation · Budgété · Voté · Répart. en cours · Réparti · Non géré ; statut IRC
 * (registre d'immatriculation) : Non déclaré · Commencé · Validé · Transmis · Déclaré · En erreur. L'exercice est relié
 * à l'assemblée qui l'approuve et à une résolution par objet (budget, complément, honoraires, travaux votés). Budget :
 * lignes (clé, compte, rubrique) → prévu TTC ; réalisé lu sur les mouvements imputés.
 * 🔵 Le cycle (ordre des cinq premiers statuts) et « Non géré » pour un exercice hors mission sont DÉDUITS.
 *
 * Décision du 17/11/2026 (registre des décisions juridiques, J67, R103 ; décret n° 2005-240, art. 8, relu le
 * 17/11/2026) : un exercice dont le budget n'a jamais été voté se répartit (regularisation-charges.ts). « Préparation »
 * ou « Budgété » passe donc directement à « Répart. en cours », pour la répartition seulement ; il suit ensuite le
 * cycle jusqu'à « Réparti ». Le passage à « Voté » exige toujours l'assemblée et la résolution du budget.
 *
 * « Budget voté » : une seule définition pour tout le domaine (estBudgetVote), lue par les appels de provisions
 * (appels-budget.ts) et par l'alerte de dépense (analytiques.ts ; décision du 30/11/2026, questions produit, F123).
 *
 * Décision du 30/11/2026 (questions produit, F129) : la saisie d'un exercice se ferme par une action explicite « Clôturer
 * l'exercice », tracée (qui, quand), possible seulement quand l'exercice est « Réparti » (cloturerExercice). Ni le
 * passage à « Réparti », ni l'approbation des comptes par l'assemblée ne la remplacent ; même règle quand
 * l'administrateur provisoire approuve lui-même les comptes. La trace (Exercice.clotureTracee) est un champ facultatif,
 * sans index : ni table ni version de la base ; son enregistrement et le bouton restent à faire. Le verrou qu'elle fonde
 * est dans verrou-saisie.ts (borneArreteDesComptes). Décret n° 2005-240, art. 5 (« Les comptes sont arrêtés à la date de
 * clôture de l'exercice ») et art. 8, arrêté du 14 mars 2005, art. 5 : relus sur Légifrance le 02/12/2026.
 */

export const STATUTS_EXERCICE = ['Préparation', 'Budgété', 'Voté', 'Répart. en cours', 'Réparti', 'Non géré'] as const
export type StatutExercice = (typeof STATUTS_EXERCICE)[number]

export const STATUTS_IRC = ['Non déclaré', 'Commencé', 'Validé', 'Transmis', 'Déclaré', 'En erreur'] as const
export type StatutIrc = (typeof STATUTS_IRC)[number]

const CYCLE_EXERCICE: readonly StatutExercice[] = ['Préparation', 'Budgété', 'Voté', 'Répart. en cours', 'Réparti']

/** J67, R103 : statuts d'un budget jamais voté, qui passent à « Répart. en cours » sans être « Voté ». */
const BUDGET_NON_VOTE: ReadonlySet<StatutExercice> = new Set<StatutExercice>(['Préparation', 'Budgété'])

/** Une étape en avant ; ou, budget jamais voté, directement à la répartition (J67, R103). */
const passageAdmis = (avant: StatutExercice, apres: StatutExercice): boolean => {
  const rang = CYCLE_EXERCICE.indexOf(avant)
  if (rang >= 0 && CYCLE_EXERCICE.indexOf(apres) === rang + 1) return true
  return apres === 'Répart. en cours' && BUDGET_NON_VOTE.has(avant)
}

/** Statuts d'un exercice qui a dépassé le vote de son budget (cycle ci-dessus). */
const STATUTS_APRES_VOTE: ReadonlySet<StatutExercice> = new Set<StatutExercice>(['Voté', 'Répart. en cours', 'Réparti'])

export interface ResolutionsExercice {
  budget: string | null
  complement: string | null
  honoraires: string | null
  travaux: string | null
}

export interface SaisieExercice {
  /** D1 : le syndicat. */
  coproprieteId: string
  /** Désignation de l'exercice (l'année chez Gestéam). */
  nom: string
  ouverture: string
  cloture: string
  statut: StatutExercice
  statutIrc: StatutIrc
  /** Assemblée qui approuve le budget. */
  agId: string | null
  resolutions: ResolutionsExercice
  /**
   * Décision du 30/11/2026 (questions produit, F129) : trace de l'action « Clôturer l'exercice », posée par
   * cloturerExercice seulement ; absente : exercice non clôturé. Champ facultatif, sans index.
   */
  clotureTracee?: TraceClotureExercice
}

export type Exercice = SaisieExercice

/** Trace de l'action « Clôturer l'exercice » : qui, quand (décision du 30/11/2026, questions produit, F129). */
export interface TraceClotureExercice {
  /** Auteur de l'action. */
  par: string
  /** Date de l'action (AAAA-MM-JJ). */
  le: string
  /** Heure de l'action (HH:MM ou HH:MM:SS). */
  heure: string
}

const STATUT_CLOTURABLE: StatutExercice = 'Réparti'
const HEURE = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/

/**
 * Trace de clôture bien formée pour l'exercice : auteur, date et heure, et une date qui ne précède pas la date de clôture
 * de l'exercice (🔵 déduit : les comptes s'arrêtent à cette date, décret n° 2005-240, art. 5 ; la procédure de clôture ne
 * peut pas la devancer). Renvoie la trace nettoyée.
 */
function verifierTraceCloture({ nom, cloture }: Pick<Exercice, 'nom' | 'cloture'>, trace: TraceClotureExercice): TraceClotureExercice {
  const objet = `Clôture de l'exercice « ${nom.trim()} »`
  const par = typeof trace.par === 'string' ? trace.par.trim() : ''
  if (!par) throw new Error(`${objet} : auteur attendu.`)
  if (!estDateIsoValide(trace.le)) throw new Error(`${objet} : date invalide (${trace.le}), AAAA-MM-JJ attendu.`)
  if (typeof trace.heure !== 'string' || !HEURE.test(trace.heure)) throw new Error(`${objet} : heure invalide (${trace.heure}), HH:MM ou HH:MM:SS attendu.`)
  if (trace.le < cloture) throw new Error(`${objet} : un exercice ne se clôture pas avant sa date de clôture (${dateIsoVersFr(cloture)}).`)
  return { par, le: trace.le, heure: trace.heure }
}

/** L'action « Clôturer l'exercice » est tracée sur cet exercice. */
export const estExerciceCloture = (exercice: Pick<Exercice, 'clotureTracee'>): boolean => exercice.clotureTracee !== undefined

/**
 * Décision du 30/11/2026 (questions produit, F129) : action explicite « Clôturer l'exercice », tracée (qui, quand).
 * Possible seulement quand l'exercice est « Réparti » ; une fois faite, elle ne se refait pas (un exercice clos ne se
 * rouvre pas : J67, R121). Renvoie un nouvel exercice qui porte la trace ; l'enregistrement en base n'est pas fait ici.
 */
export function cloturerExercice(exercice: Exercice, trace: TraceClotureExercice): Exercice {
  const nom = exercice.nom.trim()
  const deja = exercice.clotureTracee
  if (deja) throw new Error(`Exercice « ${nom} » déjà clôturé le ${dateIsoVersFr(deja.le)} par ${deja.par} : un exercice clos ne se rouvre pas (J67, R121).`)
  if (exercice.statut !== STATUT_CLOTURABLE)
    throw new Error(
      `Clôture refusée : l'exercice « ${nom} » est « ${exercice.statut} » ; l'action « Clôturer l'exercice » n'est possible que pour un exercice « ${STATUT_CLOTURABLE} ».`,
    )
  return { ...exercice, clotureTracee: verifierTraceCloture(exercice, trace) }
}

/**
 * « Budget voté » : la seule définition du domaine. Les appels de provisions (appels-budget.echeancesBudget ; L. 1965
 * art. 14-1 : « budget voté ») et l'alerte de dépense (analytiques.budgetDeReference ; décision du 30/11/2026, questions
 * produit, F123) la lisent toutes deux : un budget sur lequel les provisions sont appelées est le budget de référence de
 * l'alerte. L'exercice est « Voté » ou au-delà ET porte la résolution qui approuve son budget. Un budget en préparation
 * (« Préparation », « Budgété ») n'est jamais voté ; un exercice réparti sans vote de son budget (J67, R103) n'a pas de
 * résolution, donc pas de budget voté.
 * L'assemblée (agId) n'est pas relue ici : changerStatutExercice l'exige au passage à « Voté », mais creerExercice admet
 * un exercice repris à « Voté » sans assemblée rattachée, et les provisions étaient déjà appelées sur un tel exercice.
 * À confirmer par le référent métier : exiger aussi l'assemblée, ou la décision de l'administrateur provisoire qui en
 * tient lieu, dans cette règle ou dès creerExercice.
 */
export function estBudgetVote({ statut, resolutions }: Pick<Exercice, 'statut' | 'resolutions'>): boolean {
  return STATUTS_APRES_VOTE.has(statut) && Boolean(resolutions.budget?.trim())
}

export function creerExercice(saisie: SaisieExercice): Exercice {
  if (!saisie.coproprieteId.trim()) throw new Error('Exercice sans syndicat : D1 rattache l’exercice à la copropriété.')
  for (const [champ, valeur] of [
    ['ouverture', saisie.ouverture],
    ['clôture', saisie.cloture],
  ] as const)
    if (!estDateIsoValide(valeur)) throw new Error(`Date d'${champ} invalide (${valeur}) : AAAA-MM-JJ attendu.`)
  if (saisie.cloture <= saisie.ouverture) throw new Error('Date de clôture antérieure ou égale à l’ouverture.')
  if (!(STATUTS_EXERCICE as readonly string[]).includes(saisie.statut)) throw new Error(`Statut d'exercice inconnu : « ${saisie.statut} ».`)
  if (!(STATUTS_IRC as readonly string[]).includes(saisie.statutIrc)) throw new Error(`Statut IRC inconnu : « ${saisie.statutIrc} ».`)
  if (saisie.clotureTracee === undefined) return { ...saisie, nom: saisie.nom.trim() }
  // F129 : une trace relue n'est admise que sur un exercice « Réparti », et bien formée.
  if (saisie.statut !== STATUT_CLOTURABLE)
    throw new Error(
      `Exercice « ${saisie.nom.trim()} » : trace de clôture sur un exercice « ${saisie.statut} » ; seule l'action « Clôturer l'exercice » la pose, sur un exercice « ${STATUT_CLOTURABLE} ».`,
    )
  return { ...saisie, nom: saisie.nom.trim(), clotureTracee: verifierTraceCloture(saisie, saisie.clotureTracee) }
}

/**
 * Fait avancer le statut d'une étape. « Voté » exige l'assemblée et la résolution du budget ; un budget jamais voté
 * (« Préparation », « Budgété ») passe aussi à « Répart. en cours » (J67, R103) ; « Non géré » ne s'applique qu'à un
 * exercice encore en préparation. Renvoie un nouvel exercice.
 */
export function changerStatutExercice(
  exercice: Exercice,
  nouveau: StatutExercice,
  { agId, resolutionBudget }: { agId?: string; resolutionBudget?: string } = {},
): Exercice {
  if (nouveau === 'Non géré') {
    if (exercice.statut !== 'Préparation') throw new Error('« Non géré » ne s’applique qu’à un exercice en préparation.')
    return { ...exercice, statut: nouveau }
  }
  if (!passageAdmis(exercice.statut, nouveau))
    throw new Error(`Changement refusé : « ${exercice.statut} » → « ${nouveau} » (une étape en avant seulement).`)
  if (nouveau !== 'Voté') return { ...exercice, statut: nouveau }
  const ag = agId ?? exercice.agId
  const resolution = resolutionBudget ?? exercice.resolutions.budget
  if (!ag?.trim()) throw new Error('Budget voté : rattacher l’assemblée générale qui l’approuve.')
  if (!resolution?.trim()) throw new Error('Budget voté : indiquer la résolution qui l’approuve.')
  return { ...exercice, statut: nouveau, agId: ag, resolutions: { ...exercice.resolutions, budget: resolution } }
}

export interface LigneBudget {
  cle: string
  /** Code du plan comptable, 5 caractères (ex. 61500). */
  compte: string
  rubrique: string
  prevuCentimes: number
}

export interface Budget {
  lignes: LigneBudget[]
  totalPrevuCentimes: number
}

const cleLigne = (l: Pick<LigneBudget, 'cle' | 'compte' | 'rubrique'>) => `${l.cle}|${l.compte}|${l.rubrique}`

export function creerBudget(lignes: LigneBudget[]): Budget {
  const vues = new Set<string>()
  for (const ligne of lignes) {
    if (!/^[0-9A-Z]{5}$/.test(ligne.compte)) throw new Error(`Compte « ${ligne.compte} » : code du plan sur 5 caractères attendu.`)
    if (!Number.isInteger(ligne.prevuCentimes) || ligne.prevuCentimes < 0)
      throw new Error(`Montant prévu invalide (${ligne.prevuCentimes}) : centimes entiers positifs attendus.`)
    const cle = cleLigne(ligne)
    if (vues.has(cle)) throw new Error(`Ligne de budget en doublon : ${ligne.cle} · ${ligne.compte} · ${ligne.rubrique}.`)
    vues.add(cle)
  }
  return { lignes, totalPrevuCentimes: lignes.reduce((s, l) => s + l.prevuCentimes, 0) }
}

export interface MouvementBudget {
  /** Numéro complet (<syndicat>.<plan>.<auxiliaire>.<repère>) ou code du plan seul. */
  compte: string
  cle: string
  rubrique: string
  sens: 'debit' | 'credit'
  montantCentimes: number
}

export interface LigneRealisee extends LigneBudget {
  realiseCentimes: number
  ecartCentimes: number
  /** Réalisé / prévu en %, une décimale ; 0 si rien n'est prévu. */
  tauxPct: number
  alerte: boolean
}

export interface RealiseBudget {
  lignes: LigneRealisee[]
  totalRealiseCentimes: number
  horsBudget: { cle: string; compte: string; rubrique: string; realiseCentimes: number }[]
}

const codePlan = (compte: string) => (compte.includes('.') ? compte.split('.')[1] : compte)

/** Réalisé par ligne (débits − crédits), écart au prévu, taux et alerte de dépassement (seuil de gestion, 100 % par défaut). */
export function realiseBudget(
  budget: Budget,
  mouvements: MouvementBudget[],
  { seuilAlertePct = 100 }: { seuilAlertePct?: number } = {},
): RealiseBudget {
  const realise = new Map<string, number>()
  for (const m of mouvements) {
    const cle = cleLigne({ cle: m.cle, compte: codePlan(m.compte), rubrique: m.rubrique })
    realise.set(cle, (realise.get(cle) ?? 0) + (m.sens === 'debit' ? m.montantCentimes : -m.montantCentimes))
  }
  const lignes = budget.lignes.map((ligne): LigneRealisee => {
    const realiseCentimes = realise.get(cleLigne(ligne)) ?? 0
    realise.delete(cleLigne(ligne))
    const tauxPct = ligne.prevuCentimes ? Math.round((realiseCentimes / ligne.prevuCentimes) * 1000) / 10 : 0
    return { ...ligne, realiseCentimes, ecartCentimes: ligne.prevuCentimes - realiseCentimes, tauxPct, alerte: tauxPct >= seuilAlertePct }
  })
  const horsBudget = [...realise.entries()].map(([cle, realiseCentimes]) => {
    const [cleRepartition, compte, rubrique] = cle.split('|')
    return { cle: cleRepartition, compte, rubrique, realiseCentimes }
  })
  return { lignes, totalRealiseCentimes: lignes.reduce((s, l) => s + l.realiseCentimes, 0), horsBudget }
}

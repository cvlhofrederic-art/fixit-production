import { repartirAuxPlusFortsRestes } from '@/lib/administrateur-judiciaire/domain/arrondis'
import { estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ReglementDebiteur } from '@/lib/administrateur-judiciaire/domain/decompte-contentieux'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import {
  cleDeRapprochement,
  payeurEstUnTiers,
  type CleRapprochement,
  type LigneReleve,
  type PropositionImputation,
} from '@/lib/administrateur-judiciaire/domain/import/releve-bancaire'
import { TYPE_APPEL_DE_LA_NATURE, type AvisAppels, type CleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import type { LigneMouvement } from '@/lib/administrateur-judiciaire/domain/traitements'
import { TYPE_APPEL_LIE_AU_MOUVEMENT, type TypeAppelLieAuMouvement } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Imputation des encaissements d'un copropriétaire sur les postes d'appel de son compte (cartographie Gestéam,
 * tranche 43 § 2 et § 8). Fonctions pures, montants en CENTIMES ENTIERS, dates ISO, sans écran.
 *
 * Gestéam — un encaissement (virement, chèque) crédite le compte 450 et s'impute ligne à ligne sur les « postes de
 * terme » du compte : appel de provisions, appel de fonds travaux…, chacun avec son dû et son payé ; un reliquat reste
 * « à imputer » ; la colonne « Ctx » marque une dette passée en contentieux.
 *
 * Ordre d'imputation (C. civ. art. 1342-10) : d'abord les postes que le débiteur DÉSIGNE en payant (s'il ne les solde
 * pas tous, la désignation ne s'applique que si le gestionnaire accepte ce paiement partiel — art. 1342-4 al. 1 ; à
 * défaut, imputation légale et signalement) ; à défaut de désignation, les dettes ÉCHUES (exigibles au plus tard le
 * jour de l'encaissement), la plus ancienne d'abord, et proportionnellement entre dettes de même ancienneté.
 * 🔵 Le critère légal intermédiaire — la dette « que le débiteur avait le plus d'intérêt d'acquitter » — ne se déduit
 * pas des données : il n'est pas appliqué automatiquement. Il ne doit jamais être saisi comme une désignation : seul le
 * débiteur désigne ; le gestionnaire ne se substitue pas à lui.
 * Reliquat : par défaut il reste « à imputer » au crédit du compte. Le terme profite au débiteur (art. 1305-3) : une
 * imputation sur des appels non échus (`imputerSurAVenir`) suppose sa volonté ; même alors, un appel de FONDS DE
 * TRAVAUX non échu n'est jamais servi d'office, ces sommes étant définitivement acquises au syndicat dès leur versement
 * (L. 1965 art. 14-2-1, III).
 * L'écriture reste celle de R7 (débit banque / crédit 450) ; chaque crédit porte l'appel d'origine (R8). Décision
 * du 17/11/2026 (J67, R104 ; arrêté du 14/03/2005, art. 10) : si l'AG a créé le sous-compte 450-1, les postes du budget
 * (appel du budget, régularisation des charges) y sont crédités, comme ils y ont été débités ; le reste et le reliquat
 * au 450, sans compensation entre les deux (art. 9).
 * Décision du 20/11/2026 (partie C, F110) : l'imputation d'un encaissement annulé (chèque impayé, virement reçu
 * retourné) est défaite, les postes payés redevenant dus à leur exigibilité d'origine (desimputerEncaissement ;
 * l'écriture contraire : encaissements-pieces.annulerEncaissement).
 * Décision du 24/11/2026 (#825, question 1) : la dette reprise du solde dû de l'ancienne fiche (`repriseDeSolde`,
 * reprise-soldes.ts) est servie en premier, avant les dettes échues. À VALIDER par le référent métier (choix fait en
 * codant, question 5 de la PR « reprise des soldes ») : les postes que le débiteur désigne passent avant elle (C. civ.
 * art. 1342-10, al. 1) ; et (question 7) elle passe aussi avant un appel exigible avant le relevé de la fiche, ce que la
 * base refuse d'encaisser (db/encaissements.ts).
 */

export interface PosteDette {
  id: string
  /** Compte copropriétaire (450) débiteur du poste. */
  compteId: string
  /** Échéance d'appel d'origine ; null pour une dette sans appel (reprise de solde). */
  appelId: string | null
  typeAppel: TypeAppelLieAuMouvement | null
  libelle: string
  exigibilite: string
  montantCentimes: number
  regleCentimes: number
  /** Dette passée en contentieux (colonne « Ctx » de Gestéam). */
  contentieux: boolean
  /** Lot dont la quote-part fait le poste (postesDepuisAvis). */
  lotId?: string | null
  /** Code de la clé de répartition (postesDepuisAvis). */
  cle?: string | null
  /** Base : montant de l'échéance réparti (Gestéam « Base € »). */
  baseCentimes?: number | null
  /** Tantièmes du lot et total de la clé au moment de l'appel (Gestéam « Taux n / total »). */
  tantiemes?: { lot: number; total: number } | null
  /**
   * Motif qui exclut le poste de la procédure de l'art. 19-2 (J3) : provision de l'art. 43, al. 2 (J67, R98) ; absent :
   * rien ne l'exclut ici. Lu par le contentieux depuis le 01/12/2026 : recouvrement.partagerPostesArt19_2 sépare ces postes,
   * postes-creance.controlerMiseEnDemeure19_2 alerte quand une mise en demeure de l'art. 19-2 les vise.
   */
  horsArt19_2?: string
  /**
   * J67, R104 : poste porté par le compte du budget (450-1 si l'AG l'a créé) sans être un appel « Budget » : la
   * régularisation des charges (regularisation-charges.postesRegularisation). Un appel « Budget » l'est toujours.
   */
  compteBudget?: boolean
  /**
   * Code du plan du compte 450 que l'appel a débité pour ce poste : « 45000 », ou le 450-1 du budget (J67, R104), relu de
   * la pièce d'appel (postes-comptes.ts). Présent : l'encaissement crédite ce compte-là, quel que soit le réglage des
   * sous-comptes passé à l'écriture (arrêté du 14/03/2005, art. 9 : aucune compensation entre le 450 et le 450-1 ; un 450-1
   * créé en cours d'année laisse les appels antérieurs au 45000). Absent : le réglage passé à l'écriture s'applique.
   */
  planCompte?: string
  /**
   * Décision du 24/11/2026 (#825, question 1) : dette reprise du solde dû de l'ancienne fiche (reprise-soldes.ts), servie
   * en premier, quelle que soit son exigibilité ; après les postes que le débiteur désigne (à valider : reprise-soldes.ts).
   */
  repriseDeSolde?: true
}

/** J67, R104 : poste porté par le compte du budget (450-1 si l'AG l'a créé) : appel du budget, régularisation des charges. */
export const estPosteDuBudget = (poste: Pick<PosteDette, 'typeAppel' | 'compteBudget'>): boolean => poste.typeAppel === 'Budget' || poste.compteBudget === true

/** J67, R98 : D. 1967 art. 43, al. 2, dernière phrase. */
export const MOTIF_HORS_19_2_ART_43 =
  "provision appelée sur le budget de l'exercice précédent, le budget n'étant voté qu'en cours d'exercice : « La procédure prévue à l'article 19-2 [...] ne s'applique pas à cette situation » (D. 1967 art. 43, al. 2 ; J67, R98)"

/**
 * Postes de terme tirés de l'avis d'appel (repartition-appels.avisDAppel ; Gestéam : l'avis se décompose en postes —
 * clé, lot, base, taux, total, réglé, solde — tranches 30 et 43 § 8) : un poste par compte, échéance et lot, non réglé,
 * hors contentieux. Comme traitementAppelDeFonds, refuse un avis qui porte des anomalies : un poste n'existe que pour un
 * appel qui peut être écrit au compte 450. Une quote-part nulle ne fait pas de poste. Avec les clés du syndicat, le poste
 * porte aussi les tantièmes du lot et le total de la clé. C'est l'entrée de imputerEncaissement(s).
 */
export function postesDepuisAvis(avis: AvisAppels, cles: CleRepartition[] = []): PosteDette[] {
  if (avis.anomalies.length > 0) throw new Error(`Postes non créés : ${avis.anomalies.length} anomalie(s) de l'avis à lever d'abord.`)
  const echeances = new Map<string, AvisAppels['echeances'][number]>()
  for (const e of avis.echeances) {
    if (echeances.has(e.id)) throw new Error(`Avis incohérent : échéance « ${e.id} » en double.`)
    echeances.set(e.id, e)
  }
  return avis.parCompte.flatMap((compte) =>
    compte.lignes.flatMap((ligne) => {
      const echeance = echeances.get(ligne.echeanceId)
      if (!echeance) throw new Error(`Avis incohérent : échéance « ${ligne.echeanceId} » absente de l'avis.`)
      if (ligne.centimes === 0) return []
      const cle = cles.find((c) => c.id === echeance.cleId)
      const lot = cle?.lots.find((l) => l.lotId === ligne.lotId)
      return [
        {
          id: `${echeance.id}:${ligne.lotId}`,
          compteId: compte.compteId,
          appelId: echeance.id,
          typeAppel: TYPE_APPEL_DE_LA_NATURE[echeance.nature],
          libelle: echeance.libelle,
          exigibilite: echeance.exigibilite,
          montantCentimes: ligne.centimes,
          regleCentimes: 0,
          contentieux: false,
          lotId: ligne.lotId,
          cle: ligne.cle,
          baseCentimes: echeance.montantCentimes,
          tantiemes: cle && lot ? { lot: lot.tantiemes, total: cle.totalTantiemes } : null,
          ...(echeance.provisionArt43 ? { horsArt19_2: MOTIF_HORS_19_2_ART_43 } : {}),
        },
      ]
    }),
  )
}

export interface Encaissement {
  id: string
  /** Compte copropriétaire crédité. */
  compteId: string
  date: string
  montantCentimes: number
  /** Postes que le débiteur désigne en payant, dans l'ordre (C. civ. art. 1342-10, al. 1). */
  postesDesignes?: string[]
  /** Le gestionnaire accepte une désignation qui ne solde pas les postes désignés (C. civ. art. 1342-4, al. 1). */
  designationPartielleAcceptee?: boolean
  /** Payeur lu sur la pièce (détenteur du compte émetteur) : il peut être un tiers qui paie pour le copropriétaire. */
  payeur?: string | null
  /** Clé de rapprochement retenue à l'import du relevé (compte, copropriété, mandat, règle, payeur). */
  cleRapprochement?: CleRapprochement | null
}

/** Candidat d'une proposition de relevé : le compte copropriétaire qu'il désigne est obligatoire (clé de rapprochement). */
type CandidatReleve = { nom: string; solde: number; compteId: string; coproprieteId?: string | null; mandatId?: string | null }

/** Compte choisi par le gestionnaire à la place de la proposition (ou faute de proposition). */
export interface CompteChoisi {
  id: string
  nom: string
  coproprieteId?: string | null
  mandatId?: string | null
}

function cleDuChoix(proposition: PropositionImputation<LigneReleve, CandidatReleve>, compte: CompteChoisi, payeur: string | null): CleRapprochement {
  const { candidat } = proposition
  return {
    regle: candidat ? `Choix du gestionnaire (proposition écartée : ${candidat.compteId}).` : 'Choix du gestionnaire (aucune proposition).',
    confiance: 'manuelle',
    compteId: compte.id,
    coproprieteId: compte.coproprieteId ?? null,
    mandatId: compte.mandatId ?? null,
    payeur,
    payeurTiers: payeurEstUnTiers(payeur, compte.nom),
  }
}

/**
 * Encaissement créé depuis une ligne de relevé (point 40 du bilan 2 ; Gestéam, tranche 43 § 2) : le compte crédité est
 * celui de la proposition retenue, ou celui que le gestionnaire choisit ; la clé de rapprochement et le payeur sont
 * gardés sur l'encaissement. Montant de la ligne en euros, converti en centimes entiers.
 */
export function encaissementDepuisReleve({
  id,
  proposition,
  payeur = null,
  compteChoisi = null,
}: {
  id: string
  proposition: PropositionImputation<LigneReleve, CandidatReleve>
  payeur?: string | null
  compteChoisi?: CompteChoisi | null
}): Encaissement {
  const { ligne } = proposition
  if (!estDateIsoValide(ligne.date)) throw new Error(`Date de la ligne de relevé invalide (${ligne.date}) : AAAA-MM-JJ attendu.`)
  if (!Number.isFinite(ligne.montant)) throw new Error(`Montant de la ligne de relevé invalide (${ligne.montant}).`)
  const montantCentimes = Math.round(ligne.montant * 100)
  if (montantCentimes <= 0)
    throw new Error(`Ligne de relevé de ${formatEurosCentimes(ligne.montant)} : seul un crédit (montant positif) est un encaissement.`)
  const payeurLu = payeur?.trim() || null
  const propose = cleDeRapprochement(proposition, { payeur: payeurLu })
  const choixManuel = compteChoisi !== null && compteChoisi.id !== propose?.compteId
  const cle = choixManuel ? cleDuChoix(proposition, compteChoisi, payeurLu) : propose
  if (!cle?.compteId) throw new Error('Aucun compte copropriétaire retenu pour cet encaissement : choisir le compte à créditer.')
  return { id, compteId: cle.compteId, date: ligne.date, montantCentimes, payeur: payeurLu, cleRapprochement: cle }
}

export interface LigneImputation {
  posteId: string
  montantCentimes: number
}

export interface ResultatImputation {
  encaissementId: string
  lignes: LigneImputation[]
  /** Reliquat non imputé, laissé au crédit du compte. */
  resteAImputerCentimes: number
  /** Postes désignés ignorés parce que déjà soldés (en lot seulement : un encaissement antérieur les a réglés). */
  designationsIgnorees: string[]
  /** Désignation partielle non acceptée : l'imputation légale s'est appliquée à la place. */
  designationPartielleRefusee: boolean
  /** Tous les postes reçus, réglés mis à jour (les postes reçus ne sont pas modifiés). */
  postes: PosteDette[]
}

export interface OptionsImputation {
  /**
   * Après les dettes échues, imputer le reliquat sur les appels à venir (par défaut : NON, il reste à imputer). Les
   * appels de fonds de travaux non échus ne sont jamais servis d'office.
   */
  imputerSurAVenir?: boolean
}

interface OptionsInternes extends OptionsImputation {
  /** En lot : ignorer (et signaler) la désignation d'un poste déjà soldé au lieu de la refuser. */
  ignorerDesignationsSoldees?: boolean
}

export const soldePoste = (poste: PosteDette): number => poste.montantCentimes - poste.regleCentimes

const verifierDate = (libelle: string, date: string): void => {
  if (!estDateIsoValide(date)) throw new Error(`Date invalide pour ${libelle} (${date}) : AAAA-MM-JJ attendu.`)
}

function verifierPostes(postes: PosteDette[]): void {
  const vus = new Set<string>()
  for (const poste of postes) {
    if (vus.has(poste.id)) throw new Error(`Poste en double (id=${poste.id}).`)
    vus.add(poste.id)
    verifierDate(`le poste ${poste.id}`, poste.exigibilite)
    if (!Number.isInteger(poste.montantCentimes) || poste.montantCentimes <= 0)
      throw new Error(`Montant du poste ${poste.id} invalide (${poste.montantCentimes}) : centimes entiers > 0 attendus.`)
    if (!Number.isInteger(poste.regleCentimes) || poste.regleCentimes < 0 || poste.regleCentimes > poste.montantCentimes)
      throw new Error(`Réglé du poste ${poste.id} invalide (${poste.regleCentimes}) : entre 0 et le montant du poste.`)
    if (poste.typeAppel !== null && !TYPE_APPEL_LIE_AU_MOUVEMENT.includes(poste.typeAppel))
      throw new Error(`Type d'appel inconnu : « ${poste.typeAppel} ».`)
    if ((poste.appelId === null) !== (poste.typeAppel === null))
      throw new Error(`Poste ${poste.id} : appel d'origine et type d'appel vont ensemble (R8), l'un manque.`)
    if (poste.planCompte !== undefined && !/^450\d\d$/.test(poste.planCompte))
      throw new Error(`Poste ${poste.id} : compte débité par l'appel « ${poste.planCompte} », code de plan 450xx attendu.`)
  }
}

function verifierEncaissement(encaissement: Encaissement): void {
  verifierDate(`l'encaissement ${encaissement.id}`, encaissement.date)
  if (!Number.isInteger(encaissement.montantCentimes) || encaissement.montantCentimes <= 0)
    throw new Error(`Montant de l'encaissement ${encaissement.id} invalide (${encaissement.montantCentimes}) : centimes entiers > 0 attendus.`)
  const designes = encaissement.postesDesignes ?? []
  if (new Set(designes).size !== designes.length) throw new Error('Un même poste est désigné deux fois.')
}

/** Postes désignés par le débiteur, contrôlés (existants, du compte crédité) ; soldés : refusés, ou ignorés en lot. */
function postesDesignes(
  encaissement: Encaissement,
  postes: PosteDette[],
  ignorerSoldes: boolean,
): { retenus: PosteDette[]; ignores: string[] } {
  const retenus: PosteDette[] = []
  const ignores: string[] = []
  for (const id of encaissement.postesDesignes ?? []) {
    const poste = postes.find((p) => p.id === id)
    if (!poste) throw new Error(`Poste désigné inconnu (id=${id}).`)
    if (poste.compteId !== encaissement.compteId) throw new Error(`Le poste désigné ${id} appartient à un autre compte.`)
    if (soldePoste(poste) > 0) retenus.push(poste)
    else if (ignorerSoldes) ignores.push(id)
    else throw new Error(`Le poste désigné ${id} est déjà soldé.`)
  }
  return { retenus, ignores }
}

/** Groupes de postes de même exigibilité, du plus ancien au plus récent. */
function groupesParAnciennete(postes: PosteDette[]): PosteDette[][] {
  const groupes = new Map<string, PosteDette[]>()
  for (const poste of postes) groupes.set(poste.exigibilite, [...(groupes.get(poste.exigibilite) ?? []), poste])
  return [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, groupe]) => groupe)
}

/** Répartit `montant` entre des soldes au prorata (plus forts restes) ; au-delà du total, chacun est soldé. */
const repartirAuProrata = (montant: number, soldes: number[]): number[] =>
  montant >= soldes.reduce((s, x) => s + x, 0) ? [...soldes] : repartirAuxPlusFortsRestes(montant, soldes)

function imputerAvecOptions(
  encaissement: Encaissement,
  postes: PosteDette[],
  { imputerSurAVenir = false, ignorerDesignationsSoldees = false }: OptionsInternes,
): ResultatImputation {
  verifierEncaissement(encaissement)
  verifierPostes(postes)
  const regles = new Map(postes.map((p) => [p.id, p.regleCentimes]))
  const solde = (p: PosteDette) => p.montantCentimes - (regles.get(p.id) ?? 0)
  const lignes: LigneImputation[] = []
  let disponible = encaissement.montantCentimes
  const imputer = (poste: PosteDette, montant: number) => {
    if (montant <= 0) return
    regles.set(poste.id, (regles.get(poste.id) ?? 0) + montant)
    lignes.push({ posteId: poste.id, montantCentimes: montant })
    disponible -= montant
  }

  const designes = postesDesignes(encaissement, postes, ignorerDesignationsSoldees)
  const totalDesigne = designes.retenus.reduce((s, p) => s + solde(p), 0)
  const designationPartielleRefusee =
    designes.retenus.length > 0 && disponible < totalDesigne && encaissement.designationPartielleAcceptee !== true
  if (!designationPartielleRefusee) for (const poste of designes.retenus) imputer(poste, Math.min(disponible, solde(poste)))

  const ouverts = postes.filter((p) => p.compteId === encaissement.compteId && solde(p) > 0)
  const reprises = ouverts.filter((p) => p.repriseDeSolde === true)
  const appels = ouverts.filter((p) => p.repriseDeSolde !== true)
  const echus = appels.filter((p) => p.exigibilite <= encaissement.date)
  const aVenir = imputerSurAVenir
    ? appels.filter((p) => p.exigibilite > encaissement.date && p.typeAppel !== 'Fonds travaux')
    : []
  for (const groupe of [reprises, ...groupesParAnciennete(echus), ...groupesParAnciennete(aVenir)]) {
    if (disponible === 0) break
    const parts = repartirAuProrata(disponible, groupe.map(solde))
    groupe.forEach((poste, i) => imputer(poste, parts[i]))
  }

  return {
    encaissementId: encaissement.id,
    lignes,
    resteAImputerCentimes: disponible,
    designationsIgnorees: designes.ignores,
    designationPartielleRefusee,
    postes: postes.map((p) => ({ ...p, regleCentimes: regles.get(p.id) ?? p.regleCentimes })),
  }
}

/** Impute un encaissement sur les postes du compte crédité ; renvoie les lignes, le reliquat et les postes mis à jour. */
export const imputerEncaissement = (
  encaissement: Encaissement,
  postes: PosteDette[],
  options: OptionsImputation = {},
): ResultatImputation => imputerAvecOptions(encaissement, postes, options)

/**
 * Impute plusieurs encaissements dans l'ordre des dates — à date égale, dans l'ordre reçu (ordre du relevé) —, chacun
 * sur les soldes laissés par le précédent. La désignation d'un poste déjà soldé par un encaissement antérieur est
 * ignorée et signalée (`designationsIgnorees`). Les reliquats non imputés sont cumulés (`creditAImputerCentimes`).
 */
export function imputerEncaissements(
  encaissements: Encaissement[],
  postes: PosteDette[],
  options: OptionsImputation = {},
): { resultats: ResultatImputation[]; postes: PosteDette[]; creditAImputerCentimes: number } {
  if (new Set(encaissements.map((e) => e.id)).size !== encaissements.length) throw new Error('Encaissement compté deux fois.')
  verifierPostes(postes)
  const ordonnes = [...encaissements].sort((a, b) => a.date.localeCompare(b.date))
  const resultats: ResultatImputation[] = []
  let courants = postes.map((p) => ({ ...p }))
  for (const encaissement of ordonnes) {
    const resultat = imputerAvecOptions(encaissement, courants, { ...options, ignorerDesignationsSoldees: true })
    resultats.push(resultat)
    courants = resultat.postes
  }
  const creditAImputerCentimes = resultats.reduce((s, r) => s + r.resteAImputerCentimes, 0)
  return { resultats, postes: courants, creditAImputerCentimes }
}

/**
 * R7 + R8 — écriture de l'encaissement imputé : débit banque du montant ; crédit du compte copropriétaire, une ligne par
 * poste imputé portant l'appel d'origine quand il est connu, plus le reliquat sans origine. Les postes sont lus dans le
 * résultat d'imputation lui-même. J67, R104 : avec le 450-1 créé par l'AG (`compteBudget`), les postes du budget
 * (estPosteDuBudget) y sont crédités, comme ils y ont été débités ; le reste et le reliquat au compte copropriétaire.
 * Un poste qui porte le compte débité par son appel (`planCompte`) est crédité à ce compte-là (`compteDuPlan` en donne le
 * numéro), quel que soit `compteBudget` ; sans `compteDuPlan`, un tel poste est refusé plutôt que crédité ailleurs.
 */
export function mouvementsEncaissementImpute({
  encaissement,
  resultat,
  compteBanque,
  compteCoproprietaire,
  compteBudget = null,
  compteDuPlan = null,
}: {
  encaissement: Encaissement
  resultat: ResultatImputation
  compteBanque: string
  compteCoproprietaire: string
  /** J67, R104 : 450-1 du compte, si l'AG l'a créé ; absent : tout au compte copropriétaire. */
  compteBudget?: string | null
  /** Numéro du compte 450 du copropriétaire pour un code de plan (45000 ou sous-compte) : pour les postes à `planCompte`. */
  compteDuPlan?: ((planCode: string) => string) | null
}): LigneMouvement[] {
  if (resultat.encaissementId !== encaissement.id) throw new Error("Le résultat d'imputation ne correspond pas à l'encaissement.")
  const impute = resultat.lignes.reduce((s, l) => s + l.montantCentimes, 0)
  if (impute + resultat.resteAImputerCentimes !== encaissement.montantCentimes)
    throw new Error("Résultat d'imputation incohérent : imputé + reste ≠ montant de l'encaissement.")
  const compteCredite = (poste: PosteDette): string => {
    if (poste.planCompte === undefined) return compteBudget && estPosteDuBudget(poste) ? compteBudget : compteCoproprietaire
    if (!compteDuPlan) throw new Error(`Poste ${poste.id} : il porte le compte débité par son appel (${poste.planCompte}) ; numéro de ce compte attendu (compteDuPlan).`)
    return compteDuPlan(poste.planCompte)
  }
  const credits: LigneMouvement[] = resultat.lignes.map((ligne) => {
    const poste = resultat.postes.find((p) => p.id === ligne.posteId)
    if (!poste) throw new Error(`Poste imputé introuvable (id=${ligne.posteId}).`)
    const origine =
      poste.appelId && poste.typeAppel ? { origine: { type: 'appel' as const, appelId: poste.appelId, typeAppel: poste.typeAppel } } : {}
    return { compte: compteCredite(poste), sens: 'credit', montantCentimes: ligne.montantCentimes, ...origine }
  })
  if (resultat.resteAImputerCentimes > 0)
    credits.push({ compte: compteCoproprietaire, sens: 'credit', montantCentimes: resultat.resteAImputerCentimes })
  return [{ compte: compteBanque, sens: 'debit', montantCentimes: encaissement.montantCentimes }, ...credits]
}

/**
 * Décision du 20/11/2026 (partie C, F110) — désimputation d'un encaissement annulé : chaque poste qu'il a réglé redevient
 * dû de la part imputée et garde son exigibilité d'origine ; rien d'autre ne change, les postes reçus ne sont pas
 * modifiés. `postes` est l'état courant des postes, celui d'après l'imputation (et des imputations suivantes). Refuse un
 * poste imputé absent, ou dont le réglé est inférieur à la part à défaire. Elle servira aussi, plus tard, à l'annulation
 * d'un appel réglé en partie (F105).
 */
export function desimputerEncaissement(resultat: ResultatImputation, postes: PosteDette[]): PosteDette[] {
  verifierPostes(postes)
  const aDefaire = new Map<string, number>()
  for (const ligne of resultat.lignes) aDefaire.set(ligne.posteId, (aDefaire.get(ligne.posteId) ?? 0) + ligne.montantCentimes)
  for (const [posteId, montant] of aDefaire) {
    const poste = postes.find((p) => p.id === posteId)
    if (!poste) throw new Error(`Désimputation de l'encaissement ${resultat.encaissementId} : poste imputé ${posteId} introuvable.`)
    if (poste.regleCentimes < montant)
      throw new Error(
        `Désimputation de l'encaissement ${resultat.encaissementId} : réglé du poste ${posteId} (${poste.regleCentimes} centimes) inférieur à la part imputée (${montant} centimes) ; passer l'état des postes après l'imputation.`,
      )
  }
  return postes.map((p) => ({ ...p, regleCentimes: p.regleCentimes - (aDefaire.get(p.id) ?? 0) }))
}

/**
 * Pour le décompte du contentieux d'un compte (`decompte-contentieux.ts`) : la part de chaque encaissement de ce compte
 * imputée sur ses postes en contentieux, sous forme de règlements du débiteur. Les encaissements sans part contentieuse
 * sont omis. Le tri entre règlements antérieurs et postérieurs à l'arrêté de la demande ou du jugement se fait dans
 * `calculerDecompte`.
 */
export function reglementsSurContentieux(
  resultats: ResultatImputation[],
  encaissements: Encaissement[],
  postes: PosteDette[],
  compteId: string,
): ReglementDebiteur[] {
  const enContentieux = new Set(postes.filter((p) => p.contentieux && p.compteId === compteId).map((p) => p.id))
  return resultats.flatMap((resultat) => {
    const encaissement = encaissements.find((e) => e.id === resultat.encaissementId)
    if (!encaissement) throw new Error(`Encaissement introuvable (id=${resultat.encaissementId}).`)
    if (encaissement.compteId !== compteId) return []
    const montantCentimes = resultat.lignes
      .filter((l) => enContentieux.has(l.posteId))
      .reduce((s, l) => s + l.montantCentimes, 0)
    return montantCentimes > 0 ? [{ id: encaissement.id, date: encaissement.date, montantCentimes }] : []
  })
}

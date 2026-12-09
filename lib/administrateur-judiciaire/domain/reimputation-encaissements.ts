import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { FAMILLE_CORRECTION_MOUVEMENTS } from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import {
  desimputerEncaissement,
  imputerEncaissements,
  soldePoste,
  type Encaissement,
  type LigneImputation,
  type PosteDette,
} from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { lignesEcrites, type ImputationEcrite } from '@/lib/administrateur-judiciaire/domain/postes-comptes'
import { creerTraitement, type LigneMouvement, type OrigineMouvement, type Traitement } from '@/lib/administrateur-judiciaire/domain/traitements'

/**
 * Réimputation des encaissements d'un compte copropriétaire dans l'ordre des dates, quand un paiement est saisi en retard
 * (décision du 24/11/2026, question 6, option 3 : « réimputer les encaissements du compte dans l'ordre des dates, par un
 * reclassement interne au compte 450, sans toucher à la banque »), et, depuis les décisions du 30/11/2026 (page de
 * validation de la réimputation, recommandations acceptées par le référent métier), quand un encaissement suivi d'autres
 * est rejeté par la banque (questions 9 et 10) ou annulé pour erreur de saisie (question 8) : les encaissements qui le
 * suivent sont rejoués sans lui. Fonctions pures, montants en CENTIMES ENTIERS, dates ISO, sans écran ni base : la
 * lecture, les contrôles de date et l'écriture sont dans db/encaissements.ts, qui porte la conception (point 6) et la
 * liste des décisions.
 *
 * Fondement : C. civ. art. 1342-10 et arrêté du 14/03/2005, art. 9 (les versements sont affectés, à défaut d'indication
 * contraire, à la dette la plus ancienne). 🔵 Déduit : l'imputation légale opère à chaque paiement, sur les dettes échues
 * au jour de ce paiement ; une imputation écrite sans connaître un paiement antérieur est une constatation inexacte, que
 * le rejeu rectifie. Application mécanique : aucun choix de destination n'est offert à l'appelant.
 *
 * CONCEPTION
 * 1. Ordre des encaissements d'un compte (ordreDesEncaissements) : date, puis numéro de la pièce d'origine (séquence
 *    unique du cabinet, strictement croissante), puis rang dans le lot, puis identifiant. Jamais l'horodatage : deux lots
 *    du même jour peuvent être écrits dans la même milliseconde.
 * 2. Suffixe : les encaissements NON annulés du compte, de date STRICTEMENT postérieure à celle du paiement en retard (le
 *    même jour, ils restent avant : l'ordre de saisie fait foi). L'appelant le compose.
 * 3. postesSansSuffixe : les postes relus, moins les lignes courantes de chaque encaissement du suffixe.
 * 4. Garde du rejeu à blanc (verifierRejeuABlanc) : chaque encaissement du suffixe est rejoué SANS le paiement en retard,
 *    un à la fois, à SA date, avec ses postes désignés, sa désignation partielle acceptée et sa demande d'imputation sur
 *    l'à-venir. Si ce rejeu ne redonne pas son imputation courante (montant par poste, reliquat, désignations ignorées,
 *    désignation partielle refusée, part d'une désignation devenue sans objet), la réimputation est REFUSÉE et le refus
 *    nomme l'encaissement et dit pourquoi ; une erreur levée pendant ce rejeu (poste désigné inconnu) est rendue comme ce
 *    refus, avec sa cause, sauf une erreur de programmation (TypeError, RangeError, ReferenceError), relancée telle
 *    quelle : une anomalie technique ne passe pas pour un refus métier. Les refus attendus de la réimputation sont des
 *    RefusDeReimputation : l'appelant qui poursuit malgré un refus (rejet de la banque) ne retient qu'eux.
 *    Toute différence constatée après le vrai rejeu est donc due au seul paiement en retard (ou au
 *    seul encaissement annulé). Décision du 30/11/2026 (question 4) : ce refus est gardé jusqu'à la décision sur la
 *    réimputation du reliquat (F105). Cas que cette garde refuse : appel écrit après coup mais exigible avant la date de
 *    l'encaissement ; encaissement « à imputer sur l'à-venir » suivi d'un appel écrit après coup ; encaissement antérieur
 *    annulé sans que les suivants aient été réimputés (annulations antérieures à la décision du 30/11/2026, ou
 *    réimputation d'office impossible) ; poste désigné disparu (appel annulé).
 * 5. Vrai rejeu (rejouerSuffixe) : depuis les postes laissés par le ou les paiements en retard (imputés par l'appelant à
 *    leur date : seules les dettes échues ce jour-là), chaque encaissement du suffixe à SA date, dans l'ordre.
 * 6. Désignation du débiteur (C. civ. art. 1342-10, al. 1 : elle prime, et seul le débiteur désigne). Décision du
 *    30/11/2026 (question 5, comme le recommande le rapport de droit du 25/11/2026) : quand la désignation a joué, la
 *    somme que le débiteur a affectée aux postes désignés leur reste affectée, dans l'ordre désigné, à hauteur de ce qui
 *    leur reste dû au rejeu ; la part qui ne les trouve plus (poste soldé ou entamé par le paiement en retard) reste en
 *    reliquat « à imputer », au crédit du compte (45000, sans appel d'origine), et n'est JAMAIS portée d'office sur une
 *    autre dette ; le reste du paiement, que le débiteur n'avait pas affecté, suit la règle légale. L'imputation rejouée
 *    garde la somme affectée et la part sans objet (ImputationEcrite.designation) : un rejeu ultérieur les retrouve, et la
 *    désignation reprend son poste s'il redevient dû (rejet de la banque du paiement en retard). 🔴 Non établi : aucun
 *    texte lu ne dit expressément ce que devient une désignation devenue sans objet. 🔵 Lecture contraire possible :
 *    l'arrêté du 14/03/2005, art. 9, affecte les versements, « à défaut d'indication contraire », à la dette la plus
 *    ancienne ; on peut y lire la règle qui reprend quand la désignation ne trouve plus son objet (détail et
 *    conséquence pour les relances : db/encaissements.ts, écarts au rapport de droit). C'est une décision du référent
 *    métier.
 *    🔵 Choix fait en codant, à soumettre : la somme désignée est celle que la SAISIE a affectée aux postes désignés
 *    (sommeDesignee), plafonnée par ce qu'ils pouvaient alors recevoir. Si un poste désigné redevient PLUS dû qu'à la
 *    saisie (rejet de la banque ou annulation pour erreur d'un encaissement antérieur qui l'avait entamé), le rejeu ne
 *    l'augmente pas : le poste désigné peut rester dû alors que le paiement le couvrait, le reste du paiement suivant
 *    la règle légale, au besoin vers une dette plus ancienne ; et le paiement partiel (art. 1342-4) n'est pas
 *    recontrôlé au rejeu (`designationPartielleRefusee` reste faux). Ce cas est hors de la lettre de la question 5,
 *    qui vise un poste « soldé ou entamé ».
 *    Hors de cette décision, refus gardé : une désignation qui N'AVAIT PAS joué (paiement partiel non accepté,
 *    art. 1342-4, ou poste déjà soldé à la saisie) et dont le signalement changerait au rejeu (elle jouerait, ou un autre
 *    poste désigné serait soldé). Refusée avant et après, elle ne refuse rien ; la part imputée par la règle légale bouge.
 * 7. Lignes du reclassement (mouvementsReclassement), par encaissement réimputé : crédits d'avant et d'après comparés par
 *    clé (numéro du compte 450 de la ligne, calculé comme imputation-encaissements.mouvementsEncaissementImpute le fait,
 *    planCompte compris ; appel d'origine ; le reliquat au 45000 du compte, sans origine), agrégés par clé (deux lots d'un
 *    même appel). Écart négatif : DÉBIT du 450 avec l'origine perdue ; positif : CRÉDIT avec l'origine gagnée ; nul :
 *    aucune ligne. Équilibré par encaissement, le compte copropriétaire en lien sur chaque ligne, AUCUNE ligne 512.
 *    Insérer un paiement antérieur ne peut qu'augmenter le reliquat d'un encaissement postérieur ; le retrait d'un
 *    encaissement annulé (décision du 30/11/2026, questions 8 à 10) peut le diminuer : le 45000 est alors débité sans
 *    origine, et le poste retrouvé crédité avec la sienne.
 * 8. Postes appelés après un encaissement du suffixe mais exigibles avant sa date : la garde du rejeu à blanc refuse
 *    (point 4 ; décision du 30/11/2026, question 4).
 * 9. Réimputation qui ne déplace l'imputation qu'entre les lots d'un même appel (décision du 30/11/2026, question 18) :
 *    mouvementsReclassement ne rend aucune ligne (même compte 450, même appel d'origine) ; l'appelant met à jour
 *    l'imputation gardée sans pièce (db/encaissements.ts).
 */

/** Encaissement du suffixe à rejouer : tel qu'il a été saisi, et son imputation courante. */
export interface EncaissementARejouer {
  /** Date, montant, postes désignés et désignation partielle acceptée de la saisie. */
  encaissement: Encaissement
  /** Imputation courante, avec la demande d'imputation sur l'à-venir (`imputerSurAVenir`). */
  courante: ImputationEcrite
}

/** Résultat du vrai rejeu d'un encaissement du suffixe. */
export interface Rejeu {
  encaissementId: string
  /** Imputation courante avant la réimputation. */
  avant: ImputationEcrite
  /** Imputation après l'insertion du paiement en retard. */
  apres: ImputationEcrite
  /** Faux : le paiement en retard ne change rien à cet encaissement (ni ligne de reclassement, ni mise à jour). */
  change: boolean
}

type EncaissementOrdonne = { id: string; date: string; traitementId: string | null; rang?: number }

/**
 * Ordre des encaissements d'un compte : date, numéro de la pièce d'origine (`numeros` : numéro par identifiant de pièce ;
 * une pièce absente passe après les pièces numérotées), rang dans le lot, identifiant.
 */
export function ordreDesEncaissements(numeros: ReadonlyMap<string, number>): (a: EncaissementOrdonne, b: EncaissementOrdonne) => number {
  const numeroDe = (e: EncaissementOrdonne): number => (e.traitementId === null ? undefined : numeros.get(e.traitementId)) ?? Number.MAX_SAFE_INTEGER
  return (a, b) => a.date.localeCompare(b.date) || numeroDe(a) - numeroDe(b) || (a.rang ?? 0) - (b.rang ?? 0) || a.id.localeCompare(b.id)
}

const eurosDe = (centimes: number): string => formatEurosCentimes(centimes / 100)
const nommer = (e: Encaissement): string => `Encaissement ${e.id} du ${dateIsoVersFr(e.date)}`
/** Fin commune des refus de la réimputation (domaine et db/encaissements.ts). */
export const SUITE_REFUS_REIMPUTATION = "Réimputation refusée, rien n'est écrit"

/**
 * Refus ATTENDU de la réimputation : garde du rejeu à blanc, désignation qui n'avait pas joué, compte en écart
 * (db/encaissements.ts). L'appelant qui poursuit malgré un refus (rejet de la banque : le relevé porte le débit) ou qui
 * l'habille (annulation pour erreur de saisie) ne retient que lui : toute autre erreur est une anomalie technique, qu'il
 * relance telle quelle.
 */
export class RefusDeReimputation extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RefusDeReimputation'
  }
}

/** Erreur de programmation, ou valeur levée qui n'est pas une erreur : jamais un refus métier. */
const estUneAnomalie = (erreur: unknown): boolean =>
  !(erreur instanceof Error) || erreur instanceof TypeError || erreur instanceof RangeError || erreur instanceof ReferenceError

/** Postes relus, moins les lignes courantes de chaque encaissement du suffixe (imputation-encaissements.desimputerEncaissement). */
export function postesSansSuffixe(suffixe: readonly EncaissementARejouer[], postes: PosteDette[]): PosteDette[] {
  return suffixe.reduce(
    (courants, { encaissement, courante }) =>
      desimputerEncaissement(
        { encaissementId: encaissement.id, lignes: courante.lignes, resteAImputerCentimes: courante.resteAImputerCentimes, designationsIgnorees: [], designationPartielleRefusee: false, postes: [] },
        courants,
      ),
    postes,
  )
}

function parPoste(lignes: readonly LigneImputation[]): Map<string, number> {
  const montants = new Map<string, number>()
  for (const ligne of lignes) montants.set(ligne.posteId, (montants.get(ligne.posteId) ?? 0) + ligne.montantCentimes)
  return montants
}

const ouiNon = (valeur: boolean): string => (valeur ? 'oui' : 'non')
const listeOuAucune = (ids: readonly string[]): string => (ids.length > 0 ? ids.join(', ') : 'aucune')

/** Ce qui distingue deux imputations d'un même encaissement, en clair ; vide : identiques. `ecrit`, `rejoue` : accords. */
function differences(avant: ImputationEcrite, apres: ImputationEcrite, [ecrit, rejoue]: readonly [string, string]): string[] {
  const [montantsAvant, montantsApres] = [parPoste(avant.lignes), parPoste(apres.lignes)]
  const constats: string[] = []
  for (const posteId of new Set([...montantsAvant.keys(), ...montantsApres.keys()])) {
    const [a, b] = [montantsAvant.get(posteId) ?? 0, montantsApres.get(posteId) ?? 0]
    if (a !== b) constats.push(`poste « ${posteId} » : ${eurosDe(a)} ${ecrit}, ${eurosDe(b)} ${rejoue}`)
  }
  if (avant.resteAImputerCentimes !== apres.resteAImputerCentimes)
    constats.push(`reliquat « à imputer » : ${eurosDe(avant.resteAImputerCentimes)} ${ecrit}, ${eurosDe(apres.resteAImputerCentimes)} ${rejoue}`)
  if (avant.designationsIgnorees.join('|') !== apres.designationsIgnorees.join('|'))
    constats.push(`désignations ignorées (postes déjà soldés) : ${listeOuAucune(avant.designationsIgnorees)} ${ecrit}, ${listeOuAucune(apres.designationsIgnorees)} ${rejoue}`)
  if (avant.designationPartielleRefusee !== apres.designationPartielleRefusee)
    constats.push(`désignation partielle refusée : ${ouiNon(avant.designationPartielleRefusee)} ${ecrit}, ${ouiNon(apres.designationPartielleRefusee)} ${rejoue}`)
  const [sansObjetAvant, sansObjetApres] = [avant.designation?.sansObjetCentimes ?? 0, apres.designation?.sansObjetCentimes ?? 0]
  if (sansObjetAvant !== sansObjetApres) constats.push(`part d'une désignation devenue sans objet : ${eurosDe(sansObjetAvant)} ${ecrit}, ${eurosDe(sansObjetApres)} ${rejoue}`)
  return constats
}

type RejeuDUnEncaissement = { apres: ImputationEcrite; postes: PosteDette[] }

/** Rejoue un encaissement à sa date, comme à sa saisie (mêmes postes désignés, même demande sur l'à-venir). */
function rejouerCommeALaSaisie({ encaissement, courante }: EncaissementARejouer, postes: PosteDette[]): RejeuDUnEncaissement {
  const { resultats, postes: suivants } = imputerEncaissements([encaissement], postes, { imputerSurAVenir: courante.imputerSurAVenir })
  const [resultat] = resultats
  return {
    apres: {
      lignes: lignesEcrites(resultat.lignes, resultat.postes),
      resteAImputerCentimes: resultat.resteAImputerCentimes,
      designationsIgnorees: resultat.designationsIgnorees,
      designationPartielleRefusee: resultat.designationPartielleRefusee,
      imputerSurAVenir: courante.imputerSurAVenir,
    },
    postes: suivants,
  }
}

/**
 * Somme que le débiteur a affectée aux postes qu'il a désignés, quand sa désignation a joué ; null : aucune désignation,
 * ou désignation qui n'a pas joué (paiement partiel non accepté, postes déjà soldés à la saisie). Elle se lit sur
 * l'imputation rejouée (`designation`), sinon sur les lignes des postes désignés : à la saisie, un poste désigné ne
 * reçoit rien de la règle légale (il est soldé par la désignation, ou le paiement est épuisé).
 * 🔵 Choix fait en codant, à soumettre (conception, point 6) : cette somme est celle de la saisie ; elle n'augmente pas
 * quand un poste désigné redevient plus dû qu'à la saisie.
 */
function sommeDesignee({ encaissement, courante }: EncaissementARejouer): number | null {
  const designes = new Set(encaissement.postesDesignes ?? [])
  if (designes.size === 0 || courante.designationPartielleRefusee) return null
  const affecte = courante.designation?.affecteCentimes ?? courante.lignes.filter((l) => designes.has(l.posteId)).reduce((s, l) => s + l.montantCentimes, 0)
  return affecte > 0 ? affecte : null
}

/**
 * Décision du 30/11/2026 (question 5) — rejeu d'un encaissement dont la désignation a joué (conception, point 6) : la
 * somme désignée (`affecteCentimes`) va aux postes désignés, dans l'ordre désigné, à hauteur de ce qui leur reste dû ;
 * ce qui ne les trouve plus reste « à imputer » ; le reste du paiement suit la règle légale, à sa date. Un poste désigné
 * soldé avant ce paiement est signalé ignoré, comme à la saisie. Le paiement partiel (C. civ. art. 1342-4) n'est pas
 * recontrôlé : `designationPartielleRefusee` reste faux, même si la somme désignée ne solde plus son poste (🔵 choix fait
 * en codant, à soumettre).
 */
function rejouerLaDesignation({ encaissement, courante }: EncaissementARejouer, affecteCentimes: number, postes: PosteDette[]): RejeuDUnEncaissement {
  if (affecteCentimes > encaissement.montantCentimes)
    throw new Error(`Somme désignée (${eurosDe(affecteCentimes)}) supérieure au montant de l'encaissement ${encaissement.id} (${eurosDe(encaissement.montantCentimes)})`)
  let courants = postes.map((p) => ({ ...p }))
  const lignes: LigneImputation[] = []
  const ignorees: string[] = []
  let aAffecter = affecteCentimes
  for (const id of encaissement.postesDesignes ?? []) {
    const poste = courants.find((p) => p.id === id)
    if (!poste) throw new Error(`Poste désigné inconnu (id=${id}).`)
    if (poste.compteId !== encaissement.compteId) throw new Error(`Le poste désigné ${id} appartient à un autre compte.`)
    const part = Math.min(aAffecter, soldePoste(poste))
    if (soldePoste(poste) === 0) ignorees.push(id)
    if (part === 0) continue
    lignes.push({ posteId: id, montantCentimes: part })
    poste.regleCentimes += part
    aAffecter -= part
  }
  const selonLaLoi = encaissement.montantCentimes - affecteCentimes
  let reliquatLegal = 0
  if (selonLaLoi > 0) {
    const { postesDesignes: _designes, designationPartielleAcceptee: _acceptee, ...sansDesignation } = encaissement
    const { resultats, postes: suivants } = imputerEncaissements([{ ...sansDesignation, montantCentimes: selonLaLoi }], courants, { imputerSurAVenir: courante.imputerSurAVenir })
    lignes.push(...resultats[0].lignes)
    reliquatLegal = resultats[0].resteAImputerCentimes
    courants = suivants
  }
  return {
    apres: {
      lignes: lignesEcrites(lignes, courants),
      resteAImputerCentimes: aAffecter + reliquatLegal,
      designationsIgnorees: ignorees,
      designationPartielleRefusee: false,
      imputerSurAVenir: courante.imputerSurAVenir,
      designation: { affecteCentimes, sansObjetCentimes: aAffecter },
    },
    postes: courants,
  }
}

/**
 * Rejoue un encaissement à sa date : comme à sa saisie, sauf si le débiteur a désigné des postes et que sa désignation a
 * joué (décision du 30/11/2026, question 5 : rejouerLaDesignation).
 */
function rejouerUn(aRejouer: EncaissementARejouer, postes: PosteDette[]): RejeuDUnEncaissement {
  const affecte = sommeDesignee(aRejouer)
  return affecte === null ? rejouerCommeALaSaisie(aRejouer, postes) : rejouerLaDesignation(aRejouer, affecte, postes)
}

function refusDuRejeuABlanc(encaissement: Encaissement, cause: string): RefusDeReimputation {
  return new RefusDeReimputation(
    `${nommer(encaissement)} : son imputation écrite ne se rejoue pas à l'identique sur les postes d'aujourd'hui (${cause}). ${SUITE_REFUS_REIMPUTATION} : la réimputation dans l'ordre des dates ne rejoue que des imputations qu'elle retrouve telles qu'elles ont été écrites (décision du 30/11/2026, question 4 : refus gardé jusqu'à la décision sur la réimputation du reliquat) ; un appel écrit après coup, une demande d'imputation sur les appels à venir suivie d'un appel, un encaissement antérieur annulé sans réimputation des suivants ou un poste désigné disparu ne se rejouent pas ; signaler cet encaissement pour qu'il soit traité.`,
  )
}

/**
 * Garde du rejeu à blanc (conception, point 4) : rejoue le suffixe, dans l'ordre reçu, SANS le paiement en retard, depuis
 * `sansSuffixe` (postesSansSuffixe), et refuse dès qu'un encaissement ne retrouve pas son imputation courante.
 */
export function verifierRejeuABlanc(suffixe: readonly EncaissementARejouer[], sansSuffixe: PosteDette[]): void {
  let postes = sansSuffixe
  for (const aRejouer of suffixe) {
    let rejeu: ReturnType<typeof rejouerUn>
    try {
      rejeu = rejouerUn(aRejouer, postes)
    } catch (erreur) {
      if (estUneAnomalie(erreur)) throw erreur
      throw refusDuRejeuABlanc(aRejouer.encaissement, (erreur instanceof Error ? erreur.message : String(erreur)).replace(/\.$/, ''))
    }
    const constats = differences(aRejouer.courante, rejeu.apres, ['écrits', 'au rejeu'])
    if (constats.length > 0) throw refusDuRejeuABlanc(aRejouer.encaissement, constats.join(' ; '))
    postes = rejeu.postes
  }
}

/**
 * Désignation du débiteur qui N'AVAIT PAS joué (conception, point 6) : hors de la décision du 30/11/2026 (question 5), le
 * refus est gardé si le rejeu changeait son signalement (désignations ignorées, désignation partielle refusée). Une
 * désignation qui a joué ne refuse rien : la part qui ne trouve plus son poste reste « à imputer » (rejouerLaDesignation).
 */
function verifierDesignationSansEffet(aRejouer: EncaissementARejouer, apres: ImputationEcrite): void {
  const { encaissement, courante } = aRejouer
  const designes = encaissement.postesDesignes ?? []
  if (designes.length === 0 || sommeDesignee(aRejouer) !== null) return
  const seulsSignalements = { ...apres, lignes: courante.lignes, resteAImputerCentimes: courante.resteAImputerCentimes }
  const constats = differences(courante, seulsSignalements, ['avant', 'après'])
  if (constats.length === 0) return
  const cites = designes.map((id) => `« ${id} »`).join(', ')
  const objet = designes.length > 1 ? `les postes ${cites}` : `le poste ${cites}`
  throw new RefusDeReimputation(
    `${nommer(encaissement)} : le débiteur a désigné ${objet} en payant (C. civ. art. 1342-10, al. 1), sa désignation n'avait pas joué, et la réimputation changerait son effet (${constats.join(' ; ')}). ${SUITE_REFUS_REIMPUTATION} : la décision du 30/11/2026 (question 5) ne couvre que la désignation qui a joué et dont le poste est soldé ou entamé ; signaler cet encaissement pour qu'il soit traité.`,
  )
}

/**
 * Vrai rejeu (conception, points 5 et 6) : depuis `apresLeRetard` (postes sans le suffixe, après l'imputation du ou des
 * paiements en retard), chaque encaissement du suffixe à sa date, dans l'ordre reçu. Rend, pour chacun, son imputation
 * d'avant et d'après, et les postes après le rejeu. La part d'un paiement qui ne trouve plus le poste désigné par le
 * débiteur reste « à imputer » (décision du 30/11/2026, question 5) ; seule une désignation qui n'avait pas joué et dont le
 * signalement changerait est refusée.
 */
export function rejouerSuffixe(suffixe: readonly EncaissementARejouer[], apresLeRetard: PosteDette[]): { rejeux: Rejeu[]; postes: PosteDette[] } {
  let postes = apresLeRetard
  const rejeux = suffixe.map((aRejouer): Rejeu => {
    const rejeu = rejouerUn(aRejouer, postes)
    verifierDesignationSansEffet(aRejouer, rejeu.apres)
    postes = rejeu.postes
    return {
      encaissementId: aRejouer.encaissement.id,
      avant: aRejouer.courante,
      apres: rejeu.apres,
      change: differences(aRejouer.courante, rejeu.apres, ['avant', 'après']).length > 0,
    }
  })
  return { rejeux, postes }
}

/** Comptes 450 d'un compte copropriétaire, comme encaissements-pieces les passe à mouvementsEncaissementImpute. */
export interface Comptes450DuCompte {
  compteId: string
  /** Le 45000 du compte : il porte le reliquat « à imputer », sans appel d'origine. */
  compteCoproprietaire: string
  /** Numéro du compte 450 du copropriétaire pour un code de plan (45000 ou sous-compte). */
  compteDuPlan: (planCode: string) => string
}

interface CreditDuCompte {
  compte: string
  origine?: OrigineMouvement
  montantCentimes: number
}

/** Crédits du 450 d'une imputation, par compte et par appel d'origine (le reliquat : 45000 du compte, sans origine). */
function creditsParCle(imputation: ImputationEcrite, { compteCoproprietaire, compteDuPlan }: Comptes450DuCompte): Map<string, CreditDuCompte> {
  const credits = new Map<string, CreditDuCompte>()
  const cumuler = (compte: string, montantCentimes: number, origine?: OrigineMouvement): void => {
    const cle = origine?.type === 'appel' ? [compte, origine.appelId, origine.typeAppel].join('|') : compte
    const deja = credits.get(cle)
    credits.set(cle, { compte, ...(origine ? { origine } : {}), montantCentimes: (deja?.montantCentimes ?? 0) + montantCentimes })
  }
  for (const ligne of imputation.lignes)
    cumuler(compteDuPlan(ligne.planCompte), ligne.montantCentimes, ligne.appelId && ligne.typeAppel ? { type: 'appel', appelId: ligne.appelId, typeAppel: ligne.typeAppel } : undefined)
  if (imputation.resteAImputerCentimes > 0) cumuler(compteCoproprietaire, imputation.resteAImputerCentimes)
  return credits
}

/**
 * Lignes du reclassement d'UN encaissement réimputé (conception, point 7) : débits des origines perdues, puis crédits des
 * origines gagnées. Vide si rien ne change. Jamais de ligne de banque.
 */
export function mouvementsReclassement({ avant, apres, ...comptes }: Comptes450DuCompte & { avant: ImputationEcrite; apres: ImputationEcrite }): LigneMouvement[] {
  const [creditsAvant, creditsApres] = [creditsParCle(avant, comptes), creditsParCle(apres, comptes)]
  const liens = { compteCoproprietaireId: comptes.compteId }
  const debits: LigneMouvement[] = []
  const credits: LigneMouvement[] = []
  for (const cle of new Set([...creditsAvant.keys(), ...creditsApres.keys()])) {
    const reference = (creditsAvant.get(cle) ?? creditsApres.get(cle)) as CreditDuCompte
    const ecart = (creditsApres.get(cle)?.montantCentimes ?? 0) - (creditsAvant.get(cle)?.montantCentimes ?? 0)
    if (ecart === 0) continue
    const ligne = { compte: reference.compte, montantCentimes: Math.abs(ecart), ...(reference.origine ? { origine: reference.origine } : {}), liens: { ...liens } }
    if (ecart < 0) debits.push({ ...ligne, sens: 'debit' })
    else credits.push({ ...ligne, sens: 'credit' })
  }
  return [...debits, ...credits]
}

/**
 * Pièce de reclassement d'un compte : famille « Correction de mouvements » (décision du 30/11/2026, question 3 ; bloc
 * Mouvements du référentiel ; 🔵 son usage dans Gestéam n'a pas été observé), une écriture au journal même sur un seul
 * compte 450 (question 2), datée du jour du traitement (question 6), sans renvoi `annule` (ce n'est pas une annulation).
 * `lignes` : les lignes de tous les encaissements réimputés du compte, dans l'ordre (mouvementsReclassement).
 */
export function traitementReclassement(lignes: LigneMouvement[], { id, date }: { id: string; date: string }): Traitement {
  if (!id.trim()) throw new Error('Pièce de reclassement sans identifiant.')
  if (lignes.some((l) => l.compte.split('.')[1]?.startsWith('512'))) throw new Error('Pièce de reclassement : aucune ligne de banque (512) ; le reclassement est interne au compte 450.')
  return creerTraitement({ id, famille: FAMILLE_CORRECTION_MOUVEMENTS, date, mouvements: lignes })
}

/** Ce qui a causé la réimputation, tel que la mention le cite : les encaissements en cause, leur date et leur pièce. */
export type CauseMentionnee = { ids: readonly string[]; date: string; numeroPiece: number } & (
  | { type: 'encaissement-en-retard' }
  /** Rejet de la banque, erreur de saisie : le numéro de la pièce d'annulation. */
  | { type: 'rejet-de-la-banque' | 'erreur-de-saisie'; numeroAnnulation: number }
)

/** « encaissement enc-1 du 20/12/2026 (pièce n° 4) saisi le 15/02/2027 », ou rejeté par la banque, ou annulé pour erreur. */
function citerLaCause(cause: CauseMentionnee, saisiLe: string): string {
  const pluriel = cause.ids.length > 1 ? 's' : ''
  const encaissements = `encaissement${pluriel} ${cause.ids.join(', ')} du ${dateIsoVersFr(cause.date)} (pièce n° ${cause.numeroPiece})`
  if (cause.type === 'encaissement-en-retard') return `${encaissements} saisi${pluriel} le ${dateIsoVersFr(saisiLe)}`
  const fait = cause.type === 'rejet-de-la-banque' ? `rejeté${pluriel} par la banque` : `annulé${pluriel} pour erreur de saisie`
  return `${encaissements} ${fait} (pièce d'annulation n° ${cause.numeroAnnulation}), réimputation du ${dateIsoVersFr(saisiLe)}`
}

/**
 * Mention de la pièce justificative du reclassement (arrêté du 14/03/2005, art. 4 ; décret n° 2005-240, art. 6), gardée
 * sur chaque encaissement réimputé : fondement, compte, cause (paiement saisi en retard avec sa pièce et le jour de sa
 * saisie ; encaissement rejeté par la banque ou annulé pour erreur de saisie avec sa pièce d'annulation et le jour de la
 * réimputation), encaissement réimputé avec sa pièce ; puis, s'il y a lieu (décisions du 30/11/2026) : la part d'une
 * désignation du débiteur devenue sans objet (question 5), les reclassements défaits et, par leur jour, les mises à jour
 * sans pièce défaites (questions 10 et 18), l'absence de pièce (question 18). Le journal des traitements n'a pas de
 * libellé d'écriture : voir db/encaissements.ts.
 */
export function mentionReimputation({
  serie,
  cause,
  saisiLe,
  reimpute,
  sansObjetCentimes = 0,
  defaits = [],
  misesAJourDefaites = [],
  sansPiece = false,
}: {
  serie: string
  cause: CauseMentionnee
  /** Jour du traitement : jour de la saisie du paiement en retard, ou jour de la réimputation après une annulation. */
  saisiLe: string
  reimpute: { id: string; date: string; numeroPiece: number | null }
  /** Part de l'encaissement réimputé qui ne trouve plus le poste désigné par le débiteur, après cette réimputation. */
  sansObjetCentimes?: number
  /** Numéros des pièces de reclassement que l'encaissement annulé avait causées, défaites par cette réimputation. */
  defaits?: readonly number[]
  /** Jours (AAAA-MM-JJ) des mises à jour sans pièce que l'encaissement annulé avait causées, défaites par cette réimputation. */
  misesAJourDefaites?: readonly string[]
  /** Aucune pièce de reclassement : seule la répartition entre les lots d'un même appel change. */
  sansPiece?: boolean
}): string {
  const piece = reimpute.numeroPiece === null ? 'pièce introuvable' : `pièce n° ${reimpute.numeroPiece}`
  const suites: string[] = []
  if (sansObjetCentimes > 0) suites.push(` Désignation du débiteur devenue sans objet (C. civ. art. 1342-10, al. 1) : ${eurosDe(sansObjetCentimes)} laissés « à imputer » au crédit du compte.`)
  if (defaits.length > 0) suites.push(` Reclassement${defaits.length > 1 ? 's' : ''} ${defaits.map((n) => `n° ${n}`).join(', ')}, causé${defaits.length > 1 ? 's' : ''} par l'encaissement annulé, défait${defaits.length > 1 ? 's' : ''}.`)
  if (misesAJourDefaites.length > 0) {
    const pluriel = misesAJourDefaites.length > 1 ? 's' : ''
    suites.push(` Mise${pluriel} à jour sans pièce ${misesAJourDefaites.map((jour) => `du ${dateIsoVersFr(jour)}`).join(', ')}, causée${pluriel} par l'encaissement annulé, défaite${pluriel}.`)
  }
  if (sansPiece) suites.push(" Imputation mise à jour sans pièce de reclassement : seule la répartition entre les lots d'un même appel change, aucune ligne n'est à écrire au compte 450.")
  return `Réimputation dans l'ordre des dates (C. civ. art. 1342-10 ; arrêté du 14/03/2005, art. 9) du compte ${serie} : ${citerLaCause(cause, saisiLe)} ; encaissement réimputé ${reimpute.id} du ${dateIsoVersFr(reimpute.date)} (${piece}).${suites.join('')}`
}

import { ajouterMois, estDateIsoValide, verifierAujourdhui } from '@/lib/administrateur-judiciaire/domain/dates'

/**
 * Paiement par annuités de la part de travaux d'un copropriétaire (L. 1965 art. 33). Fonctions pures, dates ISO
 * (AAAA-MM-JJ), montants en CENTIMES ENTIERS, sans écran ni table : le paiement par annuités n'est pas persisté
 * (enregistrement : à brancher). Ce n'est pas un avis juridique.
 *
 * Décision du 30/11/2026 (questions produit, F45) : le paiement par annuités de l'art. 33 n'est PAS une origine
 * d'échéancier (decompte-contentieux.ORIGINES_ECHEANCIER est inchangé) et ne met pas le débiteur au groupe de relance 6 :
 * ce n'est pas un accord sur une dette en retard, c'est un droit du copropriétaire qui n'a pas donné son accord aux
 * travaux. Il se traite comme des dates d'exigibilité des postes de travaux, une par annuité : annuités égales au
 * dixième ; tout le reste devient exigible à la première mutation entre vifs du lot ; rien pour des travaux imposés par
 * la loi ou un règlement. Une annuité pas encore échue n'est pas due ; une annuité échue et impayée est un impayé
 * ordinaire (postesDesAnnuites rend des postes datés, lus comme les autres).
 *
 * Le droit — 🟢 L. 1965 art. 33, relu sur Légifrance le 02/12/2026 (version en vigueur depuis le 24/03/2012, modifiée par
 * la loi n° 2012-387 du 22 mars 2012, art. 103) :
 * - al. 1 : la part du coût des travaux, des charges financières y afférentes et des indemnités incombant aux
 *   copropriétaires qui n'ont pas donné leur accord à la décision prise « peut n'être payée que par annuités égales au
 *   dixième de cette part » ; ceux qui entendent en bénéficier doivent, à peine de forclusion, notifier leur décision au
 *   syndic dans le délai de deux mois suivant la notification du procès-verbal d'assemblée générale ; quand le syndicat
 *   n'a pas contracté d'emprunt pour les travaux, les charges financières dues par les copropriétaires payant par
 *   annuités sont égales au taux légal d'intérêt en matière civile ;
 * - al. 2 : les sommes deviennent immédiatement exigibles lors de la première mutation entre vifs du lot de l'intéressé,
 *   même si cette mutation est réalisée par voie d'apport en société ;
 * - al. 3 : ces dispositions ne sont pas applicables aux travaux imposés par le respect d'obligations légales ou
 *   réglementaires.
 * Rappel (contentieux-voies-execution.ts) : l'hypothèque de l'art. 19 peut être inscrite dès que le copropriétaire
 * invoque l'art. 33.
 *
 * 🔵 Déduit :
 * - une annuité par an, à compter de la première : la deuxième douze mois après, et ainsi de suite ; sans quantième
 *   identique (29 février), le dernier jour du mois (dates.ajouterMois) ;
 * - le reste de la division va sur la dernière annuité (le texte ne dit rien de l'arrondi), comme
 *   decompte-contentieux.echelonner ;
 * - une annuité est exigible le jour de sa date ; à la mutation, les annuités à échoir prennent la date de la mutation,
 *   les annuités déjà échues gardent la leur.
 *
 * 🔴 Non établi, non fait :
 * - la date de la première annuité est une donnée saisie : l'art. 33 ne la fixe pas (question pour le référent métier :
 *   l'usage du cabinet, date d'exigibilité du premier appel de travaux ?) ;
 * - le délai de deux mois pour notifier la décision au syndic, à peine de forclusion, n'est pas contrôlé : la date de la
 *   notification est conservée (`optionNotifieeLe`), sans calcul (point de départ et computation du délai non relus) ;
 * - les charges financières (taux légal quand le syndicat n'a pas emprunté) ne sont pas calculées : la part saisie les
 *   comprend, ou non, selon ce que l'appelant passe ;
 * - la nature des travaux n'est pas contrôlée, sauf la case « travaux imposés » : l'art. 33 figure au chapitre des
 *   améliorations, additions de locaux privatifs et surélévation de la loi.
 */

/** « annuités égales au dixième de cette part » (L. 1965 art. 33, al. 1). */
export const NOMBRE_ANNUITES_ART_33 = 10

export const FONDEMENT_ANNUITES_ART_33 = 'L. 1965 art. 33'

const MOIS_PAR_ANNUITE = 12

export interface SaisiePaiementParAnnuites {
  /** Part du copropriétaire dans le coût des travaux (charges financières et indemnités : voir l'en-tête), en centimes. */
  partCentimes: number
  /** Exigibilité de la première annuité : donnée saisie, que le texte ne fixe pas. */
  premiereAnnuiteLe: string
  /** Le copropriétaire a donné son accord à la décision : le paiement par annuités lui est fermé (al. 1). */
  accordDonne: boolean
  /** Travaux imposés par le respect d'obligations légales ou réglementaires : pas d'annuités (al. 3). */
  travauxImposes: boolean
  /** Notification au syndic de la décision de payer par annuités (al. 1 ; délai non contrôlé) ; absente : non renseignée. */
  optionNotifieeLe?: string | null
  /** Première mutation entre vifs du lot, apport en société compris (al. 2) ; absente : aucune. */
  mutationLe?: string | null
}

export interface PaiementParAnnuites {
  partCentimes: number
  premiereAnnuiteLe: string
  accordDonne: false
  travauxImposes: false
  optionNotifieeLe: string | null
  mutationLe: string | null
}

const verifierOuiNon = (libelle: string, valeur: unknown): void => {
  if (typeof valeur !== 'boolean') throw new Error(`${libelle} invalide (${String(valeur)}) : oui ou non attendu.`)
}

function dateFacultative(libelle: string, valeur: string | null | undefined): string | null {
  if (valeur === undefined || valeur === null) return null
  if (!estDateIsoValide(valeur)) throw new Error(`Date invalide pour ${libelle} (${valeur}) : AAAA-MM-JJ attendu.`)
  return valeur
}

/**
 * Paiement par annuités contrôlé. Refuse des travaux imposés par la loi ou un règlement (al. 3), un copropriétaire qui a
 * donné son accord (al. 1), une part qui n'est pas un entier de centimes > 0 ou qui ne fait pas dix annuités d'au moins
 * un centime, une date non ISO.
 */
export function creerPaiementParAnnuites(saisie: SaisiePaiementParAnnuites): PaiementParAnnuites {
  verifierOuiNon('Accord donné à la décision', saisie.accordDonne)
  verifierOuiNon('Travaux imposés', saisie.travauxImposes)
  if (saisie.travauxImposes)
    throw new Error(
      `Paiement par annuités refusé : il n'est pas applicable aux travaux imposés par le respect d'obligations légales ou réglementaires (${FONDEMENT_ANNUITES_ART_33}, al. 3).`,
    )
  if (saisie.accordDonne)
    throw new Error(
      `Paiement par annuités refusé : il est réservé aux copropriétaires qui n'ont pas donné leur accord à la décision (${FONDEMENT_ANNUITES_ART_33}, al. 1).`,
    )
  if (!Number.isInteger(saisie.partCentimes) || saisie.partCentimes <= 0)
    throw new Error(`Part des travaux invalide (${saisie.partCentimes}) : centimes entiers strictement positifs attendus.`)
  if (saisie.partCentimes < NOMBRE_ANNUITES_ART_33)
    throw new Error(`Part des travaux trop faible (${saisie.partCentimes} centimes) pour dix annuités d'au moins un centime.`)
  if (!estDateIsoValide(saisie.premiereAnnuiteLe))
    throw new Error(`Date invalide pour la première annuité (${saisie.premiereAnnuiteLe}) : AAAA-MM-JJ attendu.`)
  return {
    partCentimes: saisie.partCentimes,
    premiereAnnuiteLe: saisie.premiereAnnuiteLe,
    accordDonne: false,
    travauxImposes: false,
    optionNotifieeLe: dateFacultative('la notification de la décision au syndic', saisie.optionNotifieeLe),
    mutationLe: dateFacultative('la mutation du lot', saisie.mutationLe),
  }
}

export interface AnnuiteArt33 {
  /** 1 à 10. */
  rang: number
  /** Date d'exigibilité : celle de l'annuité, ou celle de la mutation si elle la précède (al. 2). */
  exigibleLe: string
  montantCentimes: number
  /** Annuité à échoir rendue exigible par la première mutation entre vifs du lot. */
  avanceeParLaMutation: boolean
}

/**
 * Les dix annuités et leur date d'exigibilité (F45) : une par an depuis la première, égales au dixième de la part, le
 * reste sur la dernière ; après la première mutation entre vifs du lot, tout le reste est exigible à sa date.
 */
export function annuitesArt33(paiement: PaiementParAnnuites): AnnuiteArt33[] {
  const dixieme = Math.floor(paiement.partCentimes / NOMBRE_ANNUITES_ART_33)
  const { mutationLe } = paiement
  return Array.from({ length: NOMBRE_ANNUITES_ART_33 }, (_, index) => {
    const prevueLe = ajouterMois(paiement.premiereAnnuiteLe, MOIS_PAR_ANNUITE * index)
    const avanceeParLaMutation = mutationLe !== null && mutationLe < prevueLe
    return {
      rang: index + 1,
      exigibleLe: avanceeParLaMutation ? mutationLe : prevueLe,
      montantCentimes: index === NOMBRE_ANNUITES_ART_33 - 1 ? paiement.partCentimes - dixieme * (NOMBRE_ANNUITES_ART_33 - 1) : dixieme,
      avanceeParLaMutation,
    }
  })
}

export interface ExigibiliteDesAnnuites {
  annuites: (AnnuiteArt33 & { exigible: boolean })[]
  /** Annuités échues à `aujourdhui` : dues, comme tout autre poste exigible. */
  exigibleCentimes: number
  /** Annuités pas encore échues : elles ne sont pas dues. */
  nonExigibleCentimes: number
}

/** Ce qui est exigible à `aujourdhui` : une annuité pas encore échue n'est pas due (F45). */
export function exigibiliteDesAnnuites(paiement: PaiementParAnnuites, aujourdhui: string): ExigibiliteDesAnnuites {
  verifierAujourdhui(aujourdhui)
  const annuites = annuitesArt33(paiement).map((annuite) => ({ ...annuite, exigible: annuite.exigibleLe <= aujourdhui }))
  const exigibleCentimes = annuites.filter((a) => a.exigible).reduce((total, a) => total + a.montantCentimes, 0)
  return { annuites, exigibleCentimes, nonExigibleCentimes: paiement.partCentimes - exigibleCentimes }
}

/** Poste daté d'une annuité, typé par sa structure (imputation-encaissements.PosteDette en porte les mêmes champs). */
export interface PosteAnnuite {
  id: string
  exigibilite: string
  montantCentimes: number
}

/**
 * Les annuités comme dates d'exigibilité du poste de travaux (F45) : un poste par annuité, « <poste>:annuite-<rang> ». Une
 * fois échu, c'est un impayé ordinaire ; aucun échéancier, aucun groupe de relance 6.
 */
export function postesDesAnnuites(paiement: PaiementParAnnuites, posteDeTravauxId: string): PosteAnnuite[] {
  const id = posteDeTravauxId.trim()
  if (id === '') throw new Error('Identifiant du poste de travaux attendu pour dater ses annuités.')
  return annuitesArt33(paiement).map((annuite) => ({
    id: `${id}:annuite-${annuite.rang}`,
    exigibilite: annuite.exigibleLe,
    montantCentimes: annuite.montantCentimes,
  }))
}

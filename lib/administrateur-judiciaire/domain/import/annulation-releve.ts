import { dateIsoVersFr, dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'
import { memeCompteEnBanque } from '@/lib/administrateur-judiciaire/domain/import/doublons-releves'
import {
  estReleveAnnule,
  MOTIFS_ANNULATION_RELEVE,
  type MotifAnnulationReleve,
  type OrigineReleve,
  type ReleveImporte,
} from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { lignesEnPeriodeArretee, motifPeriodeArretee } from '@/lib/administrateur-judiciaire/domain/periode-arretee'
import {
  refusArretesIllisibles,
  type ArreteRapprochement,
  type ElementRapprochement,
} from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'

/**
 * Annulation d'un relevé importé par erreur (décision du 28/11/2026 du référent métier, point #858 · 9 de la page des
 * suites de la PR 799, choix A : « la liste des relevés importés et l'annulation d'un relevé importé par erreur »).
 * Fonctions pures ; l'écriture est dans db/annulation-releve.ts.
 *
 * PRINCIPE. Rien n'est effacé ni modifié. Chaque écriture que l'import du relevé a passée (ligne de banque au
 * sous-compte 512, écriture d'attente 471 d'un décaissement) reçoit une écriture contraire : même journal, même compte,
 * même montant, sens inverse, avec un champ `annulation` qui renvoie à l'écriture annulée, au relevé et au jour de
 * l'annulation. Le relevé gardé est marqué « Annulé » (releves-importes.ts). Arrêté du 14 mars 2005 relatif aux comptes
 * du syndicat des copropriétaires, art. 5, tel que le dépôt le cite déjà (verrou-saisie.ts) : documents tenus « sans
 * altération et sans blanc », « Une écriture erronée est annulée par une écriture contraire ». Ni avis juridique ni avis
 * comptable.
 *
 * 🔵 CHOIX À VALIDER (référent métier et responsable du projet).
 * - Date de l'écriture contraire : celle de l'écriture annulée (dateEcritureContraire, seul endroit qui la fixe). Le
 *   solde du compte redevient ainsi, à chaque date, celui d'avant l'import, sans qu'aucun calcul ait à connaître
 *   l'annulation. C'est un ÉCART au précédent du module (décision du 17/11/2026, J67, R121 et R122 ; annulation pour
 *   erreur de saisie du circuit des encaissements) : là, l'écriture contraire est datée du jour de la correction, dans
 *   la période ouverte. Le jour réel de l'annulation est gardé dans `annulation.le`, dans le libellé et au journal
 *   d'activité. 🔴 Non contrôlé : une ligne datée dans un exercice clos (ce circuit d'écritures n'a aucun contrôle
 *   d'exercice, l'import non plus).
 * - Un encaissement du relevé imputé à un copropriétaire (contrepartie 450) fait refuser l'annulation : ce circuit ne
 *   sait pas défaire une imputation (solde du copropriétaire, dossier d'impayé). L'import imputant d'office les
 *   encaissements reconnus, ce refus est fréquent : à trancher (défaire l'imputation, ou déplacer le relevé).
 *
 * LES ÉCRITURES DU RELEVÉ sont retrouvées sans rien deviner : les lignes de banque par `releve.releveId` ; les 471 et les
 * 450 par la fin de leur libellé, « relevé <id de la ligne de banque> », le renvoi que l'import et l'imputation écrivent
 * et que l'écran lit déjà. Une écriture contraire, et l'écriture qu'elle annule, ne sont plus des écritures vivantes
 * (lignesVivantes) : elles ne sont ni affichées, ni comptées, ni annulées une seconde fois. Le libellé d'une écriture
 * contraire ne finit jamais par « relevé <id> ».
 *
 * REFUS, dans un ordre qui ne fait jamais défaire un arrêté pour rien (un abandon d'arrêté est définitif) :
 * 1. relevé déjà annulé ; arrêté illisible sur le compte (règle commune du domaine) ;
 * 2. refus sans issue depuis l'écran, tous dits ensemble : relevé et écritures qui ne correspondent pas, encaissements
 *    imputés, renvois à une ligne du relevé (pointage d'un arrêté, ventilation d'un 471 : refus de principe, rien de tel
 *    n'est encore écrit), fiche de compte clôturée dont un arrêté clôturé couvre les lignes ;
 * 3. seulement si rien d'autre ne bloque : lignes dans une période arrêtée, avec la marche à suivre de la déclôture
 *    (periode-arretee.ts, même règle que l'import).
 * Un arrêté en cours ne refuse rien (son solde se recalcule jusqu'à la clôture) : il est rendu pour être dit avant la
 * confirmation. Une fiche de compte clôturée ne refuse rien par elle-même : c'est un des cas visés par la décision.
 */

/** Renvoi d'une écriture contraire à ce qu'elle annule. */
export interface AnnulationEcriture {
  /** Relevé gardé annulé (table « relevesImportes »). */
  releveId: string
  /** Écriture annulée (512 ou 471), jamais modifiée. */
  ecritureId: string
  /** Jour de l'annulation (AAAA-MM-JJ). */
  le: string
}

/** Écriture du journal de banque d'une copropriété, telle que l'annulation la lit. */
export interface EcritureJournal {
  id: string
  journalId: string
  date: Date
  compte: string
  libelle: string
  montant: number
  sens: 'debit' | 'credit'
  releve?: OrigineReleve | null
  annulation?: AnnulationEcriture | null
}

/** Écriture contraire à passer (l'identifiant et les champs de suivi sont posés à l'écriture). */
export interface EcritureContraire extends Omit<EcritureJournal, 'id' | 'releve' | 'annulation'> {
  annulation: AnnulationEcriture
}

/** Longueur maximale de la précision d'une annulation. */
export const PRECISION_ANNULATION_MAX = 200

/**
 * Écritures vivantes : sans les écritures contraires (elles portent `annulation`) ni les écritures qu'elles annulent.
 * Ne lit que les écritures reçues, jamais les relevés gardés.
 */
export function lignesVivantes<E extends Pick<EcritureJournal, 'id' | 'annulation'>>(ecritures: readonly E[]): E[] {
  const annulees = new Set<string>()
  for (const ecriture of ecritures) if (ecriture.annulation) annulees.add(ecriture.annulation.ecritureId)
  return ecritures.filter((ecriture) => !ecriture.annulation && !annulees.has(ecriture.id))
}

/** Vrai si une écriture contraire annule cette écriture. */
export const estLigneAnnulee = (ecritures: readonly Pick<EcritureJournal, 'annulation'>[], ecritureId: string): boolean =>
  ecritures.some((ecriture) => ecriture.annulation?.ecritureId === ecritureId)

/** Identifiant cité à la fin d'un libellé, « … relevé <id> » ; undefined sans renvoi. */
const renvoiDuLibelle = (libelle: string): string | undefined => (/relevé (\S+)$/.exec(libelle) ?? [])[1]

export interface EcrituresDuReleve<E> {
  /** Lignes de banque (512) venues du relevé. */
  banque: E[]
  /** Écritures d'attente (471) de ses décaissements. */
  aVentiler: E[]
  /** Contreparties 450 de ses encaissements imputés. */
  imputations: E[]
  /** Toute autre écriture qui cite une de ces lignes, ou une de ces écritures d'attente. */
  renvois: E[]
}

/** Écritures vivantes d'un relevé gardé, dans l'ordre reçu (voir l'en-tête). */
export function ecrituresDuReleve<E extends EcritureJournal>(ecritures: readonly E[], releveId: string): EcrituresDuReleve<E> {
  const vivantes = lignesVivantes(ecritures),
    banque = vivantes.filter((ecriture) => ecriture.releve?.releveId === releveId),
    idsBanque = new Set(banque.map((ecriture) => ecriture.id)),
    citeUneLigne = (ecriture: E): boolean => idsBanque.has(renvoiDuLibelle(ecriture.libelle) ?? ''),
    aVentiler = vivantes.filter((ecriture) => ecriture.compte === '471' && citeUneLigne(ecriture)),
    imputations = vivantes.filter((ecriture) => ecriture.compte.startsWith('450-') && citeUneLigne(ecriture)),
    connues = new Set([...banque, ...aVentiler, ...imputations]),
    cites = new Set([...idsBanque, ...aVentiler.map((ecriture) => ecriture.id)])
  return {
    banque,
    aVentiler,
    imputations,
    renvois: vivantes.filter((ecriture) => !connues.has(ecriture) && cites.has(renvoiDuLibelle(ecriture.libelle) ?? '')),
  }
}

/**
 * Date de l'écriture contraire : celle de l'écriture annulée. 🔵 Choix à valider, écart au précédent du module (voir
 * l'en-tête) ; seul endroit qui la fixe. `le` (jour de l'annulation) est reçu pour que l'autre choix ne change qu'ici.
 */
const dateEcritureContraire = (annulee: Pick<EcritureJournal, 'date'>, _le: string): Date => annulee.date

/**
 * Écritures contraires des écritures d'un relevé (512 puis 471), dans l'ordre reçu. Le libellé dit le jour de
 * l'annulation, reprend le libellé d'origine et désigne le relevé annulé, dont le motif d'annulation est la pièce (arrêté
 * du 14 mars 2005, art. 4, tel que le dépôt le cite : le libellé identifie la pièce justificative).
 */
export function ecrituresContraires(
  ecritures: readonly EcritureJournal[],
  releve: Pick<ReleveImporte, 'id' | 'dateOuverture' | 'dateCloture'>,
  le: string,
): EcritureContraire[] {
  const { banque, aVentiler } = ecrituresDuReleve(ecritures, releve.id),
    designation = `relevé annulé du ${dateIsoVersFr(releve.dateOuverture)} au ${dateIsoVersFr(releve.dateCloture)}`
  return [...banque, ...aVentiler].map((annulee) => ({
    journalId: annulee.journalId,
    date: dateEcritureContraire(annulee, le),
    compte: annulee.compte,
    libelle: `Annulation du ${dateIsoVersFr(le)} · ${annulee.libelle} · ${designation}`,
    montant: annulee.montant,
    sens: annulee.sens === 'debit' ? 'credit' : 'debit',
    annulation: { releveId: releve.id, ecritureId: annulee.id, le },
  }))
}

export interface EntreeConstatAnnulation {
  releve: ReleveImporte
  /** Écritures du journal de la copropriété du relevé. */
  ecritures: readonly EcritureJournal[]
  /** Arrêtés qui comptent (en cours, clôturés) de la fiche de compte du relevé. */
  arretes: readonly ArreteRapprochement[]
  /** Arrêtés abandonnés de la même fiche : lus pour leurs seuls éléments. */
  abandonnes?: readonly { elements: readonly ElementRapprochement[] }[]
  /** Lignes de la fiche sans la forme d'un arrêté. */
  illisibles: number
  /** Fiche de compte clôturée. */
  compteCloture: boolean
  /** Autres relevés gardés de la copropriété. */
  autresReleves: readonly ReleveImporte[]
}

export interface ConstatAnnulation {
  /** Écritures de banque (512) du relevé qui seraient annulées. */
  lignes: number
  /** Écritures d'attente (471) qui le seraient avec elles. */
  aVentiler: number
  /** Motif du refus ; null : l'annulation est possible. */
  refus: string | null
  /** Date de l'arrêté en cours de la fiche qui couvre le relevé (AAAA-MM-JJ) : à dire avant la confirmation ; null : aucun. */
  arreteEnCours: string | null
  /** Un autre relevé en place du même compte en banque a été repris en partie : ses mouvements écartés ne reviendront pas. */
  repriseEnPartie: boolean
}

const accord = (nombre: number, singulier: string, pluriel: string): string => `${nombre} ${nombre > 1 ? pluriel : singulier}`

/** Relevé et écritures qui ne correspondent pas : rien n'est deviné, tout est refusé. */
function refusDesNombres(releve: ReleveImporte, { banque, aVentiler }: EcrituresDuReleve<EcritureJournal>): string | null {
  if (banque.length !== releve.nombreMouvementsRepris) {
    const retrouvees =
      banque.length === 0 ? 'aucune n’est retrouvée' : `${banque.length} ${banque.length > 1 ? 'sont retrouvées' : 'est retrouvée'}`
    return `Ce relevé annonce ${accord(releve.nombreMouvementsRepris, 'ligne', 'lignes')}, ${retrouvees} dans le journal de banque : à reprendre dans la base locale.`
  }
  const attendues = banque.filter((ecriture) => ecriture.sens === 'credit').map((ecriture) => ecriture.id),
    citees = aVentiler.map((ecriture) => renvoiDuLibelle(ecriture.libelle) ?? '')
  const conformes = attendues.length === citees.length && new Set(citees).size === citees.length && attendues.every((id) => citees.includes(id))
  return conformes ? null : 'Les écritures d’attente (471) de ce relevé ne correspondent pas à ses décaissements : à reprendre dans la base locale.'
}

function refusDesImputations(nombre: number): string | null {
  if (nombre === 0) return null
  const sujet =
    nombre > 1
      ? `${nombre} encaissements de ce relevé sont imputés à des copropriétaires`
      : '1 encaissement de ce relevé est imputé à un copropriétaire'
  return `${sujet} (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant.`
}

function refusDesRenvois(nombre: number): string | null {
  if (nombre === 0) return null
  const sujet = nombre > 1 ? `${nombre} renvois à des lignes de ce relevé` : '1 renvoi à une ligne de ce relevé'
  return `${sujet} (pointage d’un arrêté ou ventilation d’un compte d’attente) : à défaire d’abord.`
}

/** Éléments d'arrêtés (abandonnés compris) qui citent une de ces écritures, par leur identifiant ou par une pièce. */
function elementsQuiCitent(elements: readonly ElementRapprochement[], ids: ReadonlySet<string>): number {
  return elements.filter((element) => ids.has(element.id) || (element.pieces ?? []).some((piece) => ids.has(piece.id))).length
}

/**
 * Constat avant l'annulation d'un relevé : ce qui serait annulé, ce qui la refuse (voir l'ordre dans l'en-tête), et ce
 * qu'il faut dire avant de confirmer. Fait au clic par l'écran, puis de nouveau dans la transaction d'écriture, qui
 * fait foi.
 */
export function constaterAnnulation({
  releve,
  ecritures,
  arretes,
  abandonnes = [],
  illisibles,
  compteCloture,
  autresReleves,
}: EntreeConstatAnnulation): ConstatAnnulation {
  const duReleve = ecrituresDuReleve(ecritures, releve.id),
    base = { lignes: duReleve.banque.length, aVentiler: duReleve.aVentiler.length, arreteEnCours: null, repriseEnPartie: false }
  if (releve.annulation) return { ...base, refus: `Relevé déjà annulé le ${dateIsoVersFr(releve.annulation.le)}.` }
  const illisible = refusArretesIllisibles(illisibles)
  if (illisible) return { ...base, refus: illisible }

  const dates = duReleve.banque.map((ecriture) => dateVersIso(ecriture.date) ?? ''),
    periode = lignesEnPeriodeArretee(arretes, releve.banqueId, dates),
    ids = new Set([...duReleve.banque, ...duReleve.aVentiler].map((ecriture) => ecriture.id)),
    pointes = elementsQuiCitent([...arretes, ...abandonnes].flatMap((arrete) => arrete.elements), ids),
    sansIssue = [
      refusDesNombres(releve, duReleve),
      refusDesImputations(duReleve.imputations.length),
      refusDesRenvois(duReleve.renvois.length + pointes),
    ].filter((motif): motif is string => motif !== null)
  return {
    ...base,
    refus: refusDeLaPeriode(sansIssue, periode, compteCloture),
    arreteEnCours: arreteEnCoursQuiCouvre(arretes, releve, dates),
    repriseEnPartie: autresReleves.some(
      (autre) =>
        autre.id !== releve.id && !estReleveAnnule(autre) && autre.nombreMouvementsRepris < autre.nombreMouvements && memeCompteEnBanque(autre, releve),
    ),
  }
}

/**
 * Refus dit, une fois connus les refus sans issue et le constat de la période arrêtée. La marche à suivre de la
 * déclôture n'est donnée que si rien d'autre ne bloque, et jamais pour une fiche de compte clôturée.
 */
function refusDeLaPeriode(sansIssue: readonly string[], periode: ReturnType<typeof lignesEnPeriodeArretee>, compteCloture: boolean): string | null {
  if (periode === null) return sansIssue.length > 0 ? sansIssue.join(' ') : null
  const dateArrete = dateIsoVersFr(periode.dateArrete)
  if (sansIssue.length > 0)
    return (
      `${sansIssue.join(' ')} Ses lignes sont aussi dans une période arrêtée (dernier arrêté clôturé du ${dateArrete}) : ` +
      'ne déclôturer et n’abandonner aucun arrêté pour ce relevé, cela ne suffirait pas.'
    )
  if (!compteCloture) return motifPeriodeArretee(periode, 'annulation')
  const lignes = periode.lignes > 1 ? `${periode.lignes} lignes de ce relevé sont datées` : '1 ligne de ce relevé est datée'
  return (
    `Ce compte est clôturé et ${lignes} au plus tard du ${dateArrete}, date de son dernier arrêté clôturé : ` +
    'le relevé ne s’annule qu’après la déclôture de cet arrêté.'
  )
}

/**
 * Date de l'arrêté en cours de la fiche si le relevé y entre : une de ses lignes est datée au plus tard de l'arrêté
 * (son solde compta sera recalculé) ou, pour un relevé sans ligne, il est clos au plus tard ce jour-là (le solde banque
 * de l'arrêté a pu être repris de son solde de clôture).
 */
function arreteEnCoursQuiCouvre(arretes: readonly ArreteRapprochement[], releve: ReleveImporte, dates: readonly string[]): string | null {
  const enCours = arretes.find((arrete) => arrete.banqueId === releve.banqueId && arrete.statut === 'En cours')
  if (!enCours) return null
  const reperes = dates.length > 0 ? dates : [releve.dateCloture]
  return reperes.some((date) => date <= enCours.dateArrete) ? enCours.dateArrete : null
}

/** Saisie d'une annulation : le motif choisi et la précision donnée. */
export interface SaisieAnnulation {
  motif: MotifAnnulationReleve
  precision?: string | null
}

/**
 * Saisie contrôlée : motif de la liste, précision rognée (vide : null), 200 caractères au plus, obligatoire pour « Autre
 * erreur ». Lève le refus, tel que l'écran le montre.
 */
export function validerSaisieAnnulation({ motif, precision }: SaisieAnnulation): { motif: MotifAnnulationReleve; precision: string | null } {
  if (!Object.hasOwn(MOTIFS_ANNULATION_RELEVE, motif)) throw new Error('Choisir le motif de l’annulation.')
  const texte = (precision ?? '').trim()
  if (texte.length > PRECISION_ANNULATION_MAX) throw new Error(`Précision : ${PRECISION_ANNULATION_MAX} caractères au plus.`)
  if (motif === 'autre' && texte === '') throw new Error(`Motif « ${MOTIFS_ANNULATION_RELEVE.autre} » : dire laquelle dans « Précision ».`)
  return { motif, precision: texte === '' ? null : texte }
}

import { dateIsoVersFr, dateVersIso, decomposerDateIso } from '@/lib/administrateur-judiciaire/domain/dates'
import { memeCompteEnBanque } from '@/lib/administrateur-judiciaire/domain/import/doublons-releves'
import {
  estImportCsv,
  estReleveAnnule,
  MOTIFS_ANNULATION_RELEVE,
  type ImportGarde,
  type MotifAnnulationReleve,
  type OrigineImport,
} from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { lignesEnPeriodeArretee, motifPeriodeArretee, type LignesEnPeriodeArretee } from '@/lib/administrateur-judiciaire/domain/periode-arretee'
import {
  refusArretesIllisibles,
  type ArreteRapprochement,
  type ElementRapprochement,
} from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import type { SoldeOuverture } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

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
 * altération et sans blanc », « Une écriture erronée est annulée par une écriture contraire ». Page de l'arrêté relue
 * sur Légifrance le 01/12/2026 (lecture automatique, par extraits, à refaire par une personne) : art. 4 et 5 en vigueur
 * depuis le 18 mars 2005, sans mention de modification ; l'art. 4 demande un libellé qui permette d'identifier la pièce
 * justificative, pas un motif. Ni avis juridique ni avis comptable.
 *
 * DATE DE L'ÉCRITURE CONTRAIRE : le jour de l'annulation (dateEcritureContraire, seul endroit qui la fixe). Règle déjà
 * validée dans le module (décision du 17/11/2026, J67, R121 et R122, rappelée dans domain/verrou-saisie.ts ; précédent :
 * l'annulation pour erreur de saisie du circuit des encaissements) : une erreur se corrige par une écriture contraire
 * datée dans la période ouverte, contrôlée sur SA date, jamais sur celle de l'écriture annulée. Rien n'est donc écrit à
 * la date d'une ligne ancienne, qui peut être dans un exercice clos. Le libellé porte le jour de l'écriture annulée.
 * Retour de la relecture du 01/12/2026 : la première version datait l'écriture contraire du jour de la ligne.
 * - Conséquence : entre le jour d'une ligne annulée et le jour de l'annulation, le solde du 512 lu sur TOUTES les
 *   écritures compte encore la ligne. Tout calcul de solde à une date passe donc par lignesVivantes : l'écran
 *   (TresorerieModule.tsx) et les arrêtés (db/rapprochements.ts, ouverture et clôture). Un nouveau calcul de solde daté
 *   doit faire de même.
 * - L'écriture contraire n'est pas contrôlée par la période arrêtée d'un rapprochement : elle n'entre dans le solde
 *   d'aucun arrêté (lignesVivantes l'écarte avec l'écriture qu'elle annule). Ce sont les LIGNES du relevé qui le sont
 *   (refus 3 ci-dessous) : les retirer changerait le solde figé d'un arrêté clôturé. Depuis la PR 848, ce n'est pas vrai
 *   de celles datées du jour du solde d'ouverture du compte ou d'avant, déjà comprises dans ce solde : le refus vaut
 *   quand même pour elles, comme à l'import (décision du 26/11/2026, rb-04 A).
 * - 🔴 Non contrôlé : le verrou de saisie (exercice clos, édition figée). Ce circuit d'écritures (journal de banque de
 *   l'écran) n'en compose aucun, l'import non plus. L'écriture contraire étant datée du jour courant, elle ne tombe
 *   dans un exercice clos que si l'exercice du jour l'est déjà.
 *
 * 🔵 CHOIX À VALIDER (référent métier et responsable du projet).
 * - Un encaissement du relevé imputé à un copropriétaire (contrepartie 450) fait refuser l'annulation : ce circuit ne
 *   sait pas défaire une imputation (solde du copropriétaire, dossier d'impayé). L'import imputant d'office les
 *   encaissements reconnus, ce refus est fréquent : à trancher (défaire l'imputation, ou déplacer le relevé).
 *
 * IMPORT CSV GARDÉ (décision du 02/12/2026 du référent métier, point #913 · 5, choix A) : il s'annule comme un relevé,
 * par les mêmes fonctions et avec les mêmes refus, celui des encaissements imputés compris, tel quel (le lever est un
 * autre point, #913 · 1). Ses lignes de banque le citent par `releve.releveId`, comme celles d'un relevé ; seul le
 * constat d'un autre relevé repris en partie ne le concerne pas (repriseEnPartieAilleurs).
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
 *    imputés, renvois à une ligne du relevé (pointage d'un arrêté qui compte, ventilation d'un 471 : refus de principe,
 *    rien de tel n'est encore écrit), fiche de compte clôturée dont un arrêté clôturé couvre les lignes. Un arrêté
 *    ABANDONNÉ n'est pas lu : il est définitif et hors de toute règle (décision du 26/11/2026, rb-01 A), ses éléments
 *    ne se défont plus, il ne peut donc pas faire refuser « à défaire d'abord » (retour de la relecture du 01/12/2026) ;
 * 3. seulement si rien d'autre ne bloque : lignes dans une période arrêtée, avec la marche à suivre de la déclôture
 *    (periode-arretee.ts, même règle que l'import).
 * Un arrêté en cours ne refuse rien (son solde se recalcule jusqu'à la clôture) : il est rendu pour être dit avant la
 * confirmation. Une fiche de compte clôturée ne refuse rien par elle-même : c'est un des cas visés par la décision.
 * Décision du 02/12/2026 (point 913 · 2, choix A, accord du référent métier) : les arrêtés d'un compte clôturé sont en
 * lecture seule (PR 857) et ne se déclôturent plus. Le refus d'un relevé de fiche clôturée couvert par un arrêté clôturé
 * le dit ; la règle ne change pas. Décision du 03/12/2026 (point 913 · b4, choix B) : il le dit en une seule phrase
 * (refusCompteCloture), sans parler d'une déclôture qui n'est plus possible.
 * Retour de la relecture du 02/12/2026 : les lignes datées du jour du solde d'ouverture du compte ou d'avant n'entrent ni
 * dans le solde du compte ni dans celui d'un arrêté (PR 848 ; db/sous-comptes-banque.ts). Le constat compte à part celles
 * qui y entrent (lignesDansLeSolde, lignesArreteEnCours) : la confirmation n'annonce que ce qui change vraiment.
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
  releve?: OrigineImport | null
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
 * Date de l'écriture contraire : le jour de l'annulation, à minuit heure locale comme les lignes d'un import (règle
 * validée le 17/11/2026, J67, R121 et R122 : voir l'en-tête). Seul endroit qui la fixe. L'écriture annulée est reçue
 * pour que l'autre choix (sa propre date) ne change qu'ici.
 */
const dateEcritureContraire = (_annulee: Pick<EcritureJournal, 'date'>, le: string): Date => {
  const { a, m, j } = decomposerDateIso(le)
  return new Date(a, m - 1, j)
}

/** Ce que l'écriture contraire reprend de l'annulation : son jour (AAAA-MM-JJ) et son motif. */
export interface AnnulationAEcrire {
  le: string
  motif: MotifAnnulationReleve
}

/**
 * Écritures contraires des écritures d'un relevé (512 puis 471), dans l'ordre reçu. Le libellé dit le jour et le motif
 * de l'annulation, le jour et le libellé de l'écriture annulée, et désigne le relevé annulé, qui en est la pièce
 * (arrêté du 14 mars 2005, art. 4, tel que le dépôt le cite : le libellé identifie la pièce justificative ; J67, R121 :
 * le libellé de l'écriture contraire identifie la pièce d'origine). Seul le motif de la liste y entre : la précision,
 * texte libre, reste sur le relevé gardé. Une écriture annulée sans date lisible : son jour n'est pas cité.
 */
export function ecrituresContraires(
  ecritures: readonly EcritureJournal[],
  releve: Pick<ImportGarde, 'id' | 'dateOuverture' | 'dateCloture'>,
  { le, motif }: AnnulationAEcrire,
): EcritureContraire[] {
  const { banque, aVentiler } = ecrituresDuReleve(ecritures, releve.id),
    entete = `Annulation du ${dateIsoVersFr(le)} (${MOTIFS_ANNULATION_RELEVE[motif]})`,
    designation = `relevé annulé du ${dateIsoVersFr(releve.dateOuverture)} au ${dateIsoVersFr(releve.dateCloture)}`
  return [...banque, ...aVentiler].map((annulee) => {
    const jourAnnule = dateVersIso(annulee.date),
      origine = jourAnnule ? `écriture du ${dateIsoVersFr(jourAnnule)} · ${annulee.libelle}` : annulee.libelle
    return {
      journalId: annulee.journalId,
      date: dateEcritureContraire(annulee, le),
      compte: annulee.compte,
      libelle: `${entete} · ${origine} · ${designation}`,
      montant: annulee.montant,
      sens: annulee.sens === 'debit' ? 'credit' : 'debit',
      annulation: { releveId: releve.id, ecritureId: annulee.id, le },
    }
  })
}

export interface EntreeConstatAnnulation {
  /** Relevé gardé, ou import CSV gardé (décision du 02/12/2026, point #913 · 5 A : mêmes règles). */
  releve: ImportGarde
  /** Écritures du journal de la copropriété du relevé. */
  ecritures: readonly EcritureJournal[]
  /** Arrêtés qui comptent (en cours, clôturés) de la fiche de compte du relevé ; jamais les arrêtés abandonnés. */
  arretes: readonly ArreteRapprochement[]
  /** Lignes de la fiche sans la forme d'un arrêté. */
  illisibles: number
  /** Fiche de compte clôturée. */
  compteCloture: boolean
  /** Solde d'ouverture de la fiche de compte ; null : aucun. */
  soldeOuverture: SoldeOuverture | null
  /** Autres relevés et imports CSV gardés de la copropriété. */
  autresReleves: readonly ImportGarde[]
}

export interface ConstatAnnulation {
  /** Écritures de banque (512) du relevé qui seraient annulées. */
  lignes: number
  /** Parmi elles, celles qui comptent dans le solde du compte : datées après son solde d'ouverture (toutes, s'il n'en a pas). */
  lignesDansLeSolde: number
  /** Écritures d'attente (471) qui le seraient avec elles. */
  aVentiler: number
  /** Motif du refus ; null : l'annulation est possible. */
  refus: string | null
  /** Date de l'arrêté en cours de la fiche qui couvre le relevé (AAAA-MM-JJ) : à dire avant la confirmation ; null : aucun. */
  arreteEnCours: string | null
  /** Lignes qui sortiraient du solde compta de cet arrêté ; 0 : il ne change pas. */
  lignesArreteEnCours: number
  /** Un autre relevé en place du même compte en banque a été repris en partie : ses mouvements écartés ne reviendront pas. */
  repriseEnPartie: boolean
}

const accord = (nombre: number, singulier: string, pluriel: string): string => `${nombre} ${nombre > 1 ? pluriel : singulier}`

/** Relevé et écritures qui ne correspondent pas : rien n'est deviné, tout est refusé. */
function refusDesNombres(releve: Pick<ImportGarde, 'nombreMouvementsRepris'>, { banque, aVentiler }: EcrituresDuReleve<EcritureJournal>): string | null {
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

/** Éléments d'arrêtés qui citent une de ces écritures, par leur identifiant ou par une pièce. */
function elementsQuiCitent(elements: readonly ElementRapprochement[], ids: ReadonlySet<string>): number {
  return elements.filter((element) => ids.has(element.id) || (element.pieces ?? []).some((piece) => ids.has(piece.id))).length
}

/** Constat d'un relevé, et ce qu'il faut pour choisir le refus à dire parmi plusieurs relevés (annulation-import.ts). */
export interface ExamenAnnulation {
  constat: ConstatAnnulation
  /** Nombre d'arrêtés clôturés à déclôturer pour lever le refus ; 0 : aucun refus, ou un refus que la déclôture ne lève pas. */
  arretesADecloturer: number
}

/**
 * Constat avant l'annulation d'un relevé : ce qui serait annulé, ce qui la refuse (voir l'ordre dans l'en-tête), et ce
 * qu'il faut dire avant de confirmer. Fait au clic par l'écran, puis de nouveau dans la transaction d'écriture, qui
 * fait foi.
 */
export const constaterAnnulation = (entree: EntreeConstatAnnulation): ConstatAnnulation => examinerAnnulation(entree).constat

/** Examen d'un relevé : son constat (constaterAnnulation), et les arrêtés que son refus demande de déclôturer. */
export function examinerAnnulation({
  releve,
  ecritures,
  arretes,
  illisibles,
  compteCloture,
  soldeOuverture,
  autresReleves,
}: EntreeConstatAnnulation): ExamenAnnulation {
  const duReleve = ecrituresDuReleve(ecritures, releve.id),
    dates = duReleve.banque.map((ecriture) => dateVersIso(ecriture.date) ?? ''),
    datesDuSolde = dates.filter((date) => soldeOuverture === null || date > soldeOuverture.au),
    base = {
      lignes: duReleve.banque.length,
      lignesDansLeSolde: datesDuSolde.length,
      aVentiler: duReleve.aVentiler.length,
      arreteEnCours: null,
      lignesArreteEnCours: 0,
      repriseEnPartie: false,
    },
    refuse = (refus: string): ExamenAnnulation => ({ constat: { ...base, refus }, arretesADecloturer: 0 })
  if (releve.annulation) return refuse(`Relevé déjà annulé le ${dateIsoVersFr(releve.annulation.le)}.`)
  const illisible = refusArretesIllisibles(illisibles)
  if (illisible) return refuse(illisible)

  const arreteEnCours = arreteEnCoursQuiCouvre(arretes, releve, dates),
    periode = lignesEnPeriodeArretee(arretes, releve.banqueId, dates),
    ids = new Set([...duReleve.banque, ...duReleve.aVentiler].map((ecriture) => ecriture.id)),
    pointes = elementsQuiCitent(arretes.flatMap((arrete) => arrete.elements), ids),
    sansIssue = [
      refusDesNombres(releve, duReleve),
      refusDesImputations(duReleve.imputations.length),
      refusDesRenvois(duReleve.renvois.length + pointes),
    ].filter((motif): motif is string => motif !== null)
  const constat = {
    ...base,
    refus: refusDeLaPeriode(sansIssue, periode, compteCloture),
    arreteEnCours,
    lignesArreteEnCours: arreteEnCours === null ? 0 : datesDuSolde.filter((date) => date <= arreteEnCours).length,
    repriseEnPartie: repriseEnPartieAilleurs(releve, autresReleves),
  }
  // Les arrêtés d'un compte clôturé ne se déclôturent plus : le refus est alors sans issue.
  const decloturable = sansIssue.length === 0 && !compteCloture
  return { constat, arretesADecloturer: decloturable ? (periode?.arretesConcernes ?? 0) : 0 }
}

/**
 * Vrai si un autre relevé en place du même compte en banque a été repris en partie. Un import CSV gardé n'a pas de compte
 * en banque lu, et n'est jamais repris en partie (ses doublons ne sont pas des lignes de l'import) : jamais pour lui, ni
 * à cause de lui (décision du 02/12/2026, point #913 · 5 A).
 */
function repriseEnPartieAilleurs(releve: ImportGarde, autresReleves: readonly ImportGarde[]): boolean {
  if (estImportCsv(releve)) return false
  return autresReleves.some(
    (autre) =>
      !estImportCsv(autre) &&
      autre.id !== releve.id &&
      !estReleveAnnule(autre) &&
      autre.nombreMouvementsRepris < autre.nombreMouvements &&
      memeCompteEnBanque(autre, releve),
  )
}

/**
 * Refus d'un relevé de fiche clôturée couvert par un arrêté clôturé, ou par plusieurs : une seule phrase, qui dit ce qui
 * bloque et qu'aucune déclôture n'est possible (décision du 03/12/2026, point 913 · b4, choix B ; elle remplace la marche
 * à suivre de la déclôture et la phrase de la décision du 02/12/2026, point 913 · 2 A, qui se lisaient mal ensemble).
 * - Plusieurs arrêtés : leur nombre, et les dates du plus ancien et du dernier ; « 1 ligne » quand ils n'en couvrent qu'une.
 * - Un arrêté resté en cours sur une fiche clôturée n'est plus cité. Depuis la PR 857, l'écran ne produit plus ce cas (une
 *   fiche ne se clôture pas tant qu'un arrêté y est en cours) : il ne reste possible que pour une fiche clôturée avant
 *   cette règle, ou écrite hors de l'écran.
 */
function refusCompteCloture({ lignes, dateArrete, arretesConcernes, plusAncienArrete }: LignesEnPeriodeArretee): string {
  const dernier = dateIsoVersFr(dateArrete)
  if (arretesConcernes > 1)
    return (
      `Ce compte est clôturé et ${arretesConcernes} de ses arrêtés clôturés, du ${dateIsoVersFr(plusAncienArrete)} au ${dernier}, ` +
      `couvrent ${lignes > 1 ? 'des lignes' : '1 ligne'} de ce relevé\u00A0: ils ne se déclôturent plus, et ce relevé ne s’annule plus depuis cet écran.`
    )
  return (
    `Ce compte est clôturé et son arrêté clôturé du ${dernier} couvre ${accord(lignes, 'ligne', 'lignes')} de ce relevé\u00A0: ` +
    'il ne se déclôture plus, et ce relevé ne s’annule plus depuis cet écran.'
  )
}

/**
 * Refus dit, une fois connus les refus sans issue et le constat de la période arrêtée. La marche à suivre de la
 * déclôture n'est donnée que si rien d'autre ne bloque, et jamais pour une fiche de compte clôturée : un arrêté
 * abandonné ne s'y refait pas (aucun nouvel arrêté sur un compte clôturé). Pour elle, voir refusCompteCloture.
 */
function refusDeLaPeriode(sansIssue: readonly string[], periode: LignesEnPeriodeArretee | null, compteCloture: boolean): string | null {
  if (periode === null) return sansIssue.length > 0 ? sansIssue.join(' ') : null
  if (sansIssue.length > 0)
    return (
      `${sansIssue.join(' ')} Ses lignes sont aussi dans une période arrêtée (dernier arrêté clôturé du ${dateIsoVersFr(periode.dateArrete)}) : ` +
      'ne déclôturer et n’abandonner aucun arrêté pour ce relevé, cela ne suffirait pas.'
    )
  return compteCloture ? refusCompteCloture(periode) : motifPeriodeArretee(periode, 'annulation')
}

/**
 * Date de l'arrêté en cours de la fiche si le relevé y entre : une de ses lignes est datée au plus tard de l'arrêté
 * (son solde compta sera recalculé) ou, pour un relevé sans ligne, il est clos au plus tard ce jour-là (le solde banque
 * de l'arrêté a pu être repris de son solde de clôture).
 */
function arreteEnCoursQuiCouvre(arretes: readonly ArreteRapprochement[], releve: Pick<ImportGarde, 'banqueId' | 'dateCloture'>, dates: readonly string[]): string | null {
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

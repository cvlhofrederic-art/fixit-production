import type { Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { COMPTE_BANQUE_NON_RATTACHE, compteBanque } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import type { AvertissementCompteRecree } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/compte-recree'
import { ibanGroupe, ibanNormalise } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { dateIsoVersFr, dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  dedoublonnerRelevesStructures,
  type ComparaisonReleve,
  type ReleveReconnu,
} from '@/lib/administrateur-judiciaire/domain/import/doublons-releves'
import { lireReleve, type FormatReleve, type LectureReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import {
  cleLigneReleve,
  dedoublonnerReleve,
  proposerImputations,
  type ConfianceImputation,
  type LigneReleve,
  type PropositionImputation,
} from '@/lib/administrateur-judiciaire/domain/import/releve-bancaire'
import { designationReleve, formaterMontantMineur, type ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import {
  dejaImporteSurCompte,
  sansEmpreinte,
  type ImportGarde,
  type ReleveImporte,
  type ReleveRepris,
} from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { lignesEnPeriodeArretee, motifPeriodeArretee } from '@/lib/administrateur-judiciaire/domain/periode-arretee'
import type { ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import type { SoldeOuverture } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Analyse d'un relevé avant son import, pour l'écran « Banque et recouvrement » (ImportRelevePanel.tsx) : lecture,
 * doublons et imputations proposées, sur le compte bancaire choisi. Lecture et dédoublonnage sont ceux du domaine
 * (domain/import/, mémo de branchement des relevés du 20/11/2026). Fonctions pures.
 * - Format détecté par lireReleve : CSV, CFONB 120 ou camt.053 ; l'IBAN du compte choisi est le seul compte attendu
 *   (comptesAttendus) : un relevé d'un autre compte est refusé.
 * - Doublons d'un CSV : dedoublonnerReleve, inchangé, sur les lignes déjà enregistrées au sous-compte 512 du compte
 *   choisi et les lignes non rattachées (« 512 » seul, importées avant le choix du compte, dont le compte n'est pas
 *   connu) ; sans compte choisi, toutes les lignes de banque de la copropriété, comme avant. Réponse du référent métier
 *   du 01/12/2026 (q858-08, #858 · 8 de la page du 01/12, choix C) : les lignes des autres fiches du même IBAN, actives ou
 *   clôturées, sont lues « comme celles d'une seule fiche » (autresFichesDuMemeIban) ; un CSV ne reprend donc pas une ligne
 *   déjà enregistrée sur l'une d'elles.
 * - Doublons d'un relevé structuré : dedoublonnerRelevesStructures, JAMAIS dedoublonnerReleve (qui confondrait deux
 *   mouvements identiques d'un relevé dont le solde vient d'être contrôlé). Décision du 26/11/2026 du référent métier
 *   (PR 799, points 10 B et 11 B) : les relevés importés sont gardés (table « relevesImportes ») avec, sur chaque ligne,
 *   les informations de son mouvement ; ceux de la copropriété sont relus ici (dejaImporteSurCompte). Un relevé déjà
 *   importé est reconnu : ses mouvements sont écartés, relevé par relevé, et les autres relevés du fichier
 *   restent importables (🔵 choix : chaque relevé retenu a son solde contrôlé, l'écarter ne fausse pas les autres, et
 *   une banque redonne souvent dans un fichier des relevés déjà transmis ; bloquer tout le fichier obligerait à le
 *   retoucher à la main). L'analyse le dit par un message par relevé (`relevesDejaImportes`), hors des avertissements.
 *   Un mouvement d'un relevé nouveau déjà importé d'un autre relevé (même référence de la banque) est écarté seul.
 *   Les relevés nouveaux, avec leurs mouvements repris, sont rendus pour être gardés à l'import (`relevesAImporter`) ;
 *   un relevé nouveau sans mouvement repris en fait partie (il est gardé pour son solde de clôture).
 * - Retours de la relecture du 27/11/2026. Le relevé est comparé aux relevés gardés de TOUTE la copropriété, et non à
 *   ceux de la seule fiche de compte choisie : deux fiches peuvent porter le même IBAN (fiche clôturée puis recréée,
 *   saisie en double ; domain/comptes-bancaires.ts : « deux fiches d'un même IBAN sont un seul compte »), et le même
 *   relevé écrit sur les deux serait compté deux fois dans la trésorerie du syndicat. La comparaison du domaine porte
 *   sur le compte en banque du relevé (IBAN ou RIB) : un relevé d'un autre compte en banque n'est jamais confondu. Le
 *   message dit sur quelle fiche le relevé a été importé (`comptes`). Même identifiant qu'un relevé gardé mais contenu
 *   différent : ce n'est pas le même relevé, il n'est pas dit « déjà importé » ; il a ses messages (`relevesAVerifier`)
 *   et son état (« a_verifier »).
 * - Réponse du référent métier du 28/11/2026 (point #858 · 2, choix A) : ce relevé reste refusé, et l'écran dit quoi
 *   faire, « demander à la banque un relevé sous un nouvel identifiant » (`motifsAVerifier`,
 *   MARCHES_A_SUIVRE_RELEVE_A_VERIFIER). Un relevé sans identifiant commun avec un relevé gardé (CFONB 120), de même
 *   compte et de même période (mêmes dates de début et de fin) mais de soldes ou de totaux différents, est traité de
 *   même (domain/import/doublons-releves.ts, comparaison « periode ») : non repris, à vérifier, avec sa marche à suivre.
 * - Retours de la relecture du 28/11/2026. Marche à suivre du motif « periode » (🔵 texte proposé, à valider) : comparer
 *   les deux relevés et demander à la banque lequel est juste. Elle ne parle plus du CFONB 120 : le motif vaut aussi pour
 *   un relevé camt.053 analysé face à un relevé gardé d'un CFONB 120. Elle ne fait plus demander un relevé « sur une autre
 *   période » : une période qui chevauche la première sans lui être égale serait acceptée comme un relevé distinct, et ses
 *   mouvements sans référence ni numéro d'écriture repris une seconde fois (limite du dédoublonnage, voir le domaine).
 *   Un relevé de même identifiant ou de même période qu'un relevé placé plus haut DANS LE MÊME FICHIER, mais d'un autre
 *   contenu, est traité comme face à un relevé gardé : état « a_verifier », message parmi `relevesAVerifier` (qui dit
 *   « un relevé placé plus haut dans ce fichier », et non « déjà importé » : l'autre relevé ne l'est pas), marche à
 *   suivre de son motif ; il n'est plus dit « déjà dans le fichier », réservé au même relevé répété. `aVerifierDansLeFichier`
 *   compte ces relevés, pour l'annonce aux lecteurs d'écran.
 * - Lignes sans relevé gardé (CSV, import antérieur à la table : aucune empreinte, et aucune n'est inventée) : un relevé
 *   qui les contient n'est pas reconnu. Une ligne d'un import CSV gardé (décision du 02/12/2026, point #913 · 5 A) en est
 *   une aussi : elle cite son import, mais n'a pas d'empreinte (sansEmpreinte) ; l'analyse d'un relevé structuré le dit (`limiteEmpreintes`), en distinguant les
 *   lignes du compte choisi des lignes non rattachées à un compte (« 512 » seul). Un mouvement de même date, montant et
 *   libellé qu'une telle ligne est gardé, avec un avertissement, comme avant. Réponse du référent métier du 28/11/2026
 *   (point #858 · 6, choix A) : la limite n'est dite que « si la période du relevé analysé recouvre la date de ces
 *   lignes », c'est-à-dire si une de ces lignes au moins est datée dans la période d'un relevé du fichier, bornes
 *   comprises ; seules ces lignes décident de ce qui est dit (du compte, non rattachées, ou les deux). 🔵 Choix déduit, à
 *   valider : une ligne à la date illisible est tenue pour datée dans la période (on ne peut pas l'exclure).
 * - Réponses du référent métier du 01/12/2026. Point q858-07 (#858 · 7 de la page du 01/12), choix B : « Ne compter que la
 *   période des relevés qui seront importés (relevés nouveaux). » La période d'un relevé déjà importé ou à vérifier ne
 *   fait plus dire la limite : aucun de ses mouvements n'est repris (un relevé répété dans le fichier a la période de son
 *   premier exemplaire, qui seul décide). Point q858-08 (#858 · 8 de la même page), choix C : les lignes sans relevé gardé
 *   des autres fiches du même IBAN, actives ou clôturées, font dire la limite comme celles du compte choisi (même bandeau,
 *   même texte, aucun élément d'écran nouveau), et l'avertissement des mouvements semblables les lit de même. Une fiche
 *   sans IBAN, ou que l'écran ne connaît pas, n'est rapprochée d'aucune autre. L'analyse garde la liste de ces fiches : si
 *   elle change avant l'import, l'analyse est abandonnée (analyseValablePour, retour de la relecture du 02/12/2026).
 *   Ne pas confondre avec les points #858 · 7 et #858 · 8 de la page du 28/11/2026 (p858-07 : refus d'une seconde fiche
 *   active du même IBAN, domain/comptes-bancaires.ts ; p858-08 : solde d'ouverture proposé depuis le premier relevé, non
 *   fait, après la fusion des PR 848 et 858).
 * - Import bloqué (`blocage`) : fichier structuré ou non reconnu dont la lecture a rendu une erreur (relevé refusé,
 *   fichier illisible) ; les relevés lus restent montrés. Compte choisi sans IBAN : un relevé structuré ne peut pas lui
 *   être rapproché. Un CSV garde son comportement : lignes non lues signalées, les autres importables.
 * - Solde d'ouverture du compte choisi (décision du 26/11/2026, PR 799, point 2 ; réponses du référent métier du
 *   28/11/2026, PR 848, points 2 et 3 : solde de fin de journée, lignes déjà comprises gardées) : une ligne retenue datée
 *   de son jour ou d'avant est gardée, avec un avertissement : elle n'entrera pas dans le solde du compte
 *   (db/sous-comptes-banque.ts). Correctif du 02/12/2026 : cet avertissement est ajouté à chaque affichage
 *   (avecSoldeOuverture), et non figé à l'analyse ; il suit un solde d'ouverture saisi, déplacé ou retiré après elle, sans
 *   refaire l'analyse ni perdre les imputations choisies.
 * - Décisions du 02/12/2026 du référent métier. q858b-04 (#858 · b4), choix B : la limite des lignes sans relevé gardé n'est
 *   pas dite « quand aucune ligne ne sera écrite » (relevé nouveau sans mouvement, ou dont toutes les lignes sont déjà
 *   écartées) ; lu pour le fichier entier (🔵 à valider). q858b-01 (#858 · b1), choix A : sur un compte sans solde
 *   d'ouverture dont une fiche clôturée porte l'IBAN, un avertissement dit de saisir ce solde (compte-recree.ts) ; les
 *   lignes écartées et les soldes ne changent pas. Décision du 03/12/2026, point #934 · c2 A : solde d'ouverture daté avant
 *   le dernier jour connu de cette fiche clôturée, un avertissement dit de le remplacer (même fonction, même fin de texte).
 * - Période arrêtée protégée (décision du 26/11/2026, rb-04 A) : avecPeriodeArretee ajoute le blocage d'un relevé, quel
 *   que soit son format, dont une ligne retenue est datée au plus tard du dernier arrêté clôturé du compte.
 */

/** Pastille de confiance d'un rapprochement proposé (clés = champ confiance de proposerImputations). */
export const PILL_CONFIANCE_RAPPROCHEMENT: Record<ConfianceImputation, { kind: string; label: string }> = {
  forte: {
    kind: 'sage',
    label: 'Forte',
  },
  probable: {
    kind: 'amber',
    label: 'Probable',
  },
}

/** Libellé de chaque format lu. */
export const LIBELLES_FORMAT_RELEVE: Record<FormatReleve, string> = {
  csv: 'CSV',
  cfonb120: 'CFONB 120',
  camt053: 'camt.053 (ISO 20022)',
  inconnu: 'non reconnu',
}

/** Copropriétaire proposé à l'imputation d'un encaissement. */
export interface CoproprietaireImputable {
  id: string
  nom: string
  solde: number
}

/** Copropriétaire choisi pour chaque ligne retenue (index de ligne → id, « » = ne pas imputer). */
export type SelectionsImputation = Record<string, string>

/** Relevé structuré lu, tel que l'écran le montre. */
export interface ReleveLu {
  rang: number
  /** « Relevé 1 (IBAN …, du … au …) ». */
  designation: string
  ancienSolde: string
  nouveauSolde: string
  mouvements: number
  /**
   * « deja_importe » : même relevé plus haut dans le fichier ; « importe_avant » : relevé gardé d'un import précédent
   * (sur ce compte ou sur une autre fiche du même compte en banque) ; « a_verifier » : même identifiant qu'un relevé gardé
   * ou qu'un relevé placé plus haut dans le fichier, contenu différent, ou, sans identifiant commun, même période et
   * soldes ou totaux différents. Dans les trois cas, aucun de ses mouvements n'est repris.
   */
  etat: 'nouveau' | 'deja_importe' | 'importe_avant' | 'a_verifier'
}

/**
 * Ce qui fait écarter un relevé « à vérifier » : l'identifiant d'un autre relevé (gardé, ou placé plus haut dans le
 * fichier), ou sa période (relevé sans identifiant commun).
 */
export type MotifAVerifier = Exclude<ComparaisonReleve, 'identique'>

/**
 * Marche à suivre dite dans le bandeau « Relevé non repris, à vérifier », une par motif (réponse du référent métier du
 * 28/11/2026, point #858 · 2, choix A : « dire à l'écran quoi faire (demander à la banque un relevé sous un nouvel
 * identifiant) »). 🔵 Texte du motif « periode » proposé, à valider (retours de la relecture du 28/11/2026, voir
 * l'en-tête) : il vaut quel que soit le format du relevé analysé, et que l'autre relevé soit gardé ou placé plus haut dans
 * le fichier ; il ne pousse pas à obtenir un relevé sur une période qui chevaucherait la première.
 */
export const MARCHES_A_SUIVRE_RELEVE_A_VERIFIER: Record<MotifAVerifier, string> = {
  identifiant: 'Marche à suivre : demander à la banque un relevé sous un nouvel identifiant.',
  periode: 'Marche à suivre : comparer les deux relevés et demander à la banque lequel est juste ; le relevé non repris ne remplace pas l’autre.',
}

/** Ordre dans lequel les marches à suivre sont dites. */
const MOTIFS_A_VERIFIER: readonly MotifAVerifier[] = ['identifiant', 'periode']

/**
 * Lignes sans relevé gardé qui limitent la reconnaissance d'un relevé : celles du compte choisi, celles qui ne sont
 * rattachées à aucun compte (« 512 » seul), ou les deux.
 */
export type LimiteEmpreintes = 'compte' | 'non_rattachees' | 'compte_et_non_rattachees'

/** Fiche de compte bancaire de la copropriété, telle que l'écran la nomme (« Compte principal · …0189 »). */
export interface CompteNomme {
  id: string
  libelle: string
  /** Fiche clôturée. */
  cloture: boolean
  /** IBAN de la fiche : deux fiches du même IBAN sont un seul compte en banque (réponse du 01/12/2026, q858-08 C). Absent ou null : inconnu. */
  iban?: string | null
}

/** Relevé analysé : lignes retenues et doublons écartés, rapprochements proposés, erreurs de lecture. */
export interface AnalyseReleve {
  /** Compte bancaire choisi au moment de l'analyse ; null : aucun (import impossible). */
  compteId: string | null
  /** IBAN de ce compte au moment de l'analyse (seul compte attendu d'un relevé structuré) ; null : aucun. */
  compteIban: string | null
  /** Autres fiches du même IBAN au moment de l'analyse, dont les lignes ont été lues (identifiants ; voir analyseValablePour). */
  autresFiches: string[]
  format: FormatReleve
  retenues: LigneReleve[]
  doublons: LigneReleve[]
  rapprochements: PropositionImputation<LigneReleve, CoproprietaireImputable>[]
  /** CSV : lignes non lues ; relevé structuré : relevés refusés, fichier illisible. Toutes gardées. */
  erreurs: string[]
  /** Avertissements de la lecture ; ceux du solde d'ouverture s'y ajoutent à l'affichage (avecSoldeOuverture). */
  avertissements: string[]
  /** Relevés structurés lus (vide pour un CSV), dans l'ordre du fichier. */
  releves: ReleveLu[]
  /** Motif qui bloque l'import du fichier ; null : import possible (si un compte est choisi). */
  blocage: string | null
  /**
   * Relevé structuré : des lignes sans relevé gardé (CSV, import antérieur à la table), datées dans la période d'un relevé
   * nouveau du fichier, existent sur le compte (la fiche choisie ou une autre fiche du même IBAN), ou sans compte ; un
   * relevé qui les contient n'est pas reconnu (voir l'en-tête). Null : aucune, ou aucune ligne à écrire.
   */
  limiteEmpreintes: LimiteEmpreintes | null
  /**
   * Un message par relevé du fichier déjà importé lors d'un import précédent, sur ce compte ou sur une autre fiche de la
   * copropriété (bandeau de l'écran).
   */
  relevesDejaImportes: string[]
  /**
   * Un message par relevé du fichier non repris pour son identifiant, celui d'un autre relevé d'un autre contenu, ou pour
   * sa période, celle d'un autre relevé du même compte aux soldes ou aux totaux différents (relevé sans identifiant
   * commun). L'autre relevé est un relevé gardé, ou un relevé placé plus haut dans le fichier.
   */
  relevesAVerifier: string[]
  /** Motifs de ces relevés, chacun une fois, « identifiant » avant « periode » : une marche à suivre par motif. */
  motifsAVerifier: MotifAVerifier[]
  /** Parmi ces relevés, nombre de ceux écartés face à un relevé placé plus haut dans le fichier (les autres : face à un relevé gardé). */
  aVerifierDansLeFichier: number
  /** Relevés nouveaux du fichier, chacun avec ses mouvements repris : à garder à l'import (vide pour un CSV). */
  relevesAImporter: ReleveRepris[]
}

export interface EntreeAnalyseReleve {
  texte: string
  /** Compte bancaire choisi ; null : aucun. */
  compte: { id: string; iban: string | null } | null
  /** Écritures de banque (« 512 » et sous-comptes) du journal de la copropriété, avec leur origine (`releve`) si elles en ont une. */
  lignesBanque: readonly Pick<Ecriture, 'compte' | 'date' | 'libelle' | 'montant' | 'sens' | 'releve'>[]
  personnes: readonly CoproprietaireImputable[]
  /**
   * Relevés importés gardés de la copropriété, toutes ses fiches de compte : tous sont comparés. Les imports CSV gardés
   * peuvent y être : sans empreinte, ils ne sont comparés à rien. Absent : aucun.
   */
  relevesImportes?: readonly ImportGarde[]
  /**
   * Fiches de compte de la copropriété, actives et clôturées : pour dire sur laquelle un relevé a été importé, et pour lire
   * les lignes des autres fiches du même IBAN que le compte choisi. Absent : aucune.
   */
  comptes?: readonly CompteNomme[]
}

export const BLOCAGE_ERREUR_FICHIER =
  'Import bloqué : le fichier contient une erreur. Un relevé manquant fausserait le solde du compte et le rapprochement : corriger le fichier, puis l’analyser à nouveau.'

export const BLOCAGE_COMPTE_SANS_IBAN =
  'Import bloqué : compte choisi sans IBAN, un relevé CFONB 120 ou camt.053 ne peut pas lui être rapproché. Saisir son IBAN dans « Comptes bancaires du mandat ».'

/** Seuil de taille d'un fichier de relevé, lu en entier en mémoire (🔵 seuil provisoire du mémo, à fixer). */
export const TAILLE_MAX_RELEVE_OCTETS = 10 * 1024 * 1024

/** Refus d'un fichier trop gros, avant sa lecture ; null s'il peut être lu. */
export function refusTailleReleve(octets: number): string | null {
  if (octets <= TAILLE_MAX_RELEVE_OCTETS) return null
  const mo = (octets / (1024 * 1024)).toFixed(1).replace('.', ',')
  return `Fichier de ${mo} Mo : au-delà de ${TAILLE_MAX_RELEVE_OCTETS / (1024 * 1024)} Mo, le relevé n’est pas lu (seuil provisoire).`
}

/**
 * Marques d'ordre des octets (BOM) reconnues, comme le faisait FileReader.readAsText (détection du standard Encoding) :
 * un fichier « Texte Unicode » (UTF-16 avec sa marque, souvent séparé par des tabulations) reste lisible.
 */
const MARQUES_ORDRE_OCTETS: readonly { octets: readonly number[]; encodage: string }[] = [
  { octets: [0xef, 0xbb, 0xbf], encodage: 'utf-8' },
  { octets: [0xff, 0xfe], encodage: 'utf-16le' },
  { octets: [0xfe, 0xff], encodage: 'utf-16be' },
]

/** Encodage désigné par la marque d'ordre des octets du début du fichier ; null sans marque. */
function encodageDeLaMarque(octets: ArrayBuffer): string | null {
  const debut = new Uint8Array(octets, 0, Math.min(3, octets.byteLength))
  return MARQUES_ORDRE_OCTETS.find((marque) => marque.octets.every((octet, rang) => debut[rang] === octet))?.encodage ?? null
}

/**
 * Texte d'un fichier de relevé. Avec une marque d'ordre des octets : l'encodage qu'elle désigne (UTF-8, UTF-16), marque
 * retirée. Sans marque : UTF-8 (camt.053 déclaré en UTF-8, CFONB en ASCII), à défaut Windows-1252 (CFONB en Latin-1 avec
 * accents, hors norme mais possible). Un caractère par octet dans ce dernier cas : la longueur de 120 caractères des
 * enregistrements CFONB est préservée.
 */
export function decoderTexteReleve(octets: ArrayBuffer): string {
  const marque = encodageDeLaMarque(octets)
  if (marque) return new TextDecoder(marque).decode(octets)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets)
  } catch (erreur) {
    // Octets invalides en UTF-8 (seule erreur levée par un décodeur « fatal ») : relecture en Windows-1252.
    if (!(erreur instanceof TypeError)) throw erreur
    return new TextDecoder('windows-1252').decode(octets)
  }
}

/** Ligne de relevé d'une écriture de banque : date ISO, montant signé (débit = encaissement positif). */
const ligneDeLEcriture = (ecriture: Pick<Ecriture, 'date' | 'libelle' | 'montant' | 'sens'>): LigneReleve => ({
  date: dateVersIso(ecriture.date) || '',
  libelle: ecriture.libelle,
  montant: ecriture.sens === 'debit' ? ecriture.montant : -ecriture.montant,
})

/**
 * Identifiants des autres fiches de la copropriété qui portent l'IBAN du compte choisi, actives ou clôturées (réponse du
 * référent métier du 01/12/2026, q858-08, #858 · 8 de la page du 01/12, choix C : leurs lignes sont lues « comme celles
 * d'une seule fiche »). Aucun compte choisi, ou compte choisi sans IBAN : aucune.
 */
function autresFichesDuMemeIban(compte: EntreeAnalyseReleve['compte'], fiches: readonly CompteNomme[]): string[] {
  const iban = ibanNormalise(compte?.iban)
  if (iban === '') return []
  return fiches.filter((fiche) => fiche.id !== compte?.id && ibanNormalise(fiche.iban) === iban).map((fiche) => fiche.id)
}

/** Sous-comptes 512 du compte choisi et des autres fiches du même IBAN ; null : aucun compte choisi. */
const sousComptesDuMemeIban = (compte: EntreeAnalyseReleve['compte'], autresFiches: readonly string[]): ReadonlySet<string> | null =>
  compte ? new Set([compte.id, ...autresFiches].map(compteBanque)) : null

/**
 * Lignes déjà enregistrées comparées au relevé : voir l'en-tête. `sousComptes` : ceux du compte choisi et des autres
 * fiches du même IBAN ; null : aucun compte choisi, toutes les lignes de banque de la copropriété.
 */
function lignesExistantes(entree: EntreeAnalyseReleve, sousComptes: ReadonlySet<string> | null): LigneReleve[] {
  return entree.lignesBanque
    .filter((ecriture) => sousComptes === null || sousComptes.has(ecriture.compte) || ecriture.compte === COMPTE_BANQUE_NON_RATTACHE)
    .map(ligneDeLEcriture)
}

/**
 * Texte du domaine tel que l'écran le montre (décision du 26/11/2026, PR 799, rb-c08 A) : l'IBAN d'un relevé camt.053 est
 * groupé par quatre, comme partout ailleurs dans le module. Le domaine garde l'IBAN tel que lu dans le fichier.
 */
export const textePourEcran = (texte: string): string =>
  texte
    .replaceAll(/\bIBAN ([A-Z]{2}\d{2}[A-Z0-9]{11,30})\b/g, (_, iban: string) => `IBAN ${ibanGroupe(iban)}`)
    // Nom court d'une fiche (« Compte principal · …7849 ») : « … » et les quatre chiffres restent sur la même ligne (joint insécable).
    .replaceAll(/…(?=\d)/g, '…⁠')

/** Montant d'un relevé lu pour « Relevés lus » : le symbole de l'euro à la place du code « EUR » (rb-c08 A) ; autre devise : son code. */
const montantLu = (montantMineur: number, decimales: number, devise: string): string =>
  formaterMontantMineur(montantMineur, decimales, devise).replace(/\u00a0EUR$/, '\u00a0€')

/** Motif du blocage sans son préambule « Import bloqué : » (le bandeau le porte en titre), première lettre en majuscule. */
export function texteBlocage(blocage: string): string {
  const texte = blocage.replace(/^Import bloqué\s*:\s*/, '')
  return texte.charAt(0).toLocaleUpperCase('fr-FR') + texte.slice(1)
}

const releveLu = (releve: ReleveCompte, etat: ReleveLu['etat']): ReleveLu => ({
  rang: releve.rang,
  designation: textePourEcran(designationReleve(releve.rang, releve.compte, releve.dateOuverture, releve.dateCloture)),
  ancienSolde: montantLu(releve.soldeOuvertureMineur, releve.decimales, releve.devise),
  nouveauSolde: montantLu(releve.soldeClotureMineur, releve.decimales, releve.devise),
  mouvements: releve.mouvements.length,
  etat,
})

/** Avertissement des mouvements qui ressemblent à des lignes déjà enregistrées (gardés : voir l'en-tête). */
function avertissementRessemblances(lignes: readonly LigneReleve[], existantes: readonly LigneReleve[]): string[] {
  const cles = new Set(existantes.map(cleLigneReleve)),
    nombre = lignes.filter((ligne) => cles.has(cleLigneReleve(ligne))).length
  if (nombre === 0) return []
  const accord = nombre > 1 ? 'mouvements' : 'mouvement'
  return [
    `${nombre} ${accord} de même date, même montant et même libellé qu’une ligne déjà enregistrée sur ce compte : relevé peut-être déjà importé, à vérifier.`,
  ]
}

/** Avertissement des lignes retenues datées du jour du solde d'ouverture du compte choisi, ou d'avant (gardées : voir l'en-tête). */
function avertissementAvantOuverture(lignes: readonly LigneReleve[], ouverture: SoldeOuverture): string[] {
  const nombre = lignes.filter((ligne) => ligne.date <= ouverture.au).length
  if (nombre === 0) return []
  const au = dateIsoVersFr(ouverture.au)
  return [
    nombre > 1
      ? `${nombre} lignes datées au plus tard du ${au}, date du solde d’ouverture du compte : tenues pour déjà comprises dans ce solde, elles n’entreront pas dans le solde du compte.`
      : `1 ligne datée au plus tard du ${au}, date du solde d’ouverture du compte : tenue pour déjà comprise dans ce solde, elle n’entrera pas dans le solde du compte.`,
  ]
}

type ResultatLecture = Pick<
  AnalyseReleve,
  | 'retenues'
  | 'doublons'
  | 'avertissements'
  | 'releves'
  | 'limiteEmpreintes'
  | 'relevesDejaImportes'
  | 'relevesAVerifier'
  | 'motifsAVerifier'
  | 'aVerifierDansLeFichier'
  | 'relevesAImporter'
>

/** CSV : dédoublonnage de l'import existant, inchangé ; ni relevé à garder, ni relevé reconnu. */
function lectureCsv(lecture: LectureReleve, existantes: LigneReleve[]): ResultatLecture {
  const { retenues, doublons } = dedoublonnerReleve(lecture.lignes, existantes)
  return {
    retenues,
    doublons,
    avertissements: lecture.avertissements,
    releves: [],
    limiteEmpreintes: null,
    relevesDejaImportes: [],
    relevesAVerifier: [],
    motifsAVerifier: [],
    aVerifierDansLeFichier: 0,
    relevesAImporter: [],
  }
}

/** « ses 4 mouvements ne sont pas repris », « son mouvement n'est pas repris », « aucun mouvement ». */
function mouvementsNonRepris(nombre: number): string {
  if (nombre === 0) return 'aucun mouvement'
  return nombre === 1 ? 'son mouvement n’est pas repris' : `ses ${nombre} mouvements ne sont pas repris`
}

/**
 * « sur ce compte le JJ/MM/AAAA » pour un relevé gardé sur la fiche choisie ; sinon « le JJ/MM/AAAA sur un autre compte de
 * la copropriété », avec le nom de la fiche quand l'écran la connaît, et « clôturé » si elle l'est.
 */
function ouEtQuand(garde: ReleveImporte, entree: EntreeAnalyseReleve): string {
  const le = dateIsoVersFr(garde.dateImport)
  if (garde.banqueId === entree.compte?.id) return `sur ce compte le ${le}`
  const fiche = entree.comptes?.find((compte) => compte.id === garde.banqueId),
    nom = fiche ? ` (« ${fiche.libelle} »${fiche.cloture ? ', clôturé' : ''})` : ''
  return `le ${le} sur un autre compte de la copropriété${nom}`
}

/** Relevé du fichier reconnu, avec le relevé gardé qui l'a fait reconnaître ; null : un relevé placé plus haut dans le fichier. */
interface ReleveClasse {
  reconnu: ReleveReconnu
  garde: ReleveImporte | null
}

/**
 * Message d'un relevé du fichier reconnu. Relevé gardé d'un import précédent : où et quand il a été importé. Relevé à
 * vérifier face à un relevé du même fichier : « un relevé placé plus haut dans ce fichier » (il n'est pas importé).
 */
function messageReleveReconnu({ reconnu: { releve, comparaison }, garde }: ReleveClasse, entree: EntreeAnalyseReleve): string {
  const designation = designationReleve(releve.rang, releve.compte, releve.dateOuverture, releve.dateCloture),
    ou = garde ? ouEtQuand(garde, entree) : '',
    autre = garde ? `un relevé importé ${ou}` : 'un relevé placé plus haut dans ce fichier'
  if (comparaison === 'identifiant')
    return (
      `${designation} : même identifiant « ${releve.identifiant ?? ''} » qu’${autre}, mais période, soldes ou ` +
      'totaux différents ; relevé non repris, à vérifier.'
    )
  if (comparaison === 'periode') return `${designation} : même période qu’${autre}, mais soldes ou totaux différents ; relevé non repris, à vérifier.`
  return `${designation} : déjà importé ${ou}, ${mouvementsNonRepris(releve.mouvements.length)}.`
}

/**
 * Vrai si la date est dans la période d'un des relevés, bornes comprises (réponse du 28/11/2026, point #858 · 6 A). Date
 * illisible : tenue pour dans la période, faute de pouvoir l'exclure. Sans relevé : faux, aucune période à recouvrir.
 */
function dansUnePeriode(date: unknown, releves: readonly ReleveCompte[]): boolean {
  if (releves.length === 0) return false
  const iso = dateVersIso(date)
  return iso === null || releves.some((releve) => releve.dateOuverture <= iso && iso <= releve.dateCloture)
}

/**
 * Limite des lignes sans relevé gardé : voir l'en-tête ; null sans compte choisi, ou sans aucune de ces lignes datée dans
 * la période d'un relevé nouveau du fichier (`nouveaux` : les relevés qui seront importés ; réponse du 01/12/2026,
 * q858-07 B). `sousComptes` : ceux du compte choisi et des autres fiches du même IBAN (même réponse, q858-08 C).
 * À n'appeler que si une ligne au moins sera écrite (décision du 02/12/2026, q858b-04 B).
 */
function limiteDesEmpreintes(
  entree: EntreeAnalyseReleve,
  sousComptes: ReadonlySet<string> | null,
  nouveaux: readonly ReleveCompte[],
): LimiteEmpreintes | null {
  if (sousComptes === null) return null
  const sansReleve = entree.lignesBanque.filter((ecriture) => sansEmpreinte(ecriture.releve) && dansUnePeriode(ecriture.date, nouveaux)),
    duCompte = sansReleve.some((ecriture) => sousComptes.has(ecriture.compte)),
    nonRattachees = sansReleve.some((ecriture) => ecriture.compte === COMPTE_BANQUE_NON_RATTACHE)
  if (duCompte) return nonRattachees ? 'compte_et_non_rattachees' : 'compte'
  return nonRattachees ? 'non_rattachees' : null
}

/**
 * Relevés du fichier reconnus, dans l'ordre du fichier, chacun avec le relevé gardé qui l'a fait reconnaître (null : un
 * relevé placé plus haut dans le fichier).
 */
const classerReconnus = (reconnus: readonly ReleveReconnu[], gardes: readonly ReleveImporte[]): ReleveClasse[] =>
  reconnus.map((reconnu) => ({ reconnu, garde: gardes.find((candidat) => candidat === reconnu.connu) ?? null }))

/**
 * Relevés structurés : dédoublonnage par relevé et par mouvement, contre les relevés gardés de la copropriété (toutes ses
 * fiches de compte) et les lignes qui en viennent (voir l'en-tête). Sans compte choisi, rien n'est comparé : l'import est
 * de toute façon impossible.
 */
function lectureStructuree(
  lecture: LectureReleve,
  existantes: LigneReleve[],
  entree: EntreeAnalyseReleve,
  sousComptes: ReadonlySet<string> | null,
): ResultatLecture {
  const gardes = entree.compte ? (entree.relevesImportes ?? []) : [],
    // Seules les lignes venues d'un de ces relevés gardés donnent une empreinte, sur quelque fiche qu'elles soient ; les
    // relevés en place sont rendus, sans les imports CSV ni les relevés annulés.
    deja = dejaImporteSurCompte(
      gardes,
      entree.lignesBanque.map((ecriture) => ({ date: dateVersIso(ecriture.date) || '', releve: ecriture.releve })),
    ),
    resultat = dedoublonnerRelevesStructures(lecture.releves, deja),
    reconnus = classerReconnus(resultat.reconnus, deja.releves),
    // Relevés d'un import précédent : dits à part, avec la date et le compte de cet import, et non dans les avertissements.
    importesAvant = reconnus.filter(({ reconnu, garde }) => garde !== null && reconnu.comparaison === 'identique'),
    // Relevés à vérifier (même identifiant, ou même période sans identifiant commun), dans l'ordre du fichier : face à un
    // relevé gardé, ou à un relevé placé plus haut dans le fichier (retour de la relecture du 28/11/2026). Dits à part aussi.
    aVerifier = reconnus.filter(({ reconnu }) => reconnu.comparaison !== 'identique'),
    etats = new Map<ReleveCompte, ReleveLu['etat']>([
      ...importesAvant.map(({ reconnu }) => [reconnu.releve, 'importe_avant'] as const),
      ...aVerifier.map(({ reconnu }) => [reconnu.releve, 'a_verifier'] as const),
    ]),
    ditsAPart = new Set([...importesAvant, ...aVerifier].map(({ reconnu }) => reconnu.avertissement)),
    // Le même relevé répété dans le fichier : « déjà dans le fichier », dit dans les avertissements, comme avant.
    dejaDansLeFichier = new Set(resultat.dejaImportes),
    ecartes = new Set(resultat.doublons),
    etat = (releve: ReleveCompte): ReleveLu['etat'] => etats.get(releve) ?? (dejaDansLeFichier.has(releve) ? 'deja_importe' : 'nouveau'),
    messages = (classes: readonly ReleveClasse[]): string[] => classes.map((classe) => messageReleveReconnu(classe, entree))
  return {
    retenues: resultat.lignes,
    doublons: resultat.doublons,
    avertissements: [
      ...lecture.avertissements,
      ...resultat.avertissements.filter((avertissement) => !ditsAPart.has(avertissement)),
      ...avertissementRessemblances(resultat.lignes, existantes),
    ],
    releves: lecture.releves.map((releve) => releveLu(releve, etat(releve))),
    // Lignes du compte (fiche choisie ou autre fiche du même IBAN), ou non rattachées (compte inconnu), sans relevé gardé,
    // datées dans la période d'un relevé nouveau : un relevé qui les contient n'est pas reconnu. Format non reconnu, aucun
    // relevé nouveau, ou aucune ligne à écrire (q858b-04 B : rien ne peut alors compter deux fois) : la limite n'a rien à dire.
    limiteEmpreintes: resultat.lignes.length === 0 ? null : limiteDesEmpreintes(entree, sousComptes, resultat.nouveaux),
    relevesDejaImportes: messages(importesAvant),
    relevesAVerifier: messages(aVerifier),
    motifsAVerifier: MOTIFS_A_VERIFIER.filter((motif) => aVerifier.some(({ reconnu }) => reconnu.comparaison === motif)),
    aVerifierDansLeFichier: aVerifier.filter(({ garde }) => garde === null).length,
    relevesAImporter: resultat.nouveaux.map((releve) => ({ releve, repris: releve.mouvements.filter((mouvement) => !ecartes.has(mouvement)) })),
  }
}

/** Motif de blocage du fichier (voir l'en-tête) ; null : rien ne bloque. */
function blocageDuFichier(lecture: LectureReleve, compte: EntreeAnalyseReleve['compte']): string | null {
  if (lecture.format === 'csv') return null
  if (lecture.erreurs.length > 0) return BLOCAGE_ERREUR_FICHIER
  return compte && !compte.iban ? BLOCAGE_COMPTE_SANS_IBAN : null
}

/** Analyse du relevé collé ou choisi, sur le compte choisi. */
export function analyserReleve(entree: EntreeAnalyseReleve): AnalyseReleve {
  const lecture = lireReleve(entree.texte, { comptesAttendus: entree.compte?.iban ? [entree.compte.iban] : [] }),
    autresFiches = autresFichesDuMemeIban(entree.compte, entree.comptes ?? []),
    sousComptes = sousComptesDuMemeIban(entree.compte, autresFiches),
    existantes = lignesExistantes(entree, sousComptes),
    resultat = lecture.format === 'csv' ? lectureCsv(lecture, existantes) : lectureStructuree(lecture, existantes, entree, sousComptes)
  return {
    ...resultat,
    compteId: entree.compte?.id ?? null,
    compteIban: entree.compte?.iban ?? null,
    autresFiches,
    format: lecture.format,
    rapprochements: proposerImputations(resultat.retenues, [...entree.personnes]),
    erreurs: lecture.erreurs,
    blocage: blocageDuFichier(lecture, entree.compte),
  }
}

/**
 * Vrai si l'analyse vaut pour ce compte tel qu'il est maintenant : même compte et même IBAN. Un IBAN modifié après
 * l'analyse (« Modifier » de « Comptes bancaires du mandat ») la rend caduque : le relevé a été contrôlé contre l'ancien.
 * Retour de la relecture du 02/12/2026 : il faut aussi les mêmes autres fiches de cet IBAN (`fiches` : celles de la
 * copropriété, telles qu'elles sont maintenant). Leurs lignes ont été lues comme celles du compte : si l'IBAN de l'une
 * d'elles est corrigé après l'analyse, une ligne écartée à cause d'elle serait perdue à l'import ; si une fiche reçoit cet
 * IBAN, un doublon passerait. Leur libellé et leur clôture ne comptent pas.
 */
export function analyseValablePour(analyse: AnalyseReleve, compte: EntreeAnalyseReleve['compte'], fiches: readonly CompteNomme[]): boolean {
  if (analyse.compteId !== (compte?.id ?? null) || analyse.compteIban !== (compte?.iban ?? null)) return false
  const autresFiches = autresFichesDuMemeIban(compte, fiches)
  return autresFiches.length === analyse.autresFiches.length && autresFiches.every((id) => analyse.autresFiches.includes(id))
}

/**
 * Avertissement du compte recréé, tel que l'analyse le dit : le formulaire où saisir le solde d'ouverture est nommé.
 * Guillemets recollés aux mots par des espaces insécables : sur téléphone, le guillemet ouvrant de « Modifier » restait
 * seul en bout de ligne (décision du 03/12/2026, point #934 · c4 A).
 */
const avertissementRecree = ({ titre, conseil }: AvertissementCompteRecree): string =>
  `${titre} ${conseil} Le faire avec «\u00A0Modifier\u00A0», dans «\u00A0Comptes bancaires du mandat\u00A0».`

/**
 * Analyse avec les avertissements qui dépendent du solde d'ouverture du compte choisi, tel qu'il est maintenant : lignes
 * retenues déjà comprises dans ce solde ; puis compte clôturé du même IBAN (`recree`, décision du 02/12/2026, q858b-01 A ;
 * null : aucun), tel que compte-recree.ts le donne pour ce solde d'ouverture : sans lui, dit de le saisir ; daté avant le
 * dernier jour connu du compte clôturé, dit de le remplacer (décision du 03/12/2026, point #934 · c2 A). Appliquée à
 * chaque affichage, comme avecPeriodeArretee : elle suit un solde d'ouverture changé après l'analyse. Rend l'analyse
 * reçue, inchangée, quand il n'y a rien à ajouter.
 */
export function avecSoldeOuverture(analyse: AnalyseReleve, ouverture: SoldeOuverture | null, recree: AvertissementCompteRecree | null): AnalyseReleve {
  const ajouts = [...(ouverture ? avertissementAvantOuverture(analyse.retenues, ouverture) : []), ...(recree ? [avertissementRecree(recree)] : [])]
  return ajouts.length === 0 ? analyse : { ...analyse, avertissements: [...analyse.avertissements, ...ajouts] }
}

/**
 * Analyse avec le blocage de la période arrêtée (décision du 26/11/2026, PR 799, rb-04 A ; règle et motif du domaine,
 * periode-arretee.ts) : une ligne retenue datée au plus tard du dernier arrêté clôturé du compte de l'analyse bloque
 * l'import du relevé en entier. `arretes` : arrêtés qui comptent, lus par l'écran ; appliquée à chaque affichage, le
 * blocage suit donc une clôture ou une déclôture faite après l'analyse. Rend l'analyse reçue, inchangée, quand rien de
 * neuf ne bloque : aucun compte, aucune ligne concernée, ou fichier déjà bloqué (ce motif-là reste, avec ses erreurs).
 */
export function avecPeriodeArretee(analyse: AnalyseReleve, arretes: readonly ArreteRapprochement[]): AnalyseReleve {
  if (analyse.compteId === null || analyse.blocage !== null) return analyse
  const constat = lignesEnPeriodeArretee(
    arretes,
    analyse.compteId,
    analyse.retenues.map((ligne) => ligne.date),
  )
  return constat ? { ...analyse, blocage: `Import bloqué : ${motifPeriodeArretee(constat)}` } : analyse
}

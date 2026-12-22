import type { Banque, Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { lignesAvantOuverture, soldeCompteBancaireCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import {
  MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE,
  NATURES_COMPTE_BANCAIRE,
  consigneClotureCompteRepris,
  controlerComptesMandat,
  creerReglagesComptesCabinet,
  estCompteDuFondsTravaux,
  informationsComptesMandat,
  resoudreModeComptes,
  type AnomalieComptes,
  type CompteBancaireMandat,
  type InformationComptes,
  type ModeResolu,
  type ModeTenueComptes,
  type NatureCompteBancaire,
  type ReglagesComptesCabinet,
} from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { regimeDepuisFondement } from '@/lib/administrateur-judiciaire/domain/fondements'
import {
  obligationFondsTravaux,
  type ObligationFondsTravaux,
  type SaisieObligationFondsTravaux,
} from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
import {
  soldeOuvertureEnregistre,
  soldeOuvertureIllisible,
  type SoldeOuverture,
} from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Vue du panneau « Comptes bancaires du mandat » : ce que rend le domaine (domain/comptes-bancaires.ts,
 * domain/fonds-travaux.ts) sur les comptes lus dans la base locale. Aucune règle propre à l'écran.
 * Données de l'immeuble lues par obligationFondsTravaux (décision du 30/11/2026, point 6 de la PR 758) : destination,
 * date de réception et lots de bureaux ; et (décision du 02/12/2026, #920 · 2, choix A) année de construction, lots de
 * logements et de commerces. Elles sont saisies depuis le panneau (BandeauObligationFonds, db/immeuble-fonds-travaux.ts)
 * et reçues ici (`immeuble`) ; non transmises, elles sont passées comme non renseignées (null). La fiche de copropriété
 * (lots d'habitation et de commerce, 0 par défaut) n'est pas lue. Destination non renseignée, ou ni réception ni année de
 * construction : le domaine répond « à établir » (obligatoire : null), avec son motif. Rien n'est déduit des comptes :
 * un compte « fonds de travaux » ouvert ne dit pas que le fonds est obligatoire.
 * Entrées du domaine que la base ne stocke pas :
 * - « la copropriété est dotée d'un fonds de travaux » (controlerComptesMandat) : le domaine n'a pas de valeur inconnue.
 *   La vue lui passe une valeur neutre, « non dotée » tant que l'obligation n'est pas établie : le contrôle « fonds de
 *   travaux manquant » est donc neutralisé ;
 * - solde de chaque compte : le solde affiché est celui de son sous-compte 512 (db/sous-comptes-banque.ts,
 *   soldeCompteBancaireCentimes). Décision du 26/11/2026 (PR 799, point 2, choix A) : avec le solde d'ouverture saisi
 *   sur le compte, c'est ce solde plus les lignes de relevé importées datées après son jour (réponse du référent métier
 *   du 28/11/2026, PR 848, point 2, choix B : solde de fin de journée ; les lignes datées de ce jour ou d'avant, tenues
 *   pour déjà comprises, sont comptées à part et signalées, point 3) ; sans lui, la somme des lignes importées, qui n'est
 *   pas le solde réel d'un compte ouvert avant le premier relevé importé ; null sans solde d'ouverture ni ligne ;
 * - solde d'ouverture illisible (même réponse, point 8, choix A) : écrit hors de l'écran sans date ou mal formé, il
 *   n'entre dans aucun solde ; le compte est marqué, pour que le panneau le signale par un bandeau ;
 * - contrôle « compte repris à solder » (décision du référent métier du 28/11/2026, PR 848, point 6, choix A : « Le
 *   réactiver pour les comptes repris dont le solde d'ouverture est saisi ») : la vue passe au contrôle le solde connu
 *   d'un compte repris actif au solde d'ouverture saisi et lisible, la valeur même du tableau des comptes (solde
 *   d'ouverture plus les lignes importées datées après son jour), avec son nom ; le domaine rend un rappel par compte
 *   (domain/comptes-bancaires.ts, où sont les textes lus), solde nul compris : il reste alors à clôturer (décision du
 *   02/12/2026, #912 point 8). Les autres comptes passent sans solde (null), que le contrôle ne lit pas pour eux. Un
 *   compte repris sans solde d'ouverture (ou au solde d'ouverture illisible) passe aussi sans solde : le rappel n'est pas
 *   lancé pour lui, et un bandeau le dit, comme avant, pour que « Comptes conformes au mode appliqué » ne couvre jamais
 *   un compte repris non soldé sans le dire (relecture du 27/11/2026). Le rappel fait partie des contrôles du mode : quand le mode ne se
 *   résout pas, aucun contrôle ne tourne, et la vue compte les comptes repris actifs au solde d'ouverture saisi, pour
 *   que l'écran dise que le rappel n'est pas lancé.
 */

/** Compte lisible (nature connue), prêt à afficher. */
export interface CompteAffiche {
  id: string
  nature: NatureCompteBancaire
  libelle: string
  /** Intitulé exact du compte (décision du 26/11/2026, #828 q3) ; null : non renseigné. */
  intitule: string | null
  iban: string | null
  bic: string | null
  etablissement: string | null
  actif: boolean
  tenaitFondsTravaux: boolean
  reserveAuFondsTravaux: boolean
  /** Compte actif qui tient le fonds de travaux (estCompteDuFondsTravaux, J71) ; un compte clôturé ne le tient plus. */
  tientLeFonds: boolean
  /** Solde du compte, en centimes (voir l'en-tête) ; null : ni solde d'ouverture ni ligne de relevé importée. */
  soldeCentimes: number | null
  /** Solde d'ouverture saisi sur le compte (solde à la fin de son jour) ; null : aucun, ou illisible. */
  soldeOuverture: SoldeOuverture | null
  /** Solde d'ouverture enregistré sans date ou mal formé (écrit hors de l'écran) : hors de tout solde, à signaler. */
  soldeOuvertureIllisible: boolean
  /** Lignes de relevé du compte datées du jour de son solde d'ouverture ou d'avant : hors de son solde, à signaler. */
  lignesAvantOuverture: number
}

/** Mode appliqué au mandat et contrôles qui en dépendent (controlerComptesMandat). */
export interface ControleComptes {
  resolu: ModeResolu
  anomalies: AnomalieComptes[]
}

export interface VueComptesBancaires {
  comptes: CompteAffiche[]
  /** Lignes de la base sans nature connue : non affichées, hors des contrôles, comptées. */
  illisibles: number
  /**
   * Mode appliqué et contrôles ; null quand le mode ne se résout pas : réglage du cabinet non lu, ou choix du mandat
   * illisible (erreurMode). Les comptes et les informations qui ne dépendent pas du mode restent calculés.
   */
  controle: ControleComptes | null
  /** Erreur du domaine quand le choix du mandat enregistré est un mode inconnu ; null sinon. */
  erreurMode: string | null
  informations: InformationComptes[]
  obligationFonds: ObligationFondsTravaux
  /** Comptes repris actifs sans solde d'ouverture : leur solde n'est pas connu ici, le rappel « à solder » ne les lit pas. */
  reprisSansSoldeConnu: number
  /**
   * Comptes repris actifs au solde d'ouverture saisi que le rappel « à solder » ne lit pas, faute de contrôle (mode non
   * résolu) ; 0 dès que le contrôle tourne.
   */
  reprisRappelNonLance: number
  /** Pratique du cabinet pour un administrateur provisoire (J37), proposée, jamais imposée ; null sinon. */
  pratiqueAdministrateurProvisoire: ModeTenueComptes | null
}

/** Écriture lue pour le solde d'un compte (celles du journal de banque de la copropriété suffisent). */
export type EcritureSolde = Pick<Ecriture, 'compte' | 'montant' | 'sens' | 'date'>

export interface EntreeVueComptes {
  comptes: readonly Banque[]
  /** Écritures du journal de banque de la copropriété : soldes des sous-comptes 512. */
  ecritures: readonly EcritureSolde[]
  /** Réglage du cabinet lu dans la base ; null tant qu'il n'est pas lu (lecture en cours ou impossible). */
  reglagesCabinet: ReglagesComptesCabinet | null
  /** Choix du mandat (Mandat.modeComptesBancaires) ; null ou absent : comme le cabinet. */
  choixMandat: ModeTenueComptes | null | undefined
  /** Fondement du mandat (régime : administrateur provisoire ou non). */
  fondement: string
  /** Jour courant (AAAA-MM-JJ). */
  aujourdhui: string
  /** Données saisies de l'immeuble, telles que le domaine les lit ; null ou absent : non renseignées. */
  immeuble?: SaisieObligationFondsTravaux | null
}

/** Données de l'immeuble lues par obligationFondsTravaux : non renseignées (voir l'en-tête). */
const IMMEUBLE_NON_RENSEIGNE: SaisieObligationFondsTravaux = {
  destinationHabitation: null,
  dateReception: null,
  nbLotsPrincipaux: null,
}

/** Compte repris de l'ancien gestionnaire, actif : seul compte dont le contrôle lit le solde. */
const estReprisActif = (compte: CompteAffiche): boolean => compte.actif && compte.nature === 'repris_ancien_gestionnaire'

/**
 * Solde passé au contrôle : le solde du tableau pour un compte repris actif au solde d'ouverture saisi (jamais null
 * alors, soldeCompteBancaireCentimes) ; null, non lu, pour tout autre compte (voir l'en-tête).
 */
const soldePourControle = (compte: CompteAffiche): number | null =>
  estReprisActif(compte) && compte.soldeOuverture !== null ? compte.soldeCentimes : null

/**
 * Consigne de la confirmation « Clôturer le compte » d'un compte repris actif sans solde d'ouverture saisi et lisible
 * (absent, ou illisible : CompteAffiche.soldeOuverture null). Réponses du référent métier du 07/12/2026, #959 · c3,
 * choix C : le solde affiché ne reprend que les lignes de relevé importées, pas le vrai solde du compte ; la phrase le dit
 * et dit comment l'avoir, sans consigne de virer ni de régulariser (un ordre qui pourrait être faux). Phrase arrêtée mot
 * pour mot.
 */
const CONSIGNE_SANS_SOLDE_OUVERTURE =
  'Solde d’ouverture absent ou illisible : le solde affiché ne reprend que les relevés importés. Saisir le solde d’ouverture ou vérifier qu’aucun relevé ne manque.'

/**
 * Consigne de l'avertissement de solde de la confirmation « Clôturer le compte » ; null : l'avertissement de #857 · 5
 * reste. Décision du 02/12/2026 (page « Suites du 01/12 », #912 · 6, réponse A du référent métier) : clôturer un compte
 * repris fait disparaître son rappel « à solder ou à clôturer ». Le domaine (consigneClotureCompteRepris) reçoit donc le
 * solde même du rappel (soldePourControle) : sa consigne de virer ou de régulariser ne vaut que pour un compte repris actif
 * au solde d'ouverture saisi et lisible. Sans lui (relecture du 06/12/2026), le solde du tableau ne reprend que les lignes
 * de relevé importées, pas le solde du compte avant le premier relevé, et le rappel n'est pas lancé : la confirmation le
 * dit (CONSIGNE_SANS_SOLDE_OUVERTURE, réponses du référent métier du 07/12/2026, #959 · c3, choix C) quand ce solde
 * affiché n'est pas nul ; solde nul ou inconnu (aucune ligne) : aucune consigne, l'écran n'affiche aucun avertissement.
 */
export const consigneClotureCompte = (compte: CompteAffiche): string | null => {
  if (estReprisActif(compte) && compte.soldeOuverture === null)
    return compte.soldeCentimes === null || compte.soldeCentimes === 0 ? null : CONSIGNE_SANS_SOLDE_OUVERTURE
  return consigneClotureCompteRepris({
    nature: compte.nature,
    soldeCentimes: soldePourControle(compte),
    tenaitFondsTravaux: compte.tenaitFondsTravaux,
  })
}

const estNatureConnue = (nature: unknown): nature is NatureCompteBancaire =>
  typeof nature === 'string' && Object.hasOwn(NATURES_COMPTE_BANCAIRE, nature)

function compteAffiche(ligne: Banque & { nature: NatureCompteBancaire }, ecritures: readonly EcritureSolde[]): CompteAffiche {
  const tenaitFondsTravaux = ligne.tenaitFondsTravaux === true
  const reserveAuFondsTravaux = ligne.reserveAuFondsTravaux === true
  const actif = ligne.actif !== false
  const soldeOuverture = soldeOuvertureEnregistre(ligne)
  return {
    id: ligne.id,
    nature: ligne.nature,
    libelle: ligne.libelle ?? '',
    intitule: ligne.intitule ?? null,
    iban: ligne.iban ?? null,
    bic: ligne.bic ?? null,
    etablissement: ligne.etablissement ?? null,
    actif,
    tenaitFondsTravaux,
    reserveAuFondsTravaux,
    // Comme le domaine (controlerComptesMandat ne lit que les comptes actifs).
    tientLeFonds: actif && estCompteDuFondsTravaux({ nature: ligne.nature, tenaitFondsTravaux, reserveAuFondsTravaux }),
    soldeCentimes: soldeCompteBancaireCentimes(ecritures, ligne.id, soldeOuverture),
    soldeOuverture,
    soldeOuvertureIllisible: soldeOuvertureIllisible(ligne),
    lignesAvantOuverture: lignesAvantOuverture(ecritures, ligne.id, soldeOuverture),
  }
}

/** Comptes lisibles (nature connue), actifs et clôturés, dans l'ordre reçu, avec le solde de leur sous-compte 512. */
export const comptesLisibles = (comptes: readonly Banque[], ecritures: readonly EcritureSolde[]): CompteAffiche[] =>
  comptes
    .filter((ligne): ligne is Banque & { nature: NatureCompteBancaire } => estNatureConnue(ligne.nature))
    .map((ligne) => compteAffiche(ligne, ecritures))

const estAdministrateurProvisoire = (fondement: string): boolean => {
  const regime = regimeDepuisFondement(fondement)
  return regime === 'ap47' || regime === 'ap291'
}

/**
 * Mode résolu par le domaine, ou son refus (choix du mandat enregistré inconnu). Réglage du cabinet non lu : aucun mode
 * résolu, mais le choix du mandat est quand même contrôlé par le domaine, dont le refus ne dépend pas du cabinet (comme
 * db/comptes-bancaires.ts, avec le réglage par défaut du domaine ; seule l'erreur est gardée).
 */
function resoudreMode(
  reglages: ReglagesComptesCabinet | null,
  choixMandat: ModeTenueComptes | null | undefined,
): { resolu: ModeResolu | null; erreurMode: string | null } {
  try {
    if (reglages !== null) return { resolu: resoudreModeComptes(reglages, choixMandat ?? null), erreurMode: null }
    if (choixMandat != null) resoudreModeComptes(creerReglagesComptesCabinet({}), choixMandat)
    return { resolu: null, erreurMode: null }
  } catch (erreur) {
    return { resolu: null, erreurMode: erreur instanceof Error ? erreur.message : String(erreur) }
  }
}

/**
 * Vue du panneau. Les comptes sont toujours rendus ; le mode appliqué et les contrôles, seulement quand le mode se
 * résout (sinon controle est null, et erreurMode porte le refus du domaine s'il y en a un).
 */
export function vueComptesBancaires(entree: EntreeVueComptes): VueComptesBancaires {
  const comptes = comptesLisibles(entree.comptes, entree.ecritures)
  const { resolu, erreurMode } = resoudreMode(entree.reglagesCabinet, entree.choixMandat)
  const obligationFonds = obligationFondsTravaux(entree.immeuble ?? IMMEUBLE_NON_RENSEIGNE, entree.aujourdhui)
  const reprisActifs = comptes.filter(estReprisActif)
  const reprisSansSoldeConnu = reprisActifs.filter((compte) => compte.soldeOuverture === null).length
  const controles: CompteBancaireMandat[] = comptes.map((compte) => ({
    nature: compte.nature,
    // Marques du fonds de travaux (compte repris qui le tenait, placement réservé au fonds, J71) : obligation établie,
    // le contrôle « fonds de travaux à ouvrir » est lancé, et un compte affiché comme tenant le fonds ne doit jamais
    // être accompagné d'un « compte à ouvrir ». La première sert aussi au rappel « compte repris à solder » (#912).
    tenaitFondsTravaux: compte.tenaitFondsTravaux,
    reserveAuFondsTravaux: compte.reserveAuFondsTravaux,
    iban: compte.iban,
    actif: compte.actif,
    soldeCentimes: soldePourControle(compte),
    nom: compte.libelle,
  }))
  return {
    comptes,
    illisibles: entree.comptes.length - comptes.length,
    controle: resolu
      ? {
          resolu,
          // « Dotée d'un fonds » : valeur neutre (non dotée) tant que l'obligation n'est pas établie (voir l'en-tête).
          anomalies: controlerComptesMandat({ mode: resolu.mode, fondsTravaux: obligationFonds.obligatoire === true, comptes: controles }),
        }
      : null,
    erreurMode,
    informations: informationsComptesMandat(controles),
    obligationFonds,
    reprisSansSoldeConnu,
    reprisRappelNonLance: resolu ? 0 : reprisActifs.length - reprisSansSoldeConnu,
    pratiqueAdministrateurProvisoire: estAdministrateurProvisoire(entree.fondement) ? MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE : null,
  }
}

/** IBAN comparé sans espace et en majuscules, comme partout dans le module ; vide : aucun. */
export const ibanNormalise = (iban: string | null | undefined): string => (iban ?? '').replaceAll(/\s+/g, '').toUpperCase()

/** IBAN lu par groupes de quatre caractères. */
export const ibanGroupe = (iban: string): string => iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()

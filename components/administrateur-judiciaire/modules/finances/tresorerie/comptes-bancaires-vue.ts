import type { Banque, Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { compteBanque, soldeCompteCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import {
  MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE,
  NATURES_COMPTE_BANCAIRE,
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
  saisieObligationDepuisImmeuble,
  type LotsLogementsEtCommerces,
  type ObligationFondsTravaux,
} from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
import {
  DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Vue du panneau « Comptes bancaires du mandat » : ce que rend le domaine (domain/comptes-bancaires.ts,
 * domain/fonds-travaux.ts) sur les comptes lus dans la base locale. Aucune règle propre à l'écran.
 * Données de l'immeuble lues par obligationFondsTravaux (décision du 30/11/2026, point 6 de la PR 758) : destination,
 * date de réception et lots de bureaux sont saisis depuis le panneau (db/immeuble-fonds-travaux.ts) et reçus ici
 * (`immeuble`) ; non transmis ou non renseignés, le domaine répond « à établir » (obligatoire : null), avec son motif.
 * Rien n'est déduit des comptes : un compte « fonds de travaux » ouvert ne dit pas que le fonds est obligatoire.
 * Entrées du domaine que la base ne stocke pas :
 * - lots de logements et de commerces : la fiche de copropriété (lots d'habitation et de commerce, 0 par défaut, non
 *   saisis en données réelles) n'est toujours pas lue (choix provisoire gardé par la même décision). Le nombre de lots
 *   principaux reste donc inconnu, lots de bureaux saisis ou non : depuis le 01/01/2025, il ne change que la date
 *   depuis laquelle le fonds est obligatoire (« au plus tard depuis le… », à confirmer), jamais l'obligation ;
 * - « la copropriété est dotée d'un fonds de travaux » (controlerComptesMandat) : le domaine n'a pas de valeur inconnue.
 *   La vue lui passe « dotée » quand l'obligation est établie, sinon une valeur neutre, « non dotée » : le contrôle
 *   « fonds de travaux manquant » n'est lancé que pour un fonds obligatoire ;
 * - solde de chaque compte : le solde affiché est celui de son sous-compte 512 (db/sous-comptes-banque.ts), somme des
 *   lignes de relevé importées sur ce compte, sans solde d'ouverture (aucune écriture d'ouverture n'existe) ; null sans
 *   aucune ligne. Ce n'est donc pas le solde réel d'un compte ouvert avant le premier relevé importé : la vue passe au
 *   contrôle un solde neutre de 0 (lu comme « soldé »), le contrôle « compte repris à solder » reste neutralisé, et un
 *   seul bandeau le signale dès qu'un compte repris est actif.
 */

/** Compte lisible (nature connue), prêt à afficher. */
export interface CompteAffiche {
  id: string
  nature: NatureCompteBancaire
  libelle: string
  iban: string | null
  bic: string | null
  etablissement: string | null
  actif: boolean
  tenaitFondsTravaux: boolean
  reserveAuFondsTravaux: boolean
  /** Compte actif qui tient le fonds de travaux (estCompteDuFondsTravaux, J71) ; un compte clôturé ne le tient plus. */
  tientLeFonds: boolean
  /** Solde du sous-compte 512 du compte, en centimes (voir l'en-tête) ; null : aucune ligne de relevé importée. */
  soldeCentimes: number | null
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
  /** Données de l'immeuble sur lesquelles l'obligation est calculée (non renseignées si rien n'est transmis). */
  immeuble: DonneesFondsTravauxImmeuble
  /** Comptes repris actifs : leur solde n'est pas connu ici. */
  reprisActifs: number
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
  /** Données saisies de l'immeuble (db/immeuble-fonds-travaux.ts) ; null ou absent : non renseignées. */
  immeuble?: DonneesFondsTravauxImmeuble | null
}

/** Lots de logements et de commerces : la fiche de copropriété n'est pas lue (voir l'en-tête). */
const LOTS_NON_LUS: LotsLogementsEtCommerces = { logements: null, commerces: null }

/** Solde neutre passé au contrôle (lu comme « soldé ») : le solde réel d'un compte n'est pas connu (voir l'en-tête). */
const SOLDE_NEUTRE_CONTROLE = 0

const estNatureConnue = (nature: unknown): nature is NatureCompteBancaire =>
  typeof nature === 'string' && Object.hasOwn(NATURES_COMPTE_BANCAIRE, nature)

function compteAffiche(ligne: Banque & { nature: NatureCompteBancaire }, ecritures: readonly EcritureSolde[]): CompteAffiche {
  const tenaitFondsTravaux = ligne.tenaitFondsTravaux === true
  const reserveAuFondsTravaux = ligne.reserveAuFondsTravaux === true
  const actif = ligne.actif !== false
  return {
    id: ligne.id,
    nature: ligne.nature,
    libelle: ligne.libelle ?? '',
    iban: ligne.iban ?? null,
    bic: ligne.bic ?? null,
    etablissement: ligne.etablissement ?? null,
    actif,
    tenaitFondsTravaux,
    reserveAuFondsTravaux,
    // Comme le domaine (controlerComptesMandat ne lit que les comptes actifs).
    tientLeFonds: actif && estCompteDuFondsTravaux({ nature: ligne.nature, tenaitFondsTravaux, reserveAuFondsTravaux }),
    soldeCentimes: soldeCompteCentimes(ecritures, compteBanque(ligne.id)),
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
  const immeuble = entree.immeuble ?? DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES
  const obligationFonds = obligationFondsTravaux(saisieObligationDepuisImmeuble(immeuble, LOTS_NON_LUS), entree.aujourdhui)
  const controles: CompteBancaireMandat[] = comptes.map((compte) => ({
    nature: compte.nature,
    iban: compte.iban,
    actif: compte.actif,
    soldeCentimes: SOLDE_NEUTRE_CONTROLE,
  }))
  return {
    comptes,
    illisibles: entree.comptes.length - comptes.length,
    controle: resolu
      ? {
          resolu,
          // « Dotée d'un fonds » : seulement quand l'obligation est établie ; sinon valeur neutre (voir l'en-tête).
          anomalies: controlerComptesMandat({ mode: resolu.mode, fondsTravaux: obligationFonds.obligatoire === true, comptes: controles }),
        }
      : null,
    erreurMode,
    informations: informationsComptesMandat(controles),
    obligationFonds,
    immeuble,
    reprisActifs: comptes.filter((compte) => compte.actif && compte.nature === 'repris_ancien_gestionnaire').length,
    pratiqueAdministrateurProvisoire: estAdministrateurProvisoire(entree.fondement) ? MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE : null,
  }
}

/** IBAN lu par groupes de quatre caractères. */
export const ibanGroupe = (iban: string): string => iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()

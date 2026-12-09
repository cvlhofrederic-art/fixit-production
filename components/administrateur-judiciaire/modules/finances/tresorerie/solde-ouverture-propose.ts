import { eurosArrete } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { avertissementCompteRecree } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/compte-recree'
import type { CompteAffiche, EcritureSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { periodeDuReleve } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { dateIsoVersFr, plausibiliteDate } from '@/lib/administrateur-judiciaire/domain/dates'
import { ancienSoldePremierReleve, type ImportGarde } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import type { ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import {
  couvertureSoldeOuverture,
  refusChangementSoldeOuverture,
  UN_PAR_UN,
  type ArretesCouvrants,
  type SoldeOuverture,
} from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Solde d'ouverture proposé dans la fenêtre « Modifier » d'un compte (décision du 28/11/2026, #858 · 8, choix A du
 * référent métier : « proposer le solde d'ouverture du compte à partir de l'ancien solde du premier relevé importé »).
 * Sans solde d'ouverture, le premier arrêté du compte ne tombe pas juste : l'écart entre solde banque et solde compta est
 * l'ancien solde du premier relevé importé, que le solde compta, fait des seules lignes importées, ne contient pas.
 * - Ce qui est proposé : l'ancien solde du premier relevé importé sur le compte et sa date, tels quels (#848 · 2, choix B :
 *   solde de fin de journée ; domain/import/releves-importes.ts, ancienSoldePremierReleve, qui écarte les relevés annulés
 *   et les imports CSV gardés : un CSV n'a pas d'ancien solde, il n'est jamais le premier relevé).
 * - Une proposition, pas une saisie : la fenêtre la montre sous « Solde d'ouverture » et « au », dont elle ne touche pas
 *   les valeurs ; « Reprendre ce solde » les remplit, et seul « Enregistrer » le garde, sous les règles de
 *   l'enregistrement.
 * - Lieu (réponses du référent métier du 07/12/2026, #958 · c1 A : gardé, avec ses textes) : la fenêtre « Modifier », où se
 *   saisit le solde d'ouverture, tant que le compte n'en a pas de lisible. Elle suit l'état de l'écran : arrêtés du
 *   compte, relevés en place, fiches clôturées du même IBAN.
 * Rien n'est proposé (null), sans message (cas validés tels quels, #958 · c4 A) :
 * - nouveau compte (aucun relevé importé), compte clôturé (son solde d'ouverture ne se modifie plus), compte au solde
 *   d'ouverture lisible ; un solde d'ouverture illisible n'empêche rien, il n'entre dans aucun solde ;
 * - premier relevé sans ancien solde lisible, ou aucun relevé en place (ancienSoldePremierReleve) ;
 * - quand l'enregistrement le refuserait : date après aujourd'hui ou d'une année improbable (saisie), arrêté du compte
 *   daté avant elle (« un solde d'ouverture se date avant le premier arrêté du compte, ou le même jour » ;
 *   refusChangementSoldeOuverture), arrêtés du compte pas encore lus, ou illisibles ; seule exception, l'arrêté clôturé
 *   qui couvre sa date (voir ci-dessous) ;
 * - quand l'avertissement du compte recréé le dirait aussitôt à remplacer (décision du 03/12/2026, #934 · c2 A) : une
 *   fiche clôturée du même IBAN a un jour connu après sa date (compte-recree.ts, mêmes règles, IBAN de la fenêtre).
 * Arrêté clôturé daté du jour de l'ancien solde ou d'après, sans arrêté daté avant lui (réponses du référent métier du
 * 07/12/2026, #958 · c3 B) : il couvre sa date, et « Enregistrer » refuserait ce solde tant qu'il reste clôturé. La
 * proposition est montrée quand même, sans bouton (reprenable faux), et sa seconde phrase dit de déclôturer d'abord cet
 * arrêté (domain/solde-ouverture-compte.ts, couvertureSoldeOuverture). Arrêté clôturé daté avant l'ancien solde : la date
 * elle-même est refusée, rien n'est proposé. Compte recréé au même IBAN : l'avertissement du compte recréé, muet sous un
 * arrêté clôturé, est lu sur les arrêtés d'après la déclôture (arretesApresDecloture) ; s'il dirait alors ce solde à
 * remplacer, rien n'est proposé, comme sans arrêté clôturé (relecture du 09/12/2026).
 */

type ArreteDuCompte = Pick<ArreteRapprochement, 'dateArrete' | 'statut'>

export interface EntreePropositionSoldeOuverture {
  /** Compte de la fenêtre « Modifier » ; null : « Nouveau compte ». */
  compte: Pick<CompteAffiche, 'id' | 'actif' | 'soldeOuverture'> | null
  /** IBAN du compte, tel qu'il est dans la fenêtre (avertissement du compte recréé). */
  iban: string | null
  /** Comptes lisibles de la copropriété, actifs et clôturés. */
  comptes: readonly CompteAffiche[]
  /** Écritures du journal de banque de la copropriété. */
  ecritures: readonly EcritureSolde[]
  /** Relevés et imports CSV gardés de la copropriété, annulés compris (un import CSV n'a pas d'ancien solde : écarté). */
  releves: readonly ImportGarde[]
  /** Arrêtés du compte qui comptent (db/use-arretes.ts, arretesConnus) ; null : non connus. */
  arretes: readonly ArreteDuCompte[] | null
  /** Jour courant (AAAA-MM-JJ). */
  aujourdhui: string
}

/** Solde d'ouverture proposé, et ses textes : titre du bandeau et phrase qui dit d'où il vient et comment le reprendre. */
export interface PropositionSoldeOuverture extends SoldeOuverture {
  titre: string
  texte: string
  /** Vrai : bouton « Reprendre ce solde ». Faux : un arrêté clôturé couvre sa date, le texte dit de le déclôturer d'abord (#958 · c3 B). */
  reprenable: boolean
}

/** Solde d'ouverture proposé pour le compte de la fenêtre ; null : rien à proposer (voir l'en-tête). */
export function propositionSoldeOuverture({
  compte,
  iban,
  comptes,
  ecritures,
  releves,
  arretes,
  aujourdhui,
}: EntreePropositionSoldeOuverture): PropositionSoldeOuverture | null {
  if (compte === null || !compte.actif || compte.soldeOuverture !== null || arretes === null) return null
  const premier = ancienSoldePremierReleve(releves, compte.id)
  if (premier === null || plausibiliteDate(premier.au, aujourdhui, { futurAdmis: false }) !== null) return null
  const ouverture: SoldeOuverture = { centimes: premier.centimes, au: premier.au }
  // Arrêtés clôturés qui couvrent sa date, seuls à le faire refuser : proposé sans bouton (#958 · c3 B) ; autre refus : rien.
  const couverture = couvertureSoldeOuverture(ouverture, arretes)
  if (couverture === null && refusChangementSoldeOuverture({ avant: null, apres: ouverture, compteActif: true, arretes })) return null
  // Compte recréé : lu sur les arrêtés tels qu'ils seront quand ce solde pourra se reprendre (arretesApresDecloture).
  const arretesALaReprise = couverture === null ? arretes : arretesApresDecloture(couverture)
  if (avertissementCompteRecree({ compteId: compte.id, iban, comptes, ecritures, arretes: arretesALaReprise, aujourdhui, ouvertureAu: ouverture.au }))
    return null
  return {
    ...ouverture,
    titre: `Solde d’ouverture proposé : ${eurosArrete(ouverture.centimes)} au ${dateIsoVersFr(ouverture.au)}`,
    texte:
      `Ancien solde du premier relevé importé sur ce compte (relevé ${periodeDuReleve(premier.releve)}). ` +
      (couverture === null ? '« Reprendre ce solde » remplit les deux champs ; il n’est gardé qu’après « Enregistrer ».' : declotureDAbord(couverture)),
    reprenable: couverture === null,
  }
}

/**
 * Arrêtés du compte une fois faite la marche que dit la proposition sans bouton (declotureDAbord) : l'arrêté en cours
 * abandonné, les arrêtés clôturés qui couvrent sa date déclôturés un par un, chacun abandonné avant de déclôturer le
 * précédent ; reste le plus ancien d'entre eux, repassé « En cours » (domain/rapprochement-bancaire.ts,
 * decloturerArrete). Aucun autre arrêté : un arrêté daté avant l'ancien solde ferait refuser sa date
 * (couvertureSoldeOuverture). L'avertissement du compte recréé est lu sur cet état (relecture du 09/12/2026) : sous un
 * arrêté clôturé, il se tait toujours, et la phrase pousserait à déclôturer, voire à des abandons définitifs, pour un
 * solde que l'écran ne proposerait plus (#958 · c4 A : rien quand cet avertissement le dirait aussitôt à remplacer).
 */
function arretesApresDecloture({ clotures }: ArretesCouvrants): ArreteDuCompte[] {
  const plusAncien = clotures.at(-1)
  return plusAncien === undefined ? [] : [{ dateArrete: plusAncien, statut: 'En cours' }]
}

/**
 * Seconde phrase de la proposition quand des arrêtés clôturés couvrent sa date, à la place de celle du bouton (réponses du
 * référent métier du 07/12/2026, #958 · c3 B) : texte de la simulation validée pour un arrêté clôturé, espace insécable
 * avant le deux-points comme dans le reste du bandeau. Avec un arrêté en cours, elle dit de l'abandonner d'abord ; avec
 * plusieurs arrêtés clôturés, de les déclôturer un par un : comme le refus d'« Enregistrer »
 * (domain/solde-ouverture-compte.ts, refusChangementSoldeOuverture).
 */
function declotureDAbord({ clotures, enCours }: ArretesCouvrants): string {
  const apresAbandon = enCours ? ` (après avoir abandonné l’arrêté en cours du ${dateIsoVersFr(enCours)})` : ''
  const dernier = dateIsoVersFr(clotures[0])
  return clotures.length === 1
    ? `L’arrêté clôturé du ${dernier} couvre sa date : pour reprendre ce solde, déclôturer d’abord cet arrêté${apresAbandon}.`
    : `${clotures.length} arrêtés clôturés couvrent sa date : pour reprendre ce solde, les déclôturer d’abord, en commençant par celui du ${dernier}${apresAbandon}, ${UN_PAR_UN}`
}

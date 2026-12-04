import { nomDuCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/CompteBancaireModal'
import {
  ibanNormalise,
  type CompteAffiche,
  type EcritureSolde,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { compteBanque } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { autreFicheActiveDuMemeIban } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { dateIsoVersFr, dateVersIso, plausibiliteDate } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import { refusChangementSoldeOuverture } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Compte clôturé puis recréé avec le même IBAN (décision du 02/12/2026, q858b-01, #858 · b1, choix A : « Garder le calcul et
 * ajouter un avertissement : il dit de saisir le solde d'ouverture de la fiche recréée »). Le solde de la fiche recréée ne
 * compte pas l'argent resté sur la fiche clôturée, et les lignes déjà enregistrées sur celle-ci n'entrent pas une seconde
 * fois (q858-08 C) : sans solde d'ouverture, le solde de la fiche recréée n'est pas celui de la banque. Fonctions pures :
 * aucun calcul de solde n'est changé, aucun montant n'est proposé (le montant se lit sur le relevé de la banque).
 * 🔵 Places, texte et conditions à valider :
 * - dit dans le formulaire du compte (« Nouveau compte », « Modifier »), tant que le montant ou la date manque, et dans les
 *   avertissements de l'analyse d'un relevé, tant que le compte n'a pas de solde d'ouverture ; que des lignes du relevé
 *   aient été écartées ou non (le solde est faux de même) ;
 * - seulement si une fiche clôturée du même IBAN a servi : une ligne de banque, ou un solde d'ouverture ;
 * - jour dit : le dernier jour connu de cette fiche (dernière ligne, ou solde d'ouverture s'il est plus tardif). À une date
 *   antérieure, les lignes suivantes de la fiche clôturée manqueraient encore au solde de la fiche recréée.
 * Relecture du 02/12/2026 : l'avertissement n'est dit que si son conseil peut être suivi tel quel, c'est-à-dire si
 * l'enregistrement du solde d'ouverture à ce jour serait admis. Ce sont les règles de l'enregistrement qui en décident :
 * - arrêtés de la fiche recréée (refusChangementSoldeOuverture). Un arrêté clôturé : jamais dit. Daté de ce jour ou
 *   d'après, il montre que le solde est juste (un arrêté ne se clôture que si son solde compta est celui de la banque), et
 *   le conseil pousserait à l'abandonner ; daté d'avant, le solde d'ouverture serait refusé. Un arrêté en cours : dit s'il
 *   est daté de ce jour ou d'après (il se recalcule), pas s'il est daté d'avant (refusé). Arrêtés non lus ou illisibles :
 *   pas dit, l'enregistrement n'est pas sûr d'être admis ;
 * - jour (plausibiliteDate) : les jours après aujourd'hui, ou d'une année improbable, ne sont pas lus ; une fiche clôturée
 *   qui n'en a pas d'autre n'est pas nommée ;
 * - IBAN (autreFicheActiveDuMemeIban) : pas dit quand la fiche serait refusée pour son IBAN.
 */

/**
 * Nom entre guillemets, chacun recollé au nom par une espace insécable : un guillemet ne reste pas seul en bout de ligne
 * (décision du 03/12/2026, point #934 · c4 A).
 */
const entreGuillemets = (nom: string): string => `«\u00A0${nom}\u00A0»`

/** Avertissement affiché : sa première phrase (titre du bandeau) et ce qu'il faut faire. */
export interface AvertissementCompteRecree {
  titre: string
  conseil: string
}

type ArreteDuCompte = Pick<ArreteRapprochement, 'dateArrete' | 'statut'>

export interface EntreeCompteRecree {
  /** Fiche active concernée ; null : nouvelle fiche. */
  compteId: string | null
  /** IBAN de cette fiche, ou celui en cours de saisie. */
  iban: string | null
  /** Comptes lisibles de la copropriété, actifs et clôturés. */
  comptes: readonly CompteAffiche[]
  /** Écritures du journal de banque de la copropriété. */
  ecritures: readonly EcritureSolde[]
  /** Arrêtés de cette fiche qui comptent (db/use-arretes.ts, arretesConnus ; aucun pour une nouvelle fiche) ; null : non connus. */
  arretes: readonly ArreteDuCompte[] | null
  /** Jour courant (AAAA-MM-JJ). */
  aujourdhui: string
}

/**
 * Jours connus d'une fiche (AAAA-MM-JJ) auxquels un solde d'ouverture peut être daté : ceux de ses lignes de banque et de
 * son solde d'ouverture, sans les jours après `aujourdhui` ni d'une année improbable. Vide : rien à reprendre d'elle.
 */
function joursConnus(compte: CompteAffiche, ecritures: readonly EcritureSolde[], aujourdhui: string): string[] {
  const lignes = ecritures.filter((ecriture) => ecriture.compte === compteBanque(compte.id)).map((ecriture) => dateVersIso(ecriture.date))
  return [...lignes, compte.soldeOuverture?.au ?? null].filter(
    (jour): jour is string => jour !== null && plausibiliteDate(jour, aujourdhui, { futurAdmis: false }) === null,
  )
}

/**
 * Avertissement d'une fiche active, d'après son IBAN (celui du compte, ou celui en cours de saisie) ; null sans IBAN, si
 * aucune fiche clôturée de ce même IBAN n'a servi, ou si le conseil serait refusé (voir l'en-tête). À ne dire que pour un
 * compte sans solde d'ouverture.
 */
export function avertissementCompteRecree({ compteId, iban, comptes, ecritures, arretes, aujourdhui }: EntreeCompteRecree): AvertissementCompteRecree | null {
  const cherche = ibanNormalise(iban)
  if (cherche === '' || arretes === null || autreFicheActiveDuMemeIban(iban, comptes, compteId)) return null
  const clotures = comptes
    .filter((compte) => !compte.actif && ibanNormalise(compte.iban) === cherche)
    .map((compte) => ({ nom: nomDuCompte(compte), jours: joursConnus(compte, ecritures, aujourdhui) }))
    .filter(({ jours }) => jours.length > 0)
  if (clotures.length === 0) return null
  const plusieurs = clotures.length > 1
  const dernierJour = clotures.flatMap(({ jours }) => jours).reduce((max, jour) => (jour > max ? jour : max), '')
  // Montant sans effet sur le refus d'un premier solde d'ouverture : seuls sa date et les arrêtés comptent.
  if (refusChangementSoldeOuverture({ avant: null, apres: { centimes: 0, au: dernierJour }, compteActif: true, arretes })) return null
  const noms = clotures.map(({ nom }) => entreGuillemets(nom)).join(', ')
  return {
    titre: `${plusieurs ? 'Des comptes clôturés ont' : 'Un compte clôturé a'} le même IBAN : ${noms}.`,
    conseil:
      `L’argent resté sur ${plusieurs ? 'eux' : 'lui'} ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque ` +
      `à la fin du ${dateIsoVersFr(dernierJour)} (dernier jour connu ${plusieurs ? 'des comptes clôturés' : 'du compte clôturé'}).`,
  }
}

import { nomDuCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/CompteBancaireModal'
import {
  ibanNormalise,
  type CompteAffiche,
  type EcritureSolde,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { compteBanque } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { dateIsoVersFr, dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'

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
 */

/** Avertissement affiché : sa première phrase (titre du bandeau) et ce qu'il faut faire. */
export interface AvertissementCompteRecree {
  titre: string
  conseil: string
}

/** Jours connus d'une fiche (AAAA-MM-JJ) : ses lignes de banque et son solde d'ouverture. Vide : la fiche n'a jamais servi. */
function joursConnus(compte: CompteAffiche, ecritures: readonly EcritureSolde[]): string[] {
  const lignes = ecritures.filter((ecriture) => ecriture.compte === compteBanque(compte.id)).map((ecriture) => dateVersIso(ecriture.date))
  return [...lignes, compte.soldeOuverture?.au ?? null].filter((jour): jour is string => jour !== null)
}

/**
 * Avertissement d'un compte actif d'IBAN `iban` (celui du compte, ou celui en cours de saisie) ; null sans IBAN, ou si
 * aucune fiche clôturée de ce même IBAN n'a servi. À ne dire que pour un compte sans solde d'ouverture.
 */
export function avertissementCompteRecree(
  iban: string | null,
  comptes: readonly CompteAffiche[],
  ecritures: readonly EcritureSolde[],
): AvertissementCompteRecree | null {
  const cherche = ibanNormalise(iban)
  if (cherche === '') return null
  const clotures = comptes
    .filter((compte) => !compte.actif && ibanNormalise(compte.iban) === cherche)
    .map((compte) => ({ nom: nomDuCompte(compte), jours: joursConnus(compte, ecritures) }))
    .filter(({ jours }) => jours.length > 0)
  if (clotures.length === 0) return null
  const plusieurs = clotures.length > 1
  const dernierJour = clotures.flatMap(({ jours }) => jours).reduce((max, jour) => (jour > max ? jour : max))
  const noms = clotures.map(({ nom }) => `« ${nom} »`).join(', ')
  return {
    titre: `${plusieurs ? 'Des comptes clôturés ont' : 'Un compte clôturé a'} le même IBAN : ${noms}.`,
    conseil:
      `L’argent resté sur ${plusieurs ? 'eux' : 'lui'} ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque ` +
      `à la fin du ${dateIsoVersFr(dernierJour)} (dernier jour connu ${plusieurs ? 'des comptes clôturés' : 'du compte clôturé'}).`,
  }
}

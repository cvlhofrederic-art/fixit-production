import { nomDuCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/CompteBancaireModal'
import {
  ibanNormalise,
  type CompteAffiche,
  type EcritureSolde,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { compteBanque } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { autreFicheActiveDuMemeIban } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { dateIsoVersFr, dateVersIso, estDateIsoValide, plausibiliteDate } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import { refusChangementSoldeOuverture } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Compte clôturé puis recréé avec le même IBAN (décision du 02/12/2026, q858b-01, #858 · b1, choix A : « Garder le calcul et
 * ajouter un avertissement : il dit de saisir le solde d'ouverture de la fiche recréée »). Le solde de la fiche recréée ne
 * compte pas l'argent resté sur la fiche clôturée, et les lignes déjà enregistrées sur celle-ci n'entrent pas une seconde
 * fois (q858-08 C) : sans solde d'ouverture, le solde de la fiche recréée n'est pas celui de la banque. Fonctions pures :
 * aucun calcul de solde n'est changé, aucun montant n'est proposé (le montant se lit sur le relevé de la banque).
 * Places, texte et conditions (validés le 03/12/2026, points #934 · c1 B et c4 A) :
 * - dit dans le formulaire du compte (« Nouveau compte », « Modifier »), juste sous le champ « IBAN », tant que le montant
 *   ou la date manque, et dans les avertissements de l'analyse d'un relevé, tant que le compte n'a pas de solde
 *   d'ouverture ; que des lignes du relevé aient été écartées ou non (le solde est faux de même) ;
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
 * Décision du 03/12/2026, point #934 · c2 A : un solde d'ouverture daté avant ce dernier jour connu laisse le solde de la
 * fiche recréée faux de même (les lignes de la fiche clôturée datées après lui n'y entrent pas) ; un second avertissement
 * le dit, aux mêmes places et aux mêmes conditions, et dit de le remplacer par le solde du relevé de la banque à la fin
 * de ce jour. Il ne bloque rien. La date lue est celle du solde enregistré (analyse d'un relevé) ou saisi en entier
 * (fenêtre du compte) ; au dernier jour connu ou après : rien à dire. Relecture du 04/12/2026 : sa phrase sur les lignes
 * de la fiche clôturée n'est dite que s'il y en a une datée après ce solde.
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
  /**
   * Date (AAAA-MM-JJ) du solde d'ouverture de cette fiche : celui enregistré (analyse d'un relevé), ou celui saisi en
   * entier, montant et date (fenêtre du compte) ; null : aucun, ou saisie incomplète.
   */
  ouvertureAu: string | null
}

/**
 * Vrai pour un solde d'ouverture daté avant le dernier jour connu des fiches clôturées (décision du 03/12/2026, point
 * #934 · c2 A). Une date que l'enregistrement refuse de lui-même (invalide, après aujourd'hui, d'une année improbable)
 * n'est pas lue : son refus la dit.
 */
const ouvertureTropTot = (au: string, dernierJour: string, aujourdhui: string): boolean =>
  estDateIsoValide(au) && plausibiliteDate(au, aujourdhui, { futurAdmis: false }) === null && au < dernierJour

/** Jours (AAAA-MM-JJ) auxquels un solde d'ouverture peut être daté : ni après `aujourdhui`, ni d'une année improbable. */
const joursPlausibles = (jours: readonly (string | null)[], aujourdhui: string): string[] =>
  jours.filter((jour): jour is string => jour !== null && plausibiliteDate(jour, aujourdhui, { futurAdmis: false }) === null)

/**
 * Jours connus d'une fiche : `jours`, ceux de ses lignes de banque et de son solde d'ouverture, vide s'il n'y a rien à
 * reprendre d'elle ; `lignes`, ceux de ses seules lignes de banque. Les deux, sans les jours que joursPlausibles écarte.
 */
function joursConnus(
  compte: CompteAffiche,
  ecritures: readonly EcritureSolde[],
  aujourdhui: string,
): { jours: string[]; lignes: string[] } {
  const lignes = joursPlausibles(
    ecritures.filter((ecriture) => ecriture.compte === compteBanque(compte.id)).map((ecriture) => dateVersIso(ecriture.date)),
    aujourdhui,
  )
  return { jours: [...lignes, ...joursPlausibles([compte.soldeOuverture?.au ?? null], aujourdhui)], lignes }
}

/**
 * Avertissement d'une fiche active, d'après son IBAN (celui du compte, ou celui en cours de saisie) et la date de son
 * solde d'ouverture ; null sans IBAN, si aucune fiche clôturée de ce même IBAN n'a servi, si le conseil serait refusé
 * (voir l'en-tête), ou si le solde d'ouverture est daté du dernier jour connu des fiches clôturées ou d'après. Sans solde
 * d'ouverture : dit de le saisir ; daté avant ce jour : dit de le remplacer (décision du 03/12/2026, point #934 · c2 A).
 */
export function avertissementCompteRecree({
  compteId,
  iban,
  comptes,
  ecritures,
  arretes,
  aujourdhui,
  ouvertureAu,
}: EntreeCompteRecree): AvertissementCompteRecree | null {
  const cherche = ibanNormalise(iban)
  if (cherche === '' || arretes === null || autreFicheActiveDuMemeIban(iban, comptes, compteId)) return null
  const clotures = comptes
    .filter((compte) => !compte.actif && ibanNormalise(compte.iban) === cherche)
    .map((compte) => ({ nom: nomDuCompte(compte), ...joursConnus(compte, ecritures, aujourdhui) }))
    .filter(({ jours }) => jours.length > 0)
  if (clotures.length === 0) return null
  const plusieurs = clotures.length > 1
  const dernierJour = clotures.flatMap(({ jours }) => jours).reduce((max, jour) => (jour > max ? jour : max), '')
  if (ouvertureAu !== null && !ouvertureTropTot(ouvertureAu, dernierJour, aujourdhui)) return null
  // Le conseil est-il admis ? Seuls sa date et les arrêtés en décident : le montant est sans effet, et le solde
  // d'ouverture remplacé aussi (tout arrêté clôturé fait refuser le conseil, qu'il couvre l'ancienne date ou soit daté
  // avant la nouvelle ; un arrêté en cours, selon la nouvelle date seule).
  if (refusChangementSoldeOuverture({ avant: null, apres: { centimes: 0, au: dernierJour }, compteActif: true, arretes })) return null
  const noms = clotures.map(({ nom }) => entreGuillemets(nom)).join(', ')
  const jour = dateIsoVersFr(dernierJour)
  const desClotures = plusieurs ? 'des comptes clôturés' : 'du compte clôturé'
  // Solde d'ouverture daté trop tôt : textes de l'exemple validé (décision du 03/12/2026, point #934 · c2 A), le nom, les
  // deux dates et le pluriel suivant le cas. La phrase sur les lignes n'est dite que si une fiche clôturée en a une datée
  // après ce solde : sans elle, le dernier jour connu vient du seul solde d'ouverture d'une fiche clôturée, et il ne
  // reste que la seconde phrase, celle de ce qu'il faut faire (relecture du 04/12/2026).
  if (ouvertureAu !== null) {
    const lignesApres = clotures.some(({ lignes }) => lignes.some((ligne) => ligne > ouvertureAu))
    return {
      titre: `Solde d’ouverture daté avant le dernier jour connu ${desClotures} ${noms} (${jour}).`,
      conseil:
        (lignesApres ? `Les lignes ${desClotures} datées après le ${dateIsoVersFr(ouvertureAu)} ne comptent pas ici. ` : '') +
        `Remplacer ce solde par celui du relevé de la banque à la fin du ${jour}.`,
    }
  }
  return {
    titre: `${plusieurs ? 'Des comptes clôturés ont' : 'Un compte clôturé a'} le même IBAN : ${noms}.`,
    conseil:
      `L’argent resté sur ${plusieurs ? 'eux' : 'lui'} ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque ` +
      `à la fin du ${jour} (dernier jour connu ${desClotures}).`,
  }
}

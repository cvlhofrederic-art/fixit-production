import { LIBELLES_FORMAT_RELEVE } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { libelleCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ChoixCompteBancaire'
import type { CompteAffiche } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ConstatAnnulation } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { formaterMontantMineur } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { MOTIFS_ANNULATION_RELEVE, type ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'

/**
 * Liste « Relevés importés » du panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A) : ce que l'écran montre de chaque relevé gardé de la copropriété, et les phrases de la confirmation
 * d'une annulation. Fonctions pures, aucune règle : les règles de l'annulation sont dans le domaine
 * (domain/import/annulation-releve.ts).
 * - Tous les relevés gardés de la copropriété, toutes fiches de compte confondues, clôturées comprises, annulés compris
 *   (ils restent dans la liste, marqués « Annulé »).
 * - Ordre : dernier import d'abord (jour de l'import, puis instant du premier relevé enregistré de l'import), et, dans
 *   un même import, l'ordre du fichier. Chaque relevé d'un import a son propre instant d'enregistrement : c'est
 *   `importId` qui les relie ; un relevé gardé avant ce champ forme un import à lui seul.
 * 🔵 Choix à valider : ordre, colonnes, dix relevés montrés d'abord, relevés annulés montrés.
 */

/** Nombre de relevés montrés avant « Voir les N relevés ». */
export const RELEVES_MONTRES = 10

/** Relevé gardé tel que l'écran le reçoit : avec l'instant de son enregistrement quand il vient de la base. */
export type ReleveListe = ReleveImporte & { createdAt?: string }

/** Ligne de la liste : les textes d'un relevé gardé. */
export interface LigneReleveImporte {
  id: string
  /** « Compte principal · …7849 », « · clôturé » pour une fiche clôturée ; « Compte inconnu » si la fiche n'est pas lue. */
  compte: string
  /** « du 01/10/2026 au 31/10/2026 ». */
  periode: string
  format: string
  /** « 12 », « 10 sur 12 » pour un relevé repris en partie, « aucune ». */
  lignes: string
  ancienSolde: string
  nouveauSolde: string
  /** Jour de l'import, JJ/MM/AAAA. */
  importeLe: string
  /** Relevé annulé : son jour (JJ/MM/AAAA) et son motif, précision comprise ; null : relevé en place. */
  annulation: { le: string; motif: string } | null
  /** Nom complet du bouton d'annulation, pour les lecteurs d'écran. */
  nomBouton: string
  releve: ReleveListe
}

/** Symbole de l'euro à la place du code « EUR », comme « Relevés lus » ; autre devise : son code. */
const montant = (montantMineur: number, decimales: number, devise: string): string =>
  formaterMontantMineur(montantMineur, decimales, devise).replace(/ EUR$/, ' €')

function nombreDeLignes(releve: ReleveImporte): string {
  if (releve.nombreMouvementsRepris < releve.nombreMouvements) return `${releve.nombreMouvementsRepris} sur ${releve.nombreMouvements}`
  return releve.nombreMouvements === 0 ? 'aucune' : String(releve.nombreMouvements)
}

function nomDeLaFiche(releve: ReleveImporte, comptes: readonly CompteAffiche[]): string {
  const fiche = comptes.find((compte) => compte.id === releve.banqueId)
  if (!fiche) return 'Compte inconnu'
  return fiche.actif ? libelleCompte(fiche) : `${libelleCompte(fiche)} · clôturé`
}

/** « du 01/10/2026 au 31/10/2026 ». */
export const periodeDuReleve = (releve: Pick<ReleveImporte, 'dateOuverture' | 'dateCloture'>): string =>
  `du ${dateIsoVersFr(releve.dateOuverture)} au ${dateIsoVersFr(releve.dateCloture)}`

function ligne(releve: ReleveListe, comptes: readonly CompteAffiche[]): LigneReleveImporte {
  const compte = nomDeLaFiche(releve, comptes),
    periode = periodeDuReleve(releve),
    annulation = releve.annulation ?? null
  return {
    id: releve.id,
    compte,
    periode,
    format: LIBELLES_FORMAT_RELEVE[releve.format],
    lignes: nombreDeLignes(releve),
    ancienSolde: montant(releve.soldeOuvertureMineur, releve.decimales, releve.devise),
    nouveauSolde: montant(releve.soldeClotureMineur, releve.decimales, releve.devise),
    importeLe: dateIsoVersFr(releve.dateImport),
    annulation: annulation && {
      le: dateIsoVersFr(annulation.le),
      motif: annulation.precision ? `${MOTIFS_ANNULATION_RELEVE[annulation.motif]} · ${annulation.precision}` : MOTIFS_ANNULATION_RELEVE[annulation.motif],
    },
    nomBouton: `Annuler le relevé ${periode}, ${compte}`,
    releve,
  }
}

/** Lignes de la liste, dans l'ordre de l'affichage (voir l'en-tête). */
export function lignesRelevesImportes(releves: readonly ReleveListe[], comptes: readonly CompteAffiche[]): LigneReleveImporte[] {
  const cle = (releve: ReleveListe): string => releve.importId ?? releve.id
  // Instant de l'import : celui de son premier relevé enregistré.
  const instants = new Map<string, string>()
  for (const releve of releves) {
    const instant = releve.createdAt ?? '',
      connu = instants.get(cle(releve))
    if (connu === undefined || instant < connu) instants.set(cle(releve), instant)
  }
  const instant = (releve: ReleveListe): string => instants.get(cle(releve)) ?? ''
  return [...releves]
    .sort(
      (a, b) =>
        b.dateImport.localeCompare(a.dateImport) || instant(b).localeCompare(instant(a)) || cle(b).localeCompare(cle(a)) || a.rang - b.rang,
    )
    .map((releve) => ligne(releve, comptes))
}

/** « CFONB 120 · 12 lignes · importé le 20/11/2026 », sous le nom du relevé dans la confirmation. */
export function resumeDuReleve({ format, releve, importeLe }: LigneReleveImporte, constat: Pick<ConstatAnnulation, 'lignes'>): string {
  const lignes = constat.lignes === 0 ? 'aucune ligne' : `${constat.lignes} ligne${constat.lignes > 1 ? 's' : ''}`
  return `${format} · ${lignes} · importé le ${importeLe}${releve.nombreMouvementsRepris < releve.nombreMouvements ? ' (repris en partie)' : ''}`
}

const SUITE = 'Le relevé reste dans la liste, marqué « Annulé ». Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.'

/** Ce que fait l'annulation, dit avant de confirmer : une phrase par paragraphe, selon le constat du domaine. */
export function phrasesConfirmation(constat: ConstatAnnulation): string[] {
  const { lignes } = constat,
    effet =
      lignes === 0
        ? 'Ce relevé n’a aucune ligne. Son solde de clôture ne sera plus proposé dans « Nouvel arrêté ».'
        : `${lignes > 1 ? `Les ${lignes} lignes de ce relevé sont annulées` : 'La ligne de ce relevé est annulée'} par des écritures contraires. ` +
          `${lignes > 1 ? 'Elles ne comptent plus' : 'Elle ne compte plus'} dans le solde du compte et ${lignes > 1 ? 'ne sont plus affichées' : 'n’est plus affichée'}.`,
    phrases = [`${effet} ${SUITE}`]
  if (constat.arreteEnCours) {
    const recalcul = lignes === 0 ? '.' : ' : son solde compta sera recalculé.'
    phrases.push(`Un arrêté est en cours sur ce compte, au ${dateIsoVersFr(constat.arreteEnCours)}${recalcul} Vérifier son solde banque.`)
  }
  if (constat.repriseEnPartie)
    phrases.push(
      'Un autre relevé de ce compte a été repris en partie : ses mouvements déjà venus de ce relevé-ci ne seront pas rétablis. ' +
        'Pour les retrouver : annuler aussi cet autre relevé, puis importer de nouveau les deux fichiers.',
    )
  return phrases
}

/** Texte du message d'une annulation réussie. */
export function descriptionAnnulation({ periode, compte }: LigneReleveImporte, lignes: number): string {
  let annulees = 'aucune ligne à annuler'
  if (lignes > 0) annulees = lignes > 1 ? `${lignes} lignes annulées` : '1 ligne annulée'
  return `Relevé ${periode} : ${annulees} sur « ${compte} ». Il reste dans la liste, marqué « Annulé ».`
}

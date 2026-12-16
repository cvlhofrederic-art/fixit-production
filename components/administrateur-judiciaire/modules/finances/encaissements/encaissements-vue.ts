import type { DateEncaissementACouvrir } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import type { EtatDesComptes } from '@/lib/administrateur-judiciaire/db/encaissements'
import type { CompteCoproprietaireEnregistre, EncaissementCoproprietaireEnregistre, PieceTraitementEnregistree } from '@/lib/administrateur-judiciaire/db/schema'
import type { AvertissementReimputation } from '@/lib/administrateur-judiciaire/domain/avertissements-reimputation'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { exerciceDe, type BornesExercice } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { CYCLES_PIECE, STATUT_PIECE_ANNULEE } from '@/lib/administrateur-judiciaire/domain/journal-traitements'
import type { CauseReimputation, ImputationEcrite, LigneImputationEcrite } from '@/lib/administrateur-judiciaire/domain/postes-comptes'

/**
 * Vue de l'écran des encaissements, À BRANCHER (aucun écran ne l'utilise encore ; décision du 16/12/2026 du responsable
 * du projet : préparer sans écran ce qui ne dépend pas du référent métier). Calculs purs sur la lecture de l'écran
 * (db/encaissements.ts, lireDonneesEncaissements), sans règle propre : les refus restent ceux de l'écriture, que l'aperçu
 * sans écriture rend mot pour mot avant de valider. Seuls le choix des données montrées et les textes sont décidés ici :
 * - lignes du tableau : pièce, compte, mode et numéro, montant, imputé, reliquat « à imputer », statut, historique des
 *   réimputations (cause, pièce de reclassement, avertissements de la question 17) ;
 * - actions possibles par ligne, avec leur raison quand elles ne le sont pas : rejet de la banque (encaissement non
 *   annulé) ; annulation pour erreur de saisie (pièce entière « Enregistré », aucun encaissement annulé, pointé ou remis :
 *   mêmes conditions que l'écriture, encaissements-pieces.verifierAAnnulerPourErreur). Aujourd'hui, aucun écran ne pointe
 *   d'encaissement ni ne le remet en banque : ces deux refus ne se voient pas encore ;
 * - indicateurs : encaissé sur l'exercice du jour, solde dû, crédit à imputer, comptes en écart ;
 * - comptes à encaisser, et ceux refusés avec leur motif (écart, solde repris dû) ; dernier encaissement du compte, pour
 *   proposer la réimputation d'un paiement saisi en retard (« sur demande », décision du 30/11/2026, #829, question 1) ;
 * - exercice à ouvrir : la date de l'encaissement et le jour de la saisie à couvrir par action (ouvrirExercice,
 *   décision du 24/11/2026, question 6 bis), sans lire les messages d'erreur ;
 * - avant et après d'une réimputation, lus sur le résultat d'un aperçu.
 * Le journal (code, compte 512) n'est ni lu ni proposé ici : chaque ligne garde celui de son encaissement ; celui d'une
 * saisie est donné par l'écran à l'écriture, en attendant la décision du référent métier sur la numérotation des 512. Le
 * montant saisi se lit par appels-vue.centimesDepuisSaisie. Pas de signal F112 (part du fonds de travaux) : non décidé.
 * À valider par le référent métier : les libellés (statuts, causes, indicateurs, motifs), le choix des indicateurs.
 */

/** Encaissement tel que la vue le lit (EncaissementCoproprietaireEnregistre convient). */
export type EncaissementVu = Pick<
  EncaissementCoproprietaireEnregistre,
  'id' | 'compteId' | 'date' | 'montantCentimes' | 'piece' | 'statut' | 'traitementId' | 'rapprochement' | 'annulation' | 'imputation' | 'reimputations'
>

/** Lecture de l'écran nécessaire à la vue (DonneesEncaissementsLues convient). */
export interface DonneesVueEncaissements {
  etat: Pick<EtatDesComptes, 'soldes' | 'ecarts'> & { encaissements: EncaissementVu[] }
  comptes: Pick<CompteCoproprietaireEnregistre, 'id' | 'serie' | 'libelle' | 'reprise'>[]
  exercices: BornesExercice[]
  pieces: Pick<PieceTraitementEnregistree, 'id' | 'numero' | 'statut' | 'date' | 'annuleePar'>[]
}

export type StatutEncaissementVu = 'enregistre' | 'rapproche' | 'annule-rejet' | 'annule-erreur'

export const LIBELLES_STATUT: Record<StatutEncaissementVu, string> = {
  enregistre: 'Enregistré',
  rapproche: 'Rapproché',
  'annule-rejet': 'Annulé (rejet de la banque)',
  'annule-erreur': 'Annulé (erreur de saisie)',
}

export const LIBELLES_CAUSE: Record<CauseReimputation['type'], string> = {
  'encaissement-en-retard': 'Paiement saisi en retard',
  'rejet-de-la-banque': 'Rejet de la banque',
  'erreur-de-saisie': 'Annulation pour erreur de saisie',
}

export interface ActionPossible {
  possible: boolean
  /** Pourquoi l'action n'est pas proposée ; null quand elle l'est. */
  raison: string | null
}

export interface ReimputationVue {
  le: string
  cause: string
  /** Numéro de la pièce de reclassement ; null : mise à jour sans pièce (décision du 30/11/2026, question 18). */
  pieceNumero: number | null
  avertissements: AvertissementReimputation[]
}

export interface LigneEncaissementVue {
  id: string
  date: string
  /** Numéro de la pièce d'origine ; null si elle n'est pas retrouvée. */
  pieceNumero: number | null
  compteId: string
  serie: string
  libelleCompte: string
  mode: EncaissementVu['piece']['mode']
  numero: string | null
  montantCentimes: number
  imputeCentimes: number
  resteAImputerCentimes: number
  statut: StatutEncaissementVu
  reimputations: ReimputationVue[]
  rejet: ActionPossible
  erreurDeSaisie: ActionPossible
}

const POSSIBLE: ActionPossible = { possible: true, raison: null }
const refusee = (raison: string): ActionPossible => ({ possible: false, raison })

function statutDe(e: EncaissementVu): StatutEncaissementVu {
  if (e.annulation) return e.annulation.nature === 'erreur-saisie' ? 'annule-erreur' : 'annule-rejet'
  return e.statut === 'Rapproché' ? 'rapproche' : 'enregistre'
}

/** Mêmes conditions que l'écriture (pieceAAnnulerPourErreur, verifierAAnnulerPourErreur), dans le même ordre. */
function annulationPourErreur(piece: DonneesVueEncaissements['pieces'][number] | undefined, duLot: readonly EncaissementVu[]): ActionPossible {
  if (!piece) return refusee('Pièce d’origine introuvable au journal des traitements du syndicat.')
  const n = `pièce n° ${piece.numero}`
  if (piece.statut === STATUT_PIECE_ANNULEE || piece.annuleePar !== undefined) return refusee(`La ${n} est déjà annulée.`)
  if (piece.statut !== CYCLES_PIECE.comptable[0]) return refusee(`Pièce n° ${piece.numero} au statut « ${piece.statut} » : seule une pièce « ${CYCLES_PIECE.comptable[0]} » s’annule pour erreur de saisie.`)
  if (duLot.some((e) => e.annulation)) return refusee(`Un encaissement de la ${n} est déjà annulé : la pièce ne se contre-passe plus entière.`)
  if (duLot.some((e) => e.statut === 'Rapproché' || e.rapprochement !== null))
    return refusee(`Encaissement de la ${n} pointé au rapprochement bancaire : ce n’est pas une erreur de saisie à annuler.`)
  if (duLot.some((e) => e.piece.remiseId !== null)) return refusee(`Chèque de la ${n} dans une remise : la remise s’écrit entière.`)
  return POSSIBLE
}

const imputeDe = (imputation: ImputationEcrite): number => imputation.lignes.reduce((total, l) => total + l.montantCentimes, 0)

/** Lignes du tableau, dans l'ordre de l'état des comptes (date, numéro de la pièce, rang dans le lot). */
export function lignesEncaissements(d: DonneesVueEncaissements): LigneEncaissementVue[] {
  const pieces = new Map(d.pieces.map((p) => [p.id, p]))
  const comptes = new Map(d.comptes.map((c) => [c.id, c]))
  return d.etat.encaissements.map((e) => {
    const piece = e.traitementId ? pieces.get(e.traitementId) : undefined
    const compte = comptes.get(e.compteId)
    return {
      id: e.id,
      date: e.date,
      pieceNumero: piece?.numero ?? null,
      compteId: e.compteId,
      serie: compte?.serie ?? '—',
      libelleCompte: compte?.libelle ?? e.compteId,
      mode: e.piece.mode,
      numero: e.piece.numero,
      montantCentimes: e.montantCentimes,
      imputeCentimes: imputeDe(e.imputation),
      resteAImputerCentimes: e.imputation.resteAImputerCentimes,
      statut: statutDe(e),
      reimputations: (e.reimputations ?? []).map((r) => ({
        le: r.le,
        cause: LIBELLES_CAUSE[r.cause.type],
        pieceNumero: r.traitementId ? (pieces.get(r.traitementId)?.numero ?? null) : null,
        avertissements: r.avertissements ?? [],
      })),
      rejet: e.annulation ? refusee(`Déjà annulé le ${dateIsoVersFr(e.annulation.le)} (${e.annulation.motif}).`) : POSSIBLE,
      erreurDeSaisie: annulationPourErreur(
        piece,
        d.etat.encaissements.filter((autre) => autre.traitementId === e.traitementId),
      ),
    }
  })
}

export interface IndicateursEncaissements {
  /** Exercice du jour ; null : le jour est hors des exercices du syndicat. */
  exercice: BornesExercice | null
  /** Encaissements non annulés datés dans l'exercice du jour ; null sans exercice. */
  encaisseSurLExerciceCentimes: number | null
  /** Somme des soldes débiteurs des comptes (comptes en écart exclus : ils n'ont pas de solde). */
  soldeDuCentimes: number
  /** Reliquats laissés « à imputer » au crédit des comptes. */
  creditAImputerCentimes: number
  /** Comptes (ou séries sans compte) dont les postes ne se recoupent plus. */
  comptesEnEcart: number
}

export function indicateursEncaissements(d: DonneesVueEncaissements, aujourdhui: string): IndicateursEncaissements {
  const exercice = exerciceDe(d.exercices, aujourdhui)
  const somme = (montants: number[]) => montants.reduce((total, m) => total + m, 0)
  return {
    exercice,
    encaisseSurLExerciceCentimes: exercice
      ? somme(d.etat.encaissements.filter((e) => !e.annulation && exerciceDe([exercice], e.date) !== null).map((e) => e.montantCentimes))
      : null,
    soldeDuCentimes: somme(d.etat.soldes.map((s) => Math.max(s.soldeCentimes, 0))),
    creditAImputerCentimes: somme(d.etat.soldes.map((s) => s.creditAImputerCentimes)),
    comptesEnEcart: new Set(d.etat.ecarts.map((e) => e.compteId ?? `serie:${e.serie}`)).size,
  }
}

export interface CompteAEncaisser {
  compteId: string
  serie: string
  libelle: string
  /** Pourquoi l'écriture refusera un encaissement sur ce compte ; null : encaissable. */
  motifRefus: string | null
  /** Date du dernier encaissement non annulé : un paiement antérieur ne s'écrit qu'avec la réimputation demandée. */
  dernierEncaissementLe: string | null
}

/** Ce que l'écriture refusera sur le compte : écart (verifierSansEcart), puis solde repris dû (verifierSoldeRepris). */
function motifDeRefus(c: DonneesVueEncaissements['comptes'][number], ecarts: DonneesVueEncaissements['etat']['ecarts']): string | null {
  const ecart = ecarts.find((e) => e.compteId === c.id)
  if (ecart) return ecart.message
  if (!c.reprise || c.reprise.soldeDuCentimes <= 0) return null
  return `Solde repris de ${formatEurosCentimes(c.reprise.soldeDuCentimes / 100)} dû sur l’ancienne fiche (relevé du ${dateIsoVersFr(c.reprise.releveLe)}), sans écriture au compte : encaissement refusé tant que ce solde n’est pas écrit.`
}

/** Comptes du syndicat par série, avec ce que l'écriture refusera. */
export function comptesAEncaisser(d: DonneesVueEncaissements): CompteAEncaisser[] {
  return [...d.comptes]
    .sort((a, b) => a.serie.localeCompare(b.serie, 'fr', { numeric: true }))
    .map((c) => {
      const motifRefus = motifDeRefus(c, d.etat.ecarts)
      const dates = d.etat.encaissements.filter((e) => e.compteId === c.id && !e.annulation).map((e) => e.date)
      return { compteId: c.id, serie: c.serie, libelle: c.libelle, motifRefus, dernierEncaissementLe: dates.length > 0 ? dates.reduce((a, b) => (a > b ? a : b)) : null }
    })
}

/** La date si aucun exercice du syndicat ne la comprend (bornes comprises) ; null sinon. */
export function exerciceManquant(date: string, exercices: readonly BornesExercice[]): string | null {
  return exerciceDe(exercices, date) === null ? date : null
}

/** Premier jour à couvrir hors des exercices, à passer à ouvrirExercice ; null : tous sont couverts. */
export function jourManquant(jours: readonly DateEncaissementACouvrir[], exercices: readonly BornesExercice[]): DateEncaissementACouvrir | null {
  return jours.find((j) => exerciceManquant(j.date, exercices) !== null) ?? null
}

/**
 * Saisie : la date de l'encaissement ; avec la réimputation demandée d'un paiement antérieur au dernier du compte, le
 * jour de la saisie aussi (pièce de reclassement). Le jour de la saisie est demandé même si la réimputation se fait sans
 * pièce (question 18) : la vue ne rejoue pas l'imputation ; l'aperçu le dira.
 */
export function joursDeLaSaisie(
  date: string,
  { aujourdhui, dernierEncaissementLe, reimputer }: { aujourdhui: string; dernierEncaissementLe: string | null; reimputer: boolean },
): DateEncaissementACouvrir[] {
  const enRetard = reimputer && dernierEncaissementLe !== null && date < dernierEncaissementLe
  return [{ date, jour: 'encaissement' }, ...(enRetard ? [{ date: aujourdhui, jour: 'saisie' as const }] : [])]
}

/**
 * Rejet de la banque : le jour de la saisie si l'encaissement a été réimputé (correction de ses reclassements) ou si un
 * encaissement non annulé du compte le suit (réimputation d'office). Le débit de la banque n'est pas contrôlé sur les
 * exercices (en-tête de db/encaissements.ts, « À VALIDER »).
 */
export function joursDuRejet(d: Pick<DonneesVueEncaissements, 'etat'>, encaissementId: string, aujourdhui: string): DateEncaissementACouvrir[] {
  const liste = d.etat.encaissements
  const rang = liste.findIndex((e) => e.id === encaissementId)
  if (rang < 0) return []
  const rejete = liste[rang]
  const suivi = liste.slice(rang + 1).some((e) => e.compteId === rejete.compteId && !e.annulation)
  return (rejete.reimputations ?? []).length > 0 || suivi ? [{ date: aujourdhui, jour: 'saisie' }] : []
}

/** Annulation pour erreur de saisie : la pièce d'annulation est datée du jour de la saisie. */
export function joursDeLAnnulationPourErreur(aujourdhui: string): DateEncaissementACouvrir[] {
  return [{ date: aujourdhui, jour: 'saisie' }]
}

export interface ImputationVue {
  lignes: Pick<LigneImputationEcrite, 'posteId' | 'montantCentimes'>[]
  resteAImputerCentimes: number
}

export interface AvantApres {
  encaissementId: string
  compteId: string
  /** Pièce « Correction de mouvements » ; null : mise à jour sans pièce. */
  pieceNumero: number | null
  cause: string
  avant: ImputationVue
  apres: ImputationVue
  avertissements: AvertissementReimputation[]
}

type EncaissementReimpute = Pick<EncaissementCoproprietaireEnregistre, 'id' | 'compteId' | 'imputation' | 'reimputations'>

/** Partie du résultat d'une écriture ou d'un aperçu (des trois circuits) qui porte les réimputations. */
export interface ReimputationsDUnApercu {
  reimputations: readonly { piece: Pick<PieceTraitementEnregistree, 'numero'>; encaissements: readonly EncaissementReimpute[] }[]
  misesAJourSansPiece: readonly { encaissements: readonly EncaissementReimpute[] }[]
}

const imputationVue = ({ lignes, resteAImputerCentimes }: ImputationEcrite): ImputationVue => ({
  lignes: lignes.map(({ posteId, montantCentimes }) => ({ posteId, montantCentimes })),
  resteAImputerCentimes,
})

function avantApresDe(e: EncaissementReimpute, pieceNumero: number | null): AvantApres[] {
  const derniere = e.reimputations?.at(-1)
  if (!derniere) return []
  return [
    {
      encaissementId: e.id,
      compteId: e.compteId,
      pieceNumero,
      cause: LIBELLES_CAUSE[derniere.cause.type],
      avant: imputationVue(derniere.avant),
      apres: imputationVue(e.imputation),
      avertissements: derniere.avertissements ?? [],
    },
  ]
}

/** Avant et après de chaque encaissement réimputé : avec pièce de reclassement d'abord, puis sans pièce. */
export function avantApres({ reimputations, misesAJourSansPiece }: ReimputationsDUnApercu): AvantApres[] {
  return [
    ...reimputations.flatMap((r) => r.encaissements.flatMap((e) => avantApresDe(e, r.piece.numero))),
    ...misesAJourSansPiece.flatMap((m) => m.encaissements.flatMap((e) => avantApresDe(e, null))),
  ]
}

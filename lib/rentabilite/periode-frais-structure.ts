// lib/rentabilite/periode-frais-structure.ts
//
// Période de référence des charges fixes (frais de structure) de chaque obra, dans l'écran Rentabilité des sociétés BTP.
//
// Spécification (docs/superpowers/specs/2026-04-20-interconnexion-rentabilite-btp-design.md) :
// - § 3.5 : quote-part d'une obra = (CA de l'obra ÷ CA total de la période) × charges fixes de la période ;
// - § 6 : les chantiers clôturés conservent les taux de leur période.
// Décision de Frédéric du 29/11/2026 (« méthode pro ») : un taux de frais de structure, appliqué au CA de l'obra.
// Ce taux vaut les charges fixes de la période ÷ le CA produit pendant la période.
//
// Avant : un seul mois de charges, réparti sur le CA de toutes les obras de l'historique. Le total imputé ne valait
// jamais qu'un mois de charges, et la part de chaque obra fondait à mesure que l'historique s'allongeait.
//
// La période d'une obra :
// - Ce sont les 12 mois qui se terminent à la fin de cette obra : fin réelle si elle est terminée, fin prévue (ou
//   aujourd'hui si elle est dépassée) si elle est en cours, fin prévue si elle est en attente.
// - Elle est raccourcie quand l'historique enregistré est plus jeune : elle part alors du début de la première obra.
//   Hors d'une année pleine, sa durée en mois vaut jours ÷ 30,44.
//
// Le CA produit pendant la période se calcule ainsi :
// - Le CA de chaque obra en cours ou terminée est étalé sur sa durée. Une obra à cheval ne compte que pour sa part comprise
//   dans la période.
// - Une obra sans date compte en entier.
// - Le CA de l'obra dont on calcule le taux s'y ajoute toujours, même si elle est en attente. Sa quote-part ne
//   dépasse donc pas les charges de sa période (une obra de plus de 12 mois les dépasse au prorata de sa durée).
// - Une obra en attente n'entre pas dans le CA de la période des autres : elle n'a encore rien produit.

/** Ce que la période retient d'une obra, telle que l'écran la connaît. */
export interface ObraPourPeriode {
  id: string
  /** Statut enregistré : « En attente », « En cours », « Terminé » ; « Annulé » est ignoré ; un autre vaut « En cours ». */
  statut: string
  /** Date de début (AAAA-MM-JJ), réelle ou prévue ; vide si inconnue. */
  dateDebut?: string
  /** Date de fin (AAAA-MM-JJ), réelle ou prévue ; vide si inconnue. */
  dateFin?: string
  /** Date de création (ISO) : début d'une obra en cours ou terminée qui n'a pas de date de début. */
  createdAt?: string
  /** CA retenu par l'écran pour cette obra. */
  ca: number
}

export interface PeriodeFraisStructure {
  /** Durée de la période en mois : 12 pour une année pleine, sinon jours ÷ 30,44. */
  mois: number
  /** CA produit pendant la période (voir l'en-tête du module). */
  caPeriode: number
}

export const MOIS_PERIODE_MAX = 12
const JOURS_PAR_MOIS = 365.25 / 12
const MS_PAR_JOUR = 86_400_000

/** Jour (nombre de jours depuis 1970, en UTC) d'une date AAAA-MM-JJ… ; null si absente ou illisible. */
function jour(date: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? '')
  if (!m) return null
  const annee = Number(m[1]), mois = Number(m[2]), j = Number(m[3])
  if (mois < 1 || mois > 12 || j < 1 || j > 31) return null
  return Date.UTC(annee, mois - 1, j) / MS_PAR_JOUR
}

/** Même jour du calendrier, un an plus tôt. */
function unAnAvant(j: number): number {
  const d = new Date(j * MS_PAR_JOUR)
  return Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCDate()) / MS_PAR_JOUR
}

interface ObraPlacee {
  id: string
  /** En cours ou terminée : entre dans le CA de la période des autres obras. */
  realisee: boolean
  /** Début et fin de l'étalement du CA ; null pour une obra sans date. */
  debut: number | null
  fin: number | null
  ca: number
}

function placer(o: ObraPourPeriode, aujourdhui: number): ObraPlacee | null {
  if (o.statut === 'Annulé') return null
  const enAttente = o.statut === 'En attente'
  const terminee = o.statut === 'Terminé'
  const ca = Number.isFinite(o.ca) && o.ca > 0 ? o.ca : 0
  // Une obra en attente n'a pour dates que celles prévues : sa date de création ne dit pas quand elle commencera.
  const debut = jour(o.dateDebut) ?? (enAttente ? null : jour(o.createdAt))
  if (debut === null) return { id: o.id, realisee: !enAttente, debut: null, fin: null, ca }
  const finPrevue = jour(o.dateFin)
  const fin = terminee || enAttente ? (finPrevue ?? debut) : Math.max(finPrevue ?? aujourdhui, aujourdhui)
  return { id: o.id, realisee: !enAttente, debut, fin: Math.max(fin, debut), ca }
}

/** Part du CA d'une obra produite entre les jours `w1` et `w2` (CA étalé sur sa durée ; sans date : en entier). */
function partDansPeriode(x: ObraPlacee, w1: number, w2: number): number {
  if (x.debut === null || x.fin === null) return x.ca
  const duree = x.fin - x.debut
  if (duree <= 0) return x.debut >= w1 && x.debut <= w2 ? x.ca : 0
  const recouvrement = Math.min(x.fin, w2) - Math.max(x.debut, w1)
  return recouvrement > 0 ? x.ca * (recouvrement / duree) : 0
}

/**
 * Période de référence des charges fixes de chaque obra (clé : son identifiant), au jour `aujourdhui` (AAAA-MM-JJ, date
 * locale). Les obras annulées n'ont pas de période.
 */
export function periodesFraisStructure(
  obras: readonly ObraPourPeriode[],
  aujourdhui: string,
): Map<string, PeriodeFraisStructure> {
  const auj = jour(aujourdhui)
  if (auj === null) throw new Error(`periodesFraisStructure : date du jour illisible (${aujourdhui})`)
  const placees = obras.map((o) => placer(o, auj)).filter((p): p is ObraPlacee => p !== null)
  const realisees = placees.filter((p) => p.realisee)

  const periodes = new Map<string, PeriodeFraisStructure>()
  for (const obra of placees) {
    const finPeriode = obra.fin ?? auj
    const fenetre = unAnAvant(finPeriode)
    // Début de la première obra (en cours ou terminée, ou celle-ci) commencée avant la fin de la période.
    let premierDebut = Number.POSITIVE_INFINITY
    for (const x of [...realisees, obra]) {
      if (x.debut !== null && x.debut <= finPeriode && x.debut < premierDebut) premierDebut = x.debut
    }
    if (premierDebut === Number.POSITIVE_INFINITY) premierDebut = fenetre
    const debutPeriode = Math.max(fenetre, premierDebut)
    const mois = debutPeriode === fenetre
      ? MOIS_PERIODE_MAX
      : Math.min(MOIS_PERIODE_MAX, Math.max(1, finPeriode - debutPeriode) / JOURS_PAR_MOIS)
    let caPeriode = partDansPeriode(obra, debutPeriode, finPeriode)
    for (const x of realisees) if (x !== obra) caPeriode += partDansPeriode(x, debutPeriode, finPeriode)
    periodes.set(obra.id, { mois, caPeriode })
  }
  return periodes
}

/** Taux de frais de structure (fraction du CA) : charges fixes de la période ÷ CA de la période ; 0 sans CA. */
export function tauxFraisStructure(chargesMensuelles: number, periode: PeriodeFraisStructure): number {
  if (periode.caPeriode <= 0 || chargesMensuelles <= 0) return 0
  return (chargesMensuelles * periode.mois) / periode.caPeriode
}

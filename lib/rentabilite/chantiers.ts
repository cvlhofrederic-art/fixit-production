/**
 * Comptes d'un chantier pour les écrans Rentabilité : chiffre d'affaires, main-d'œuvre pointée, dépenses, durées, note.
 *
 * `comptesDesChantiers` et `simulationSansChargesFixes` sont le calcul de l'écran d'avant le design final, sorti du composant
 * sans changer un chiffre : son bénéfice ne compte PAS les charges fixes. L'écran final a un seul bénéfice, charges fixes
 * comprises : lib/rentabilite/benefice-chantier.ts, qui reprend d'ici les durées, les coûts horaires et la note.
 *
 * Module pur : aucune lecture, « aujourd'hui » est un paramètre. Montants hors taxes.
 */

import { calendrierDeLaFiche, joursOuvresEntre, lireJoursTravail, obraEnRetard } from '@/lib/btp/calendrier-obra'
import { jourSuivant, type JourOuvre } from '@/lib/btp/equipe-par-jour'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { CATEGORIE_CARBURANT, CATEGORIE_PEAGE } from '@/lib/btp/rentabilite-obra'

// ── Lignes lues ──────────────────────────────────────────────────────────────

export interface Chantier {
  id: string; titre: string; client: string; adresse: string
  dateDebut: string; dateFin: string; budget: string
  statut: 'En attente' | 'En cours' | 'Terminé' | 'Annulé'
  description: string; equipe: string; createdAt: string
  /** Pays (fériés) et semaine de travail de l'obra (chantiers_btp.jours_travail) : durées en jours de travail. */
  codePostal?: string; joursTravail?: unknown
}

export interface Pointage {
  id: string; employe: string; poste: string; chantier: string; chantier_id?: string
  date: string; heureArrivee: string; heureDepart: string
  pauseMinutes: number; heuresTravaillees: number; notes: string
}

export interface Membre {
  id: string; prenom: string; nom: string; telephone: string; email: string
  typeCompte: string; rolePerso: string; equipeId: string; createdAt: string
}

export interface Expense {
  id: string; label: string; amount: string | number
  category: string; date: string; notes: string
  chantier_id?: string; chantierId?: string; chantier?: string
}

export interface Situation {
  id: string; chantier: string; chantier_id?: string; client: string; numero: number; date: string
  montantMarche: number
  travaux: { poste: string; quantite: number; unite: string; prixUnit: number; avancement: number }[]
  statut: string
}

// ── Coûts horaires, charges fixes, durées, note ──────────────────────────────

/** Coût d'une heure (€) selon la fonction de l'employé (`type_compte` de sa fiche). */
export type CoutsHoraires = Record<string, number>

/** Coûts proposés tant que la société n'a rien réglé, dans l'ordre où les écrans les montrent. */
export const COUTS_HORAIRES_PAR_DEFAUT: Readonly<CoutsHoraires> = { ouvrier: 22, chef_chantier: 30, conducteur_travaux: 40, secretaire: 20, gerant: 45 }

/** Fonction sans coût réglé, ou réglé à zéro. */
export const DEFAULT_COUT_HORAIRE = 25
/** Journée d'un ouvrier ajouté par le simulateur. */
export const HEURES_PAR_JOUR = 8
const MOIS_JOURS_OUVRES = 22

const EXPENSE_CATEGORIES_MATERIAUX: ReadonlySet<string> = new Set(['materiel', 'materiaux'])
// Carburant et péages ont leurs propres lignes (CATEGORIE_CARBURANT, CATEGORIE_PEAGE) : ils ne sont plus dans « autres ».
const EXPENSE_CATEGORIES_AUTRES: ReadonlySet<string> = new Set(['transport', 'outillage', 'assurance', 'formation', 'logiciel', 'telephone', 'comptable', 'publicite', 'bureau', 'autre', 'location'])

/** Jours de travail d'un mois de l'obra : 22 du lundi au vendredi, à proportion de sa semaine (26 avec le samedi). */
export function joursParMois(ch: Pick<Chantier, 'joursTravail'>): number {
  return Math.round(MOIS_JOURS_OUVRES * lireJoursTravail(ch.joursTravail).semaine.length / 5)
}

/**
 * Jours de travail de l'obra de `a` à `b`, les deux inclus (calendrier de l'obra, comme Obras : 30/11/2026). Au moins 1
 * dès que les deux dates sont là (les divisions par jour restent définies) ; 0 sans date. Avant : jours de calendrier,
 * le dernier jour oublié, alors que l'écran parlait déjà de « dia útil » et de « 22 dias úteis/mês ».
 */
export function joursDeTravail(a: string, b: string, ouvre: JourOuvre): number {
  if (!a || !b) return 0
  return Math.max(1, joursOuvresEntre(a, b, ouvre))
}

/**
 * Jours de travail perdus depuis la fin prévue, comptés comme Obras (et non joursReel − joursPrevu, faux d'un jour quand la
 * période prévue ne tombe que sur des jours chômés). Une obra terminée n'est plus en retard.
 */
export function joursDeRetard(ch: Pick<Chantier, 'statut' | 'dateFin'>, aujourdhui: string, ouvre: JourOuvre): number {
  if (ch.statut === 'Terminé' || !obraEnRetard(ch.dateFin, aujourdhui, ouvre)) return 0
  return joursOuvresEntre(jourSuivant(ch.dateFin), aujourdhui, ouvre)
}

/**
 * Total mensuel des charges fixes lues par `GET /api/btp?table=charges_fixes` : une charge mensuelle compte pour son
 * montant, trimestrielle pour le tiers, annuelle pour le douzième ; une autre fréquence est ignorée.
 */
export function chargesFixesDuMois(lignes: readonly unknown[]): number {
  return lignes.reduce<number>((somme, ligne) => {
    const { montant, frequence } = (ligne ?? {}) as { montant?: unknown; frequence?: unknown }
    const valeur = Number(montant) || 0
    if (frequence === 'mensuel') return somme + valeur
    if (frequence === 'trimestriel') return somme + valeur / 3
    if (frequence === 'annuel') return somme + valeur / 12
    return somme
  }, 0)
}

export type Badge = 'rentable' | 'moyen' | 'a_risque'

/** Note de 0 à 10 : la marge d'abord, puis le délai tenu ou non, et un bénéfice de plus de 5 000 €. */
export function calcScore(marge: number, joursPrevu: number, joursReel: number, benefice: number): number {
  if (benefice <= 0) return Math.max(0, 2 + marge / 10)
  let s = 5
  s += Math.min(3, Math.floor(marge / 5))
  if (joursPrevu > 0) {
    const ratio = joursReel / joursPrevu
    if (ratio <= 1) s += 1
    else if (ratio > 1.2) s -= 1
  }
  if (benefice > 5000) s += 1
  return Math.max(0, Math.min(10, Math.round(s * 10) / 10))
}

/** Rentable dès 7, moyen dès 4, à risque en dessous. */
export function badgeDuScore(score: number): Badge {
  if (score >= 7) return 'rentable'
  return score >= 4 ? 'moyen' : 'a_risque'
}

// ── Comptes de l'écran d'avant le design final ───────────────────────────────

export interface ChantierFinancials {
  chantier: Chantier
  caFacture: number
  caDocuments: number
  caTotal: number
  coutMainOeuvre: number
  coutMateriaux: number
  /** Gasolina / gasóleo (dépenses « carburant »), montrée à part depuis le 29/11/2026. */
  coutCarburant: number
  /** Portagens (dépenses « peage »), montrées à part depuis le 29/11/2026. */
  coutPeages: number
  /** Les autres frais : location, transport, autres… (ni matériaux, ni carburant, ni péages). */
  coutAutres: number
  coutTotal: number
  /** Sans les charges fixes (voir l'en-tête du module). */
  beneficeNet: number
  margePercent: number
  joursPrevu: number
  /** Jours de travail perdus depuis la fin prévue (règle d'Obras : week-end chômé et fériés exclus) ; 0 sinon. */
  joursRetard: number
  joursReel: number
  beneficeParJour: number
  projectionMensuelle: number
  seuilRentabiliteJours: number
  score: number
  badge: Badge
  heuresTotal: number
  nbOuvriers: number
}

export interface EntreeComptes {
  /** Chantiers comptés : sans les annulés. */
  chantiers: readonly Chantier[]
  pointages: readonly Pointage[]
  membres: readonly Membre[]
  expenses: readonly Expense[]
  situations: readonly Situation[]
  /** CA des factures rattachées à chaque chantier (lib/rentabilite/ca-chantier.ts). */
  caDesDocuments: ReadonlyMap<string, number>
  coutsHoraires: CoutsHoraires
  /** Pays de la société : fériés d'une obra dont le code postal ne dit pas le pays. */
  pays: PaysObra
  aujourdhui: string
}

/** Travaux des situations validées ou payées du chantier, à leur avancement. */
function caDesSituations(ch: Chantier, titre: string, situations: readonly Situation[]): number {
  return situations
    .filter(s => s.chantier_id === ch.id || s.chantier?.toLowerCase().trim() === titre)
    .filter(s => s.statut === 'validée' || s.statut === 'payée')
    .reduce((sum, s) => sum + s.travaux.reduce((t, p) => t + (p.quantite * p.prixUnit * p.avancement / 100), 0), 0)
}

/** Heures pointées sur le chantier, et leur coût selon la fonction de chacun. */
function mainOeuvreDuChantier(ch: Chantier, titre: string, { pointages, membres, coutsHoraires }: EntreeComptes) {
  const duChantier = pointages.filter(p => p.chantier_id === ch.id || p.chantier?.toLowerCase().trim() === titre)
  const membreMap = new Map(membres.map(m => [`${m.prenom} ${m.nom}`.toLowerCase(), m.typeCompte]))
  return {
    heuresTotal: duChantier.reduce((sum, p) => sum + (p.heuresTravaillees || 0), 0),
    coutMainOeuvre: duChantier.reduce((sum, p) => {
      const type = membreMap.get(p.employe.toLowerCase()) || 'ouvrier'
      const tarif = coutsHoraires[type] || DEFAULT_COUT_HORAIRE
      return sum + (p.heuresTravaillees || 0) * tarif
    }, 0),
    nbOuvriers: new Set(duChantier.map(p => p.employe)).size,
  }
}

/** Dépenses du chantier par poste. Une catégorie qu'aucune liste ne connaît n'entre dans aucun total de cet écran. */
function depensesDuChantier(ch: Chantier, titre: string, expenses: readonly Expense[]) {
  // Une dépense rattachée à une obra (chantier_id) ne compte que pour elle. Les rapprochements par le nom ou par la
  // note ne servent qu'aux anciennes dépenses sans rattachement : chaque achat de matériaux saisi dans une obra porte
  // une note (« Valor pago com IVA 23%: … »), qu'une obra au titre court (« IVA ») aurait comptée une seconde fois.
  const duChantier = expenses.filter(e => {
    const rattachement = e.chantier_id || e.chantierId
    if (rattachement) return rattachement === ch.id
    return e.chantier?.toLowerCase().trim() === titre || !!(e.notes && e.notes.toLowerCase().includes(titre))
  })
  const montantDes = (garder: (categorie: string) => boolean) => duChantier
    .filter(e => garder(e.category))
    .reduce((sum, e) => sum + (typeof e.amount === 'string' ? Number.parseFloat(e.amount) || 0 : e.amount), 0)
  return {
    coutMateriaux: montantDes(c => EXPENSE_CATEGORIES_MATERIAUX.has(c)),
    coutCarburant: montantDes(c => c === CATEGORIE_CARBURANT),
    coutPeages: montantDes(c => c === CATEGORIE_PEAGE),
    coutAutres: montantDes(c => EXPENSE_CATEGORIES_AUTRES.has(c) || c === 'mainoeuvre'),
  }
}

/** Jours nécessaires pour couvrir les coûts, au rythme des jours passés ; Infinity s'ils ne le sont jamais. */
function seuilEnJours(coutTotal: number, caTotal: number, joursReel: number): number {
  const coutParJour = joursReel > 0 ? coutTotal / joursReel : 0
  const revenuParJour = joursReel > 0 ? caTotal / joursReel : 0
  return revenuParJour > coutParJour ? Math.ceil(coutTotal / (revenuParJour - coutParJour)) : Infinity
}

function comptesDuChantier(ch: Chantier, entree: EntreeComptes): ChantierFinancials {
  const { aujourdhui, caDesDocuments, pays } = entree
  const titre = ch.titre.toLowerCase().trim()
  const caFacture = caDesSituations(ch, titre, entree.situations)
  const caDocuments = caDesDocuments.get(ch.id) || 0
  const caTotal = Math.max(caFacture, caDocuments, Number.parseFloat(ch.budget) || 0)

  const { heuresTotal, coutMainOeuvre, nbOuvriers } = mainOeuvreDuChantier(ch, titre, entree)
  const { coutMateriaux, coutCarburant, coutPeages, coutAutres } = depensesDuChantier(ch, titre, entree.expenses)
  const coutTotal = coutMainOeuvre + coutMateriaux + coutCarburant + coutPeages + coutAutres

  // Jours de travail de l'obra (semaine de travail, fériés de son pays, sinon de celui de la société), comme Obras.
  const ouvre = calendrierDeLaFiche(ch, pays)
  const joursPrevu = joursDeTravail(ch.dateDebut, ch.dateFin, ouvre)
  const joursReel = joursDeTravail(ch.dateDebut, ch.statut === 'Terminé' ? ch.dateFin : aujourdhui, ouvre)

  const beneficeNet = caTotal - coutTotal
  const margePercent = caTotal > 0 ? (beneficeNet / caTotal) * 100 : 0
  const beneficeParJour = joursReel > 0 ? beneficeNet / joursReel : 0
  const score = calcScore(margePercent, joursPrevu, joursReel, beneficeNet)

  return {
    chantier: ch, caFacture, caDocuments, caTotal,
    coutMainOeuvre, coutMateriaux, coutCarburant, coutPeages, coutAutres, coutTotal,
    beneficeNet, margePercent, joursPrevu, joursReel, joursRetard: joursDeRetard(ch, aujourdhui, ouvre),
    beneficeParJour, projectionMensuelle: beneficeParJour * joursParMois(ch),
    seuilRentabiliteJours: seuilEnJours(coutTotal, caTotal, joursReel),
    score, badge: badgeDuScore(score), heuresTotal, nbOuvriers,
  }
}

/** Comptes de chaque chantier, le plus grand bénéfice d'abord. */
export function comptesDesChantiers(entree: EntreeComptes): ChantierFinancials[] {
  return entree.chantiers.map(ch => comptesDuChantier(ch, entree)).sort((a, b) => b.beneficeNet - a.beneficeNet)
}

export interface TotauxDesChantiers {
  ca: number
  cout: number
  benef: number
  /** Bénéfice total sur chiffre d'affaires total. */
  marge: number
  rentables: number
  risque: number
  total: number
}

export function totauxDesChantiers(financials: readonly ChantierFinancials[]): TotauxDesChantiers {
  const ca = financials.reduce((s, f) => s + f.caTotal, 0)
  const cout = financials.reduce((s, f) => s + f.coutTotal, 0)
  const benef = ca - cout
  return {
    ca, cout, benef,
    marge: ca > 0 ? (benef / ca) * 100 : 0,
    rentables: financials.filter(f => f.badge === 'rentable').length,
    risque: financials.filter(f => f.badge === 'a_risque').length,
    total: financials.length,
  }
}

/** Ce que l'on ajoute au chantier dans le simulateur. */
export interface Hypotheses { jours: number; ouvriers: number; surcout: number }

export interface Simulation {
  coutTotal: number
  benefice: number
  marge: number
  jours: number
  benefParJour: number
  score: number
  badge: Badge
}

/** Simulateur de l'écran d'avant le design final : un jour de plus coûte le coût moyen d'un jour, sans charges fixes. */
export function simulationSansChargesFixes(f: ChantierFinancials, { jours, ouvriers, surcout }: Hypotheses, coutsHoraires: CoutsHoraires): Simulation {
  const extraCoutJours = jours * (f.joursReel > 0 ? f.coutTotal / f.joursReel : 0)
  const extraCoutOuvriers = ouvriers * (coutsHoraires.ouvrier || DEFAULT_COUT_HORAIRE) * HEURES_PAR_JOUR * (f.joursReel + jours)
  const coutTotal = f.coutTotal + extraCoutJours + extraCoutOuvriers + surcout
  const benefice = f.caTotal - coutTotal
  const marge = f.caTotal > 0 ? (benefice / f.caTotal) * 100 : 0
  const joursSimules = f.joursReel + jours
  const score = calcScore(marge, f.joursPrevu, joursSimules, benefice)
  return {
    coutTotal, benefice, marge, jours: joursSimules,
    benefParJour: joursSimules > 0 ? benefice / joursSimules : 0,
    score, badge: badgeDuScore(score),
  }
}

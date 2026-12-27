/**
 * Bénéfice d'un chantier dans l'écran Rentabilité du design final. Il n'y en a qu'un : le chiffre d'affaires, moins les coûts
 * directs (main-d'œuvre, matériaux, carburant, péages, autres), moins la part des charges fixes que porte le chantier, avant
 * impôt. La marge, la note, le seuil, la projection et le simulateur partent tous de lui.
 *
 * L'écran d'avant garde ses deux bénéfices : lib/rentabilite/chantiers.ts (sans charges fixes) et le moteur (après impôt).
 *
 * Module pur : aucune lecture, « aujourd'hui » est un paramètre. Montants hors taxes. Aucun de ces calculs n'a été relu par
 * un comptable.
 */

import type { JourOuvre } from '@/lib/btp/equipe-par-jour'
import {
  badgeDuScore, calcScore, DEFAULT_COUT_HORAIRE, HEURES_PAR_JOUR, joursDeTravail, joursParMois, type Badge, type Hypotheses,
} from './chantiers'

/** Jours de travail du chantier, d'après sa semaine et les jours fériés de son pays. */
export interface Durees {
  /** Du début à la fin prévue ; 0 s'il manque une date. */
  prevus: number
  /** Du début à aujourd'hui, ou à la fin d'un chantier terminé ; 0 s'il n'a pas commencé. */
  reels: number
  /** Jours de travail d'un mois : 22, ou 26 avec le samedi. */
  parMois: number
}

export interface BeneficeDuChantier {
  benefice: number
  /** En % du chiffre d'affaires ; null si le chantier n'en a pas. */
  marge: number | null
  /** Coûts directs et charges fixes d'un jour de travail ; null sans dates. */
  coutParJour: number | null
  parJour: number | null
  /** Bénéfice d'un mois au même rythme. */
  projection: number | null
  /** Dernier jour de travail que le chiffre d'affaires paie encore ; null sans dates, ou sans aucun coût. */
  seuil: number | null
  score: number
  badge: Badge
}

/** Au centime ; « + 0 » efface le signe d'un zéro négatif. */
export const auCentime = (montant: number): number => Math.round(montant * 100) / 100 + 0

export function dureesDuChantier(
  chantier: { statut: string; dateDebut: string; dateFin: string; joursTravail?: unknown }, aujourdhui: string, ouvre: JourOuvre,
): Durees {
  const { statut, dateDebut, dateFin } = chantier
  const termine = statut === 'Terminé'
  const jusqua = termine ? dateFin : aujourdhui
  return {
    prevus: joursDeTravail(dateDebut, dateFin, ouvre),
    reels: termine || dateDebut <= aujourdhui ? joursDeTravail(dateDebut, jusqua, ouvre) : 0,
    parMois: joursParMois(chantier),
  }
}

/** Jours sur lesquels se répartissent les montants : ceux qui sont passés, ou ceux prévus tant que rien n'a commencé. */
export const joursDeCalcul = ({ prevus, reels }: Durees): number => reels || prevus

/** Bénéfice d'un chiffre d'affaires `ca` : `couts` sont les coûts directs, `partFixe` la part des charges fixes. */
export function beneficeDuChantier({ ca, couts, partFixe, durees }: { ca: number; couts: number; partFixe: number; durees: Durees }): BeneficeDuChantier {
  const total = couts + partFixe
  // Au centime : un reste de calcul (−0,000001) ferait dire « perte » à un chantier à l'équilibre.
  const benefice = auCentime(ca - total)
  const marge = ca > 0 ? (benefice / ca) * 100 : null
  const jours = joursDeCalcul(durees)
  const parJour = jours > 0 ? benefice / jours : null
  const score = calcScore(marge ?? 0, durees.prevus, durees.reels, benefice)
  return {
    benefice, marge, parJour, score, badge: badgeDuScore(score),
    coutParJour: jours > 0 ? total / jours : null,
    projection: parJour === null ? null : parJour * durees.parMois,
    // Le milliardième évite qu'un jour entier (9,999…) perde un jour.
    seuil: jours > 0 && total > 0 ? Math.floor((ca * jours) / total + 1e-9) : null,
  }
}

/** Ce que le chantier aurait dû coûter à son avancement : son prix, moins la marge prévue. */
export const budgetPrevu = (prix: number, margePrevue: number, avancement: number): number =>
  auCentime((prix * (1 - margePrevue / 100) * avancement) / 100)

// ── Seuil, en images ─────────────────────────────────────────────────────────

const TRAITS = 44
/** Au-delà de 1,4 fois la durée, la marge de jours ne s'allonge plus : les jours du chantier resteraient trop serrés. */
const ALLONGEMENT = 1.4

export interface FriseDuSeuil {
  /** Un trait par tranche de temps : le chantier paie encore ses coûts, et ce temps est à venir. */
  traits: { jour: number; tient: boolean; aVenir: boolean }[]
  /** Place du jour présent, en % de la frise. */
  repere: number
}

export function friseDuSeuil(seuil: number, { prevus, reels }: Durees): FriseDuSeuil {
  const base = Math.max(prevus, reels, 1)
  const total = Math.max(base, Math.min(seuil, Math.round(base * ALLONGEMENT)))
  const traits = Array.from({ length: TRAITS }, (_, i) => {
    const jour = ((i + 0.5) / TRAITS) * total
    return { jour, tient: jour <= seuil, aVenir: jour > reels }
  })
  return { traits, repere: Math.min(100, (reels / total) * 100) }
}

// ── Simulateur ───────────────────────────────────────────────────────────────

export interface ResultatSimule {
  /** Ce que les hypothèses coûtent. */
  impact: number
  benefice: number
  marge: number | null
  parJour: number | null
  score: number
  badge: Badge
}

/**
 * « Et si… » : un jour de plus coûte un jour moyen du chantier, charges comprises ; un ouvrier de plus travaille pendant toute
 * la durée du chantier, jours ajoutés compris, 8 heures par jour. Le chiffre d'affaires ne change pas.
 */
export function simuler(
  { ca, durees, resultat }: { ca: number; durees: Durees; resultat: BeneficeDuChantier }, { jours, ouvriers, surcout }: Hypotheses, coutOuvrier: number,
): ResultatSimule {
  const joursSimules = joursDeCalcul(durees) + jours
  const impact = auCentime(
    jours * (resultat.coutParJour ?? 0) + ouvriers * (coutOuvrier || DEFAULT_COUT_HORAIRE) * HEURES_PAR_JOUR * joursSimules + surcout,
  )
  const benefice = auCentime(resultat.benefice - impact)
  const marge = ca > 0 ? (benefice / ca) * 100 : null
  const score = calcScore(marge ?? 0, durees.prevus, joursSimules, benefice)
  return { impact, benefice, marge, parJour: joursSimules > 0 ? benefice / joursSimules : null, score, badge: badgeDuScore(score) }
}

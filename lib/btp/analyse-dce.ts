/**
 * Analyse d'un dossier d'appel d'offres par l'assistant : ce qui lui est envoyé et ce qu'il rend. Logique pure, partagée par
 * l'écran actuel et par le design final.
 */

import type { Country } from '@/lib/config/companyTypes'

/** `pending` : demande partie, réponse pas encore enregistrée. */
export type StatutAnalyse = 'pending' | 'done' | 'error'

/** Analyse enregistrée. `result` : la réponse telle quelle, ou `{ error }` ; sa forme n'est jamais garantie. */
export interface AnalyseDce {
  id: string
  titre: string
  country: Country
  projectType: string
  createdAt: string
  result?: Record<string, unknown>
  status: StatutAnalyse
}

/** Dossier tel qu'il se saisit. `lots` : un par ligne. */
export interface SaisieDossier {
  titre: string
  country: Country
  projectType: string
  description: string
  budget: string
  deadline: string
  lots: string
}

export const dossierVide = (country: Country): SaisieDossier => (
  { titre: '', country, projectType: '', description: '', budget: '', deadline: '', lots: '' })

// ── Types de projet ──────────────────────────────────────────────────────────

/** La valeur choisie, enregistrée et envoyée reste le libellé français. */
const TYPES_PROJET_PT: Record<string, string> = {
  'Rénovation': 'Renovação',
  'Gros œuvre': 'Estrutura e toscos',
  'Second œuvre': 'Especialidades e acabamentos',
  'VRD': 'Arruamentos e redes',
  'Électricité': 'Eletricidade',
  'Plomberie/CVC': 'Canalização/AVAC',
  'Peinture/Finitions': 'Pintura/Acabamentos',
  'Couverture/Étanchéité': 'Coberturas/Impermeabilização',
  'Démolition': 'Demolição',
  'Construction neuve': 'Construção nova',
}

export const TYPES_PROJET = Object.keys(TYPES_PROJET_PT)

/** Un type inconnu s'affiche tel qu'il est enregistré. */
export const libelleTypeProjet = (type: string, isPt: boolean): string => (isPt ? TYPES_PROJET_PT[type] ?? type : type)

// ── Demande ──────────────────────────────────────────────────────────────────

/** Les lots saisis, sans les lignes vides. */
export const lotsSaisis = (lots: string): string[] => lots.split('\n').filter(Boolean).map((lot) => lot.trim())

/**
 * Corps de la demande. `champDuLot` : nom donné à l'intitulé d'un lot. La route lit « intitule » ; l'écran actuel envoie
 * « designation », qu'elle ignore, et sa demande est donc refusée.
 */
export function demandeDAnalyse({ country, projectType, description, budget, deadline, lots }: SaisieDossier, champDuLot: 'intitule' | 'designation') {
  return {
    country, projectType, projectDescription: description, budget: Number.parseFloat(budget) || 0, deadline,
    lots: lotsSaisis(lots).map((lot, i) => ({ numero: String(i + 1), [champDuLot]: lot })),
  }
}

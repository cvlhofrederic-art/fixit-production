/**
 * Liste des chantiers d'une société BTP : statuts, filtre, recherche, nombres, premier employé et chef d'équipe. Règles pures,
 * communes à l'écran actuel (components/dashboard/ChantiersBTPV2.tsx) et au design final (hooks/dashboard/useChantiers.ts).
 */

import type { EmployeChiffre } from '@/lib/btp/cout-employes'
import type { ChantierLu } from '@/lib/btp/saisie-chantier'

/** Statuts enregistrés, dans l'ordre où l'écran les propose : en français dans les deux langues. */
export const STATUTS_CHANTIER = ['En attente', 'En cours', 'Terminé', 'Annulé'] as const
const STATUTS_PT: Record<string, string> = { 'En attente': 'Pendente', 'En cours': 'Em curso', 'Terminé': 'Concluída', 'Annulé': 'Anulada' }

/** Libellé d'un statut de chantier (valeur enregistrée en français, affichée en portugais sur /pt). */
export function libelleStatut(statut: string, isPt: boolean): string {
  return isPt ? STATUTS_PT[statut] ?? statut : statut
}

export type FiltreChantiers = 'Tous' | 'En cours' | 'En attente' | 'Terminés'

/** Chantiers du filtre dont le titre, le client ou l'adresse contient le texte cherché. */
export function filtrerChantiers(chantiers: readonly ChantierLu[], filtre: FiltreChantiers, recherche: string): ChantierLu[] {
  const statut = filtre === 'Terminés' ? 'Terminé' : filtre
  const duFiltre = chantiers.filter(c => statut === 'Tous' || c.statut === statut)
  if (!recherche.trim()) return duFiltre
  const q = recherche.toLowerCase()
  return duFiltre.filter(c => c.titre.toLowerCase().includes(q) || c.client.toLowerCase().includes(q) || c.adresse.toLowerCase().includes(q))
}

export interface NombresDeChantiers { enCours: number; enAttente: number; termines: number }

export function compterChantiers(chantiers: readonly Pick<ChantierLu, 'statut'>[]): NombresDeChantiers {
  const nombre = (statut: string) => chantiers.filter(c => c.statut === statut).length
  return { enCours: nombre('En cours'), enAttente: nombre('En attente'), termines: nombre('Terminé') }
}

/** « P. Durand » */
const nomAbrege = ({ prenom, nom }: Pick<EmployeChiffre, 'prenom' | 'nom'>): string => `${prenom.charAt(0)}. ${nom}`

/** Colonne « Chef » de l'écran actuel : le premier employé coché, quelle que soit sa fonction ; « — » s'il n'y en a pas. */
export function premierEmploye(membresIds: readonly string[] | undefined, employes: readonly EmployeChiffre[]): string {
  const premier = employes.find(m => m.id === membresIds?.[0])
  return premier ? nomAbrege(premier) : '—'
}

/** Colonne « Chef d'équipe » du design final : le premier employé du chantier dont la fiche dit « chef de chantier ». */
export function chefDuChantier(membresIds: readonly string[] | undefined, employes: readonly EmployeChiffre[]): EmployeChiffre | null {
  const parId = new Map(employes.map(m => [m.id, m]))
  return (membresIds ?? []).map(id => parId.get(id)).find(m => m?.type_compte === 'chef_chantier') ?? null
}

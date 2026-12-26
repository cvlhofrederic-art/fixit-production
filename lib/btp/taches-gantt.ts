// Tâches du Planning Gantt (colonne chantiers_btp.sous_taches) : leur forme, leur statut et la saisie d'une nouvelle
// tâche, partagés par l'écran actuel (GanttSection) et celui du design final. L'application des salariés lit la même
// colonne (lib/btp/planning-obra.ts) : ne pas en changer la forme.

import { finDeTache, type LigneDevisPlanifiable, type RefLigneDevis } from '@/lib/btp/gantt-taches-devis'

/**
 * Sous-tâche du Gantt. Depuis le 28/11/2026, une nouvelle tâche correspond à une ligne d'un devis de l'obra
 * (RefLigneDevis) et porte son horaire, valable chaque jour (heureDebut, heureFin : HH:MM). Les sous-tâches d'avant
 * n'ont ni l'un ni l'autre.
 */
export interface SousTache extends RefLigneDevis {
  id: string; nom: string; chantierId: string; responsable: string
  debut: string; fin: string; avancement: number; couleur: string
  heureDebut?: string; heureFin?: string
}

/** Tâches d'une liste enregistrée ; un élément vide ou une liste abîmée ne ferme pas l'écran. */
export const tachesLisibles = (liste: unknown): SousTache[] =>
  (Array.isArray(liste) ? liste.filter((tache): tache is SousTache => typeof tache === 'object' && tache !== null) : [])

export type StatutTache = 'planifié' | 'en_cours' | 'terminé' | 'en_retard'

/** Statut d'une tâche. Avec un horaire, en retard après l'heure de fin du dernier jour (et non dès le matin de ce jour). */
export function statutDeTache(tache: Pick<SousTache, 'avancement' | 'fin' | 'heureFin'>, maintenant: Date): StatutTache {
  if (tache.avancement >= 100) return 'terminé'
  // Un avancement absent ou illisible n'est ni inférieur à 100 ni supérieur à 0 : la tâche reste « planifiée ».
  if (tache.avancement < 100 && finDeTache(tache) < maintenant) return 'en_retard'
  return tache.avancement > 0 ? 'en_cours' : 'planifié'
}

/** Saisie d'une nouvelle tâche ; `ligne` : clé de la ligne de devis choisie (LigneDevisPlanifiable.cle). */
export const TACHE_VIERGE = { chantierId: '', ligne: '', responsable: '', debut: '', fin: '', heureDebut: '08:00', heureFin: '17:00', couleur: '#3B82F6' }
export type SaisieTache = typeof TACHE_VIERGE

/** La tâche enregistrée pour une saisie : son nom est la désignation de la ligne de devis choisie. */
export function tacheDeLaSaisie(saisie: SaisieTache, ligne: LigneDevisPlanifiable): SousTache {
  return {
    id: Date.now().toString(), nom: ligne.description, chantierId: saisie.chantierId,
    responsable: saisie.responsable.trim(), debut: saisie.debut, fin: saisie.fin,
    heureDebut: saisie.heureDebut, heureFin: saisie.heureFin, avancement: 0, couleur: saisie.couleur,
    devisId: ligne.devisId, devisNumero: ligne.devisNumero, ligneId: ligne.ligneId, ligneIndex: ligne.ligneIndex,
  }
}

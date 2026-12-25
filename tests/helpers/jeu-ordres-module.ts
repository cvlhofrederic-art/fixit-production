// Jeu de données fictives des tests du cloisonnement des ordres de service du module judiciaire (décision du
// 18/12/2026) : colonnes de syndic_missions (supabase/migrations/001, 039, 055) et missions d'un même cabinet avec les
// trois cas à distinguer — demandeur_role NULL, 'coproprio', marque du module — plus une ligne marquée d'un autre cabinet.

export const MARQUE = 'administrateur_judiciaire'
export const CABINET = 'c0000000-0000-4000-8000-0000000000c1'
export const AUTRE_CABINET = '11111111-2222-4333-8444-555555555555'

export const COLONNES_SYNDIC_MISSIONS: ReadonlySet<string> = new Set([
  'id', 'cabinet_id', 'signalement_id', 'immeuble', 'artisan', 'type', 'description', 'priorite', 'statut', 'date_creation',
  'date_intervention', 'montant_devis', 'montant_facture', 'batiment', 'etage', 'num_lot', 'locataire', 'telephone_locataire',
  'acces_logement', 'demandeur_nom', 'demandeur_role', 'demandeur_email', 'est_partie_commune', 'zone_signalee',
  'canal_messages', 'demandeur_messages', 'rapport_artisan', 'travail_effectue', 'materiaux_utilises', 'problemes_constates',
  'recommandations', 'date_rapport', 'duree_intervention', 'created_at', 'updated_at', 'deleted_at', 'deleted_by', 'artisan_id',
])

export const ID_NULLE = 'a0000000-0000-4000-8000-000000000001'
export const ID_COPRO = 'a0000000-0000-4000-8000-000000000002'
export const ID_MODULE = 'a0000000-0000-4000-8000-000000000003'
export const ID_AUTRE_CABINET = 'a0000000-0000-4000-8000-000000000004'

export const DESCRIPTION_MODULE = 'OS-2026-901 — Remplacement de la minuterie du hall'

/** Copies neuves à chaque appel : les tests modifient les lignes. */
export function missionsDuJeu(): Array<Record<string, unknown>> {
  return [
    { id: ID_NULLE, cabinet_id: CABINET, immeuble: 'Résidence Les Tilleuls', artisan: 'Plomberie des Quais', type: 'Toiture', description: 'Fuite en toiture', priorite: 'normale', statut: 'en_attente', demandeur_role: null, est_partie_commune: true, zone_signalee: null, created_at: '2026-12-10T09:00:00Z' },
    { id: ID_COPRO, cabinet_id: CABINET, immeuble: 'Résidence Les Tilleuls', artisan: 'Plomberie des Quais', type: 'Serrurerie', description: 'Porte du local vélos', priorite: 'normale', statut: 'en_cours', demandeur_role: 'coproprio', est_partie_commune: true, zone_signalee: null, created_at: '2026-12-11T09:00:00Z' },
    { id: ID_MODULE, cabinet_id: CABINET, immeuble: 'Résidence Les Tilleuls', artisan: 'Plomberie des Quais', type: 'Électricité', description: DESCRIPTION_MODULE, priorite: 'urgente', statut: 'en_attente', demandeur_role: MARQUE, est_partie_commune: true, zone_signalee: 'Lot 27', created_at: '2026-12-12T09:00:00Z' },
    { id: ID_AUTRE_CABINET, cabinet_id: AUTRE_CABINET, immeuble: 'Résidence des Acacias', artisan: 'Autre prestataire', type: 'Électricité', description: 'Ordre d’un autre cabinet', priorite: 'urgente', statut: 'en_attente', demandeur_role: MARQUE, est_partie_commune: true, zone_signalee: null, created_at: '2026-12-13T09:00:00Z' },
  ]
}

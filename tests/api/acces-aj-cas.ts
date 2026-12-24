// tests/api/acces-aj-cas.ts
//
// Jeu d'essai commun aux tests des routes du module Administrateur judiciaire (agent, outils) : cabinet de la liste
// fermée de test, comptes fictifs et cas de refus de l'accès réservé au cabinet
// (lib/administrateur-judiciaire/acces-cabinet-serveur.ts). Identifiants et adresses fictifs.

import type { BaseMemoire } from './syndic-supabase-memoire'

/** Cabinet de la liste fermée de test, et ses comptes (identifiants fictifs). */
export const CAB = '00000000-0000-4000-8000-00000000000a'
export const AUTRE_CAB = '00000000-0000-4000-8000-00000000000b'
export const MEMBRE = '00000000-0000-4000-8000-0000000000c1'

export const secretsParDefaut = async (cle: string): Promise<string> =>
  cle === 'ANTHROPIC_API_KEY' ? 'cle-factice' : cle === 'AJ_CABINETS_AUTORISES' ? CAB : ''

const collaborateur = { id: MEMBRE, email: 'collaborateur@example.com', app_metadata: { role: 'syndic_gestionnaire', cabinet_id: CAB } }

/** Comptes servis : titulaire d'un cabinet de la liste, collaborateur actif de ce cabinet. */
export const comptesAutorises = [
  { id: CAB, email: 'titulaire@example.com', app_metadata: { role: 'syndic' } },
  collaborateur,
]

/** État simulé des tests de route : compte connecté et base Supabase en mémoire. */
export interface EtatAccesAJ {
  utilisateur: Record<string, unknown> | null
  base: BaseMemoire
}

/** Cas refusés en 403 : [nom du cas, mise en place sur l'état simulé]. */
export const casRefusAccesAJ = (h: EtatAccesAJ): Array<[string, () => void]> => [
  ['titulaire d’un cabinet hors liste', () => { h.utilisateur = { id: AUTRE_CAB, email: 'titulaire@example.com', app_metadata: { role: 'syndic' } } }],
  ['collaborateur retiré de l’équipe', () => {
    h.base.lignes.syndic_team_members = []
    h.utilisateur = collaborateur
  }],
  ['collaborateur désactivé', () => {
    h.base.lignes.syndic_team_members[0].is_active = false
    h.utilisateur = collaborateur
  }],
  ['super admin hors de la liste ADMIN_EMAIL', () => { h.utilisateur = { id: 'u-aj', email: 'autre@example.com', app_metadata: { role: 'super_admin' } } }],
  ['super admin en « vue en tant que syndic »', () => {
    h.utilisateur = { id: 'u-aj', email: 'admin@example.com', app_metadata: { role: 'syndic', _original_role: 'super_admin' } }
  }],
]

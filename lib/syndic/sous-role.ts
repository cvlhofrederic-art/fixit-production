// lib/syndic/sous-role.ts
//
// Sous-rôle syndic du compte connecté, lu côté serveur pour les agents IA Alfredo et Tempo.
//
// Chez Alfredo, il autorise les actions de masse (archiver, marquer indésirable : lib/syndic/alfredo-tools-policy.ts) et
// la lecture des sources financières (impayés, recouvrement, factures : lib/syndic/alfredo-data-access-policy.ts). Il
// vient donc d'app_metadata (getUserRole), que seul le serveur écrit : 'syndic' pour le titulaire du cabinet, un rôle de
// ROLES_EQUIPE_SYNDIC pour un membre d'équipe (posé à l'acceptation de son invitation, puis par PATCH /api/syndic/team).
// Jamais de user_metadata : chaque compte le réécrit lui-même (supabase.auth.updateUser), et il est vide chez un membre
// invité, que l'ancienne lecture (« ?? 'syndic' ») faisait titulaire, avec tous les droits (test d'intrusion du
// 18/12/2026, F4).
import type { User } from '@supabase/supabase-js'
import { getUserRole } from '@/lib/auth-helpers'
import type { SyndicRole } from './agent-types'
import { estRoleEquipeSyndic } from './equipe-contraintes'

/**
 * Rôle donné à un sous-rôle inconnu ou absent : le plus étroit des huit dans les politiques d'Alfredo (aucune action de
 * masse ; la plus courte liste de sources, sans finances ni fiches de copropriétaires).
 */
export const SOUS_ROLE_MOINDRE_PRIVILEGE: SyndicRole = 'syndic_technicien'

export function sousRoleSyndic(user: User): SyndicRole {
  const role = getUserRole(user)
  // super_admin : resolveCabinetId lui donne son propre cabinet (son id), dont il est le titulaire.
  if (role === 'syndic' || role === 'super_admin') return 'syndic'
  if (estRoleEquipeSyndic(role)) return role
  return SOUS_ROLE_MOINDRE_PRIVILEGE
}

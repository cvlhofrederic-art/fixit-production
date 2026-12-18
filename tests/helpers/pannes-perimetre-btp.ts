// tests/helpers/pannes-perimetre-btp.ts — les deux pannes PostgREST qui rendent illisible le périmètre d'un compte
// invité d'une société BTP (28/11/2026), pour les bancs des routes qui doivent alors répondre 503
// `perimetre_illisible` (à réessayer) au lieu d'un refus définitif ou des droits par défaut du rôle :
//   - la ligne d'équipe du compte, lue par resolveCompanyId puis relue par lirePerimetreBtp ;
//   - les dérogations de droits fixées par le gérant (pro_role_permissions).
// À utiliser avec le faux client de faux-supabase-btp.ts.

import { afterEach, beforeEach, vi, type MockInstance } from 'vitest'
import type { FauxBase } from './faux-supabase-btp'

export const DELAI_DEPASSE = { code: '57014', message: 'canceling statement due to statement timeout' }

/**
 * Cas pour `it.each` : [libellé, programmation de la panne]. La base est relue au moment du cas, car chaque banc la
 * recrée avant chaque test. Sur pro_team_members, seules les lectures filtrées par user_id échouent (resolveCompanyId
 * et sa relecture) : les autres lectures de la table passent.
 */
export function pannesDuPerimetre(base: () => FauxBase): Array<[string, () => void]> {
  return [
    ['ligne d’équipe illisible', () => {
      base().erreurs.push({ table: 'pro_team_members', operation: 'select', erreur: DELAI_DEPASSE, siFiltre: 'user_id' })
    }],
    ['dérogations du gérant illisibles', () => {
      base().erreurs.push({ table: 'pro_role_permissions', operation: 'select', erreur: DELAI_DEPASSE })
    }],
  ]
}

/** resolveCompanyId trace son échec par console.error : rendu muet pour les cas du `describe` qui l'appelle. */
export function consoleErreurMuette(): void {
  let espion: MockInstance<typeof console.error> | undefined
  beforeEach(() => { espion = vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { espion?.mockRestore() })
}

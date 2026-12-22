// tests/lib/syndic/sous-role.test.ts
//
// Test d'intrusion du 18/12/2026, F4 : le sous-rôle syndic des agents Alfredo et Tempo vient d'app_metadata, que seul
// le serveur écrit, jamais de user_metadata, que chaque compte réécrit lui-même (supabase.auth.updateUser). Avant le
// correctif, un user_metadata.role forgé (« syndic_admin ») ou absent (cas des membres invités, lu « syndic ») ouvrait
// les actions de masse d'Alfredo et ses sources financières.

import { describe, it, expect } from 'vitest'
import type { User } from '@supabase/supabase-js'
import { sousRoleSyndic, SOUS_ROLE_MOINDRE_PRIVILEGE } from '@/lib/syndic/sous-role'
import { ROLES_EQUIPE_SYNDIC } from '@/lib/syndic/equipe-contraintes'
import { canInvokeAlfredoTool } from '@/lib/syndic/alfredo-tools-policy'
import { canAccessSource, ALFREDO_DATA_ACCESS_POLICY, type AlfredoDataSource } from '@/lib/syndic/alfredo-data-access-policy'

const CABINET = '0b9a8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d'

function compte(app: Record<string, unknown>, userMeta: Record<string, unknown> = {}): User {
  return {
    id: '7a2d3c9f-4b5e-4f60-9b1c-2d3e4f5a6b7c',
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    app_metadata: app,
    user_metadata: userMeta,
  } as unknown as User
}

describe('sousRoleSyndic — un user_metadata.role forgé ne donne plus de droits', () => {
  it('technicien qui s’est donné syndic_admin dans user_metadata : reste syndic_tech, sans action de masse', () => {
    const role = sousRoleSyndic(compte({ role: 'syndic_tech', cabinet_id: CABINET }, { role: 'syndic_admin' }))
    expect(role).toBe('syndic_tech')
    expect(canInvokeAlfredoTool(role, 'bulk_archive')).toBe(false)
    expect(canInvokeAlfredoTool(role, 'bulk_mark_spam')).toBe(false)
  })

  it('membre invité sans rôle dans user_metadata (lu « syndic » avant le correctif) : son sous-rôle', () => {
    const role = sousRoleSyndic(compte({ role: 'syndic_comptable', cabinet_id: CABINET }, { full_name: 'Compta Test' }))
    expect(role).toBe('syndic_comptable')
    expect(canInvokeAlfredoTool(role, 'bulk_archive')).toBe(false)
  })

  it('« syndic » forgé dans user_metadata par un technicien de terrain : sans effet', () => {
    const role = sousRoleSyndic(compte({ role: 'syndic_technicien', cabinet_id: CABINET }, { role: 'syndic' }))
    expect(role).toBe('syndic_technicien')
    expect(canAccessSource(role, 'syndic_impayes')).toBe(false)
  })
})

describe('sousRoleSyndic — le titulaire et les membres légitimes gardent leurs droits', () => {
  it('titulaire du cabinet (app_metadata syndic) : tous ses droits, quel que soit user_metadata', () => {
    const role = sousRoleSyndic(compte({ role: 'syndic' }, { role: 'syndic_technicien' }))
    expect(role).toBe('syndic')
    expect(canInvokeAlfredoTool(role, 'bulk_archive')).toBe(true)
    expect(canAccessSource(role, 'syndic_impayes')).toBe(true)
  })

  it.each([...ROLES_EQUIPE_SYNDIC])('membre « %s » : le sous-rôle posé par le serveur', (roleEquipe) => {
    expect(sousRoleSyndic(compte({ role: roleEquipe, cabinet_id: CABINET }, { role: 'syndic' }))).toBe(roleEquipe)
  })

  it('secrétaire : garde ses actions de masse ; comptable : garde ses sources financières', () => {
    const secretaire = sousRoleSyndic(compte({ role: 'syndic_secretaire', cabinet_id: CABINET }))
    expect(canInvokeAlfredoTool(secretaire, 'bulk_archive')).toBe(true)
    const comptable = sousRoleSyndic(compte({ role: 'syndic_comptable', cabinet_id: CABINET }))
    expect(canAccessSource(comptable, 'syndic_impayes')).toBe(true)
    expect(canAccessSource(comptable, 'syndic_recouvrement')).toBe(true)
  })

  it('super_admin : titulaire de son propre cabinet, comme pour resolveCabinetId', () => {
    expect(sousRoleSyndic(compte({ role: 'super_admin' }))).toBe('syndic')
  })

  it('« vue en tant que » d’un super_admin : le rôle prêté, écrit dans app_metadata par le serveur', () => {
    const vue = compte({ role: 'syndic_secretaire', _admin_override: true, _original_role: 'super_admin' })
    expect(sousRoleSyndic(vue)).toBe('syndic_secretaire')
  })
})

describe('sousRoleSyndic — rôle inconnu ou absent : moindre privilège', () => {
  const CAS: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
    ['sous-rôle syndic inconnu', { role: 'syndic_stagiaire' }, {}],
    ['app_metadata sans rôle, « syndic » dans user_metadata', {}, { role: 'syndic' }],
    ['app_metadata sans rôle, « syndic_admin » dans user_metadata', {}, { role: 'syndic_admin' }],
    ['rôle d’un autre espace', { role: 'artisan' }, {}],
    ['rôle qui n’est pas une chaîne', { role: 42 }, {}],
  ]

  it.each(CAS)('%s → moindre privilège', (_cas, app, userMeta) => {
    expect(sousRoleSyndic(compte(app, userMeta))).toBe(SOUS_ROLE_MOINDRE_PRIVILEGE)
  })

  it('le moindre privilège : aucune action de masse ; ni finances, ni fiches de copropriétaires, ni e-mails dans ses sources', () => {
    for (const action of ['bulk_archive', 'bulk_mark_spam', 'bulk_flag_priority'] as const) {
      expect(canInvokeAlfredoTool(SOUS_ROLE_MOINDRE_PRIVILEGE, action)).toBe(false)
    }
    const sensibles: AlfredoDataSource[] = [
      'syndic_impayes', 'syndic_recouvrement', 'syndic_appels_charges', 'syndic_factures', 'syndic_devis',
      'coproprios', 'syndic_emails_analysed', 'syndic_messages', 'syndic_documents',
    ]
    for (const source of sensibles) {
      expect(canAccessSource(SOUS_ROLE_MOINDRE_PRIVILEGE, source)).toBe(false)
    }
    // La plus courte liste de sources des huit sous-rôles.
    const { policy } = ALFREDO_DATA_ACCESS_POLICY
    for (const sources of Object.values(policy)) {
      expect(policy[SOUS_ROLE_MOINDRE_PRIVILEGE].length).toBeLessThanOrEqual(sources.length)
    }
  })
})

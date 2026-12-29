import { describe, it, expect } from 'vitest'
import { existsSync } from 'fs'
import { join } from 'path'
import {
  DOSSIER_MIGRATIONS,
  casRetraitSeul,
  echapperRegex,
  fichiersMigrations,
  instructionsPolicies,
  lireMigrationSansCommentaires,
} from '../helpers/migrations-retrait-policies'

// Migration 20261104_rls_policies_roles_serveur.sql : retrait de policies RLS dont la condition
// reposait sur une donnée modifiable par l'utilisateur (raw_user_meta_data), sur une table qu'il
// ne peut pas lire (auth.users), ou laissait des colonnes libres (syndic_team_members).

const FICHIER = '20261104_rls_policies_roles_serveur.sql'
const lireSql = () => (existsSync(join(DOSSIER_MIGRATIONS, FICHIER)) ? lireMigrationSansCommentaires(FICHIER) : '')

const POLICIES_RETIREES: ReadonlyArray<{ table: string; policy: string }> = [
  { table: 'syndic_team_members', policy: 'syndic_team_members_member_update_self' },
  { table: 'ref_taux', policy: 'ref_taux_admin_write' },
  { table: 'ref_taux', policy: 'ref_taux_admin_update' },
  { table: 'ref_taux', policy: 'ref_taux_admin_delete' },
  { table: 'ref_taux_audit', policy: 'ref_taux_audit_admin' },
  { table: 'audit_logs', policy: 'audit_logs_super_admin_read' },
  { table: 'documents_audit_log', policy: 'documents_audit_log_super_admin' },
]

// Policies conservées : lecture de ses propres données, accès du cabinet, service role.
const POLICIES_CONSERVEES = [
  'syndic_team_members_cabinet_full_access',
  'syndic_team_members_member_select',
  'ref_taux_read',
  'audit_logs_service_role_all',
  'documents_audit_log_service',
  'documents_audit_log_owner_read',
]

describe(`Migration ${FICHIER}`, () => {
  it('existe', () => {
    expect(existsSync(join(DOSSIER_MIGRATIONS, FICHIER))).toBe(true)
  })

  it.each(POLICIES_RETIREES)('retire $policy sur public.$table (DROP POLICY IF EXISTS)', ({ table, policy }) => {
    const motif = new RegExp(
      `DROP\\s+POLICY\\s+IF\\s+EXISTS\\s+"${echapperRegex(policy)}"\\s+ON\\s+public\\.${echapperRegex(table)}\\s*;`,
      'i',
    )
    expect(lireSql()).toMatch(motif)
  })

  casRetraitSeul(lireSql, POLICIES_CONSERVEES)
})

describe('Base reconstruite depuis le dépôt', () => {
  const instructions = instructionsPolicies()

  it.each(POLICIES_RETIREES)('$policy : la dernière instruction qui la vise est le DROP de cette migration', ({ table, policy }) => {
    const visees = instructions.filter((i) => i.cle === `${table}.${policy}`)
    expect(visees.at(-1)).toMatchObject({ fichier: FICHIER, verbe: 'DROP' })
  })

  it('aucune policy ne teste raw_user_meta_data après cette migration', () => {
    // Les policies retirées ici sont les seules du dépôt à lire raw_user_meta_data : une
    // migration plus récente ne doit pas en réintroduire (fonctions et triggers non visés).
    const suivantes = fichiersMigrations().filter((f) => f > FICHIER)
    for (const fichier of suivantes) {
      expect(lireMigrationSansCommentaires(fichier), fichier).not.toMatch(/\b(CREATE|ALTER)\s+POLICY\b[^;]*raw_user_meta_data/i)
    }
  })
})

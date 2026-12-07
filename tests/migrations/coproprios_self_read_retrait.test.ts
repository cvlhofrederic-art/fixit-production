import { describe, it, expect } from 'vitest'
import { existsSync } from 'fs'
import { join } from 'path'
import {
  DOSSIER_MIGRATIONS,
  casRetraitSeul,
  instructionsPolicies,
  lireMigrationSansCommentaires,
} from '../helpers/migrations-retrait-policies'

// Migration 20261207_syndic_coproprios_self_read_retrait.sql : retrait de la policy
// coproprios_self_read, dont la condition lit auth.users (non lisible par le rôle authenticated).
// Suite de 20261104_rls_policies_roles_serveur.sql (même motif pour audit_logs et documents_audit_log).

const FICHIER = '20261207_syndic_coproprios_self_read_retrait.sql'
const lireSql = () => (existsSync(join(DOSSIER_MIGRATIONS, FICHIER)) ? lireMigrationSansCommentaires(FICHIER) : '')

describe(`Migration ${FICHIER}`, () => {
  it('existe', () => {
    expect(existsSync(join(DOSSIER_MIGRATIONS, FICHIER))).toBe(true)
  })

  it('retire coproprios_self_read sur public.syndic_coproprios (DROP POLICY IF EXISTS)', () => {
    expect(lireSql()).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS\s+"coproprios_self_read"\s+ON\s+public\.syndic_coproprios\s*;/i)
  })

  // Policies de syndic_coproprios conservées : accès du cabinet et de son équipe.
  casRetraitSeul(lireSql, ['coproprios_owner_all', 'coproprios_team_select', 'coproprios_team_update'])
})

describe('Base reconstruite depuis le dépôt', () => {
  const instructions = instructionsPolicies()

  it('la dernière instruction qui vise coproprios_self_read est le DROP de cette migration', () => {
    const visees = instructions.filter((i) => i.cle === 'syndic_coproprios.coproprios_self_read')
    expect(visees.at(-1)).toMatchObject({ fichier: FICHIER, verbe: 'DROP' })
  })

  it('aucune policy encore définie ne lit auth.users', () => {
    // État final de chaque policy = sa dernière instruction. Une policy est évaluée avec les droits
    // de l'utilisateur qui interroge la table : une condition sur auth.users ne peut pas servir au
    // rôle authenticated. Lire l'identité par auth.uid() ou auth.jwt(), ou passer par le serveur.
    const derniere = new Map<string, (typeof instructions)[number]>()
    for (const i of instructions) derniere.set(i.cle, i)
    const fautives = [...derniere.entries()]
      .filter(([, i]) => i.verbe !== 'DROP' && /auth\.users/i.test(i.texte))
      .map(([cle, i]) => `${cle} (${i.fichier})`)
    expect(fautives).toEqual([])
  })
})

import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import {
  DOSSIER_MIGRATIONS,
  casRetraitSeul,
  instructionsPolicies,
  lireMigrationSansCommentaires,
} from '../helpers/migrations-retrait-policies'

// Migration 20261219_syndic_signalements_sync_jobs_retrait.sql : retrait de deux politiques ouvertes à tous, relevées
// par la lecture de contrôle de la production du 19/12/2026 (N1 : insertion libre dans syndic_signalements ; N2 :
// lecture libre de sync_jobs). Les routes API passent par la clé service et ne dépendent pas de ces politiques.

const FICHIER = '20261219_syndic_signalements_sync_jobs_retrait.sql'
const lireSql = () => (existsSync(join(DOSSIER_MIGRATIONS, FICHIER)) ? lireMigrationSansCommentaires(FICHIER) : '')

describe(`Migration ${FICHIER}`, () => {
  it('existe', () => {
    expect(existsSync(join(DOSSIER_MIGRATIONS, FICHIER))).toBe(true)
  })

  it('retire syndic_signalements_insert sur public.syndic_signalements (DROP POLICY IF EXISTS)', () => {
    expect(lireSql()).toMatch(
      /DROP\s+POLICY\s+IF\s+EXISTS\s+"syndic_signalements_insert"\s+ON\s+public\.syndic_signalements\s*;/i,
    )
  })

  it('retire sync_jobs_read sur public.sync_jobs (DROP POLICY IF EXISTS)', () => {
    expect(lireSql()).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS\s+"sync_jobs_read"\s+ON\s+public\.sync_jobs\s*;/i)
  })

  // Politiques conservées : accès du cabinet et de son équipe aux signalements, écriture du service sur sync_jobs.
  casRetraitSeul(lireSql, [
    'syndic_signalements_read',
    'syndic_signalements_update',
    'syndic_signalements_delete',
    'sync_jobs_write',
  ])
})

describe('Base reconstruite depuis le dépôt', () => {
  const instructions = instructionsPolicies()

  it.each(['syndic_signalements.syndic_signalements_insert', 'sync_jobs.sync_jobs_read'])(
    'la dernière instruction qui vise %s est le DROP de cette migration',
    (cle) => {
      expect(instructions.filter((i) => i.cle === cle).at(-1)).toMatchObject({ fichier: FICHIER, verbe: 'DROP' })
    },
  )
})

describe('Aucun code navigateur ne dépend des politiques retirées', () => {
  // Les pages et composants s'exécutent avec la clé publique : une lecture ou une écriture directe de ces tables y
  // échouerait désormais. Les routes app/api et les modules serveur passent par la clé service.
  const racine = process.cwd()
  const fichiersNavigateur = ['app', 'components', 'hooks']
    .flatMap((dossier) =>
      existsSync(join(racine, dossier))
        ? (readdirSync(join(racine, dossier), { recursive: true }) as string[]).map((f) => join(dossier, f))
        : [],
    )
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith('app/api/'))

  it('a trouvé les fichiers à examiner', () => {
    expect(fichiersNavigateur.length).toBeGreaterThan(100)
  })

  it.each(['syndic_signalements', 'sync_jobs'])('aucun fichier hors app/api ne lit ni n’écrit %s', (table) => {
    const motif = new RegExp(`\\.from\\(\\s*['"\`]${table}['"\`]`)
    const fautifs = fichiersNavigateur.filter((f) => motif.test(readFileSync(join(racine, f), 'utf-8')))
    expect(fautifs).toEqual([])
  })
})

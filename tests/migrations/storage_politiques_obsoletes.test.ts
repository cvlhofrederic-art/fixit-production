import { describe, it, expect } from 'vitest'
import { existsSync } from 'fs'
import { join } from 'path'
import {
  DOSSIER_MIGRATIONS,
  casRetraitSeul,
  instructionsPolicies,
  lireMigrationSansCommentaires,
} from '../helpers/migrations-retrait-policies'

// Migration 20261219_storage_politiques_obsoletes.sql : retrait de deux règles de stockage trop larges relevées par le
// test d'intrusion simulé du 18/12/2026 (F3 : lecture de tout le seau des pièces KYC ; F8 : suppression de toute photo
// d'artisan par n'importe quel compte connecté).

const FICHIER = '20261219_storage_politiques_obsoletes.sql'
const lireSql = () => (existsSync(join(DOSSIER_MIGRATIONS, FICHIER)) ? lireMigrationSansCommentaires(FICHIER) : '')

describe(`Migration ${FICHIER}`, () => {
  it('existe', () => {
    expect(existsSync(join(DOSSIER_MIGRATIONS, FICHIER))).toBe(true)
  })

  it('retire « Public read artisan-documents » sur storage.objects (DROP POLICY IF EXISTS)', () => {
    expect(lireSql()).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS\s+"Public read artisan-documents"\s+ON\s+storage\.objects\s*;/i)
  })

  it('retire artisan_photos_delete sur storage.objects (DROP POLICY IF EXISTS)', () => {
    expect(lireSql()).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS\s+"artisan_photos_delete"\s+ON\s+storage\.objects\s*;/i)
  })

  // Règles conservées : accès du propriétaire à ses pièces et à ses photos, lecture publique des photos.
  casRetraitSeul(lireSql, [
    'artisan_docs_select',
    'artisan_docs_insert',
    'artisan_docs_delete',
    'artisan_documents_owner_select',
    'artisan_documents_owner_insert',
    'artisan_documents_owner_delete',
    'artisan_photos_select',
    'artisan_photos_insert',
    'artisan_photos_public_read',
    'artisan_photos_owner_insert',
    'artisan_photos_owner_delete',
  ])
})

describe('Base reconstruite depuis le dépôt', () => {
  const instructions = instructionsPolicies()
  // La clé des instructions vise la table après un éventuel « public. » : sur storage.objects, elle commence par
  // « storage. ».
  const sur = (policy: string) => instructions.filter((i) => i.cle === `storage.${policy.toLowerCase()}`)

  it('la dernière instruction qui vise artisan_photos_delete sur storage.objects est le DROP de cette migration', () => {
    expect(sur('artisan_photos_delete').at(-1)).toMatchObject({ fichier: FICHIER, verbe: 'DROP' })
  })

  it('la dernière instruction qui vise « Public read artisan-documents » est le DROP de cette migration', () => {
    expect(sur('Public read artisan-documents').at(-1)).toMatchObject({ fichier: FICHIER, verbe: 'DROP' })
  })

  it('la règle de suppression du propriétaire (044) reste définie', () => {
    expect(sur('artisan_photos_owner_delete').at(-1)?.verbe).toBe('CREATE')
  })
})

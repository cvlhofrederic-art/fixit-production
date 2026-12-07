// @vitest-environment node
// tests/migrations/signalements_qr_cloture.test.ts
//
// Relecture du TEXTE de la migration 20261207_signalements_qr_cloture.sql (décision du 07/12/2026 : e-mail de clôture
// au déclarant, commentaire du gestionnaire) :
//   - additive et rejouable : trois colonnes nullables sans valeur par défaut (ADD COLUMN IF NOT EXISTS), contraintes
//     nommées créées seulement si elles manquent, en NOT VALID puis VALIDATE ;
//   - rien d'autre : ni DROP, ni trigger, ni fonction, ni politique, ni droit, ni écriture de données ;
//   - une seule transaction, délai de verrou borné ;
//   - bornes identiques à celles du code (commentaire : COMMENTAIRE_CLOTURE_MAX_QR) ;
//   - elle passe après le renommage 20261126b (garde de tests/migrations/vitfixsignal_renommage.test.ts) et ne figure pas
//     dans MIGRATIONS_SIGNALEMENTS_QR (chaîne relue par cette garde).
// Son exécution sur un vrai PostgreSQL : tests/migrations/signalements_qr_cloture.execution.test.ts.

import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COLONNES_CLOTURE_QR, COMMENTAIRE_CLOTURE_MAX_QR, MIGRATION_CLOTURE_QR } from '@/lib/vitfixsignal/cloture'
import { MIGRATIONS_SIGNALEMENTS_QR, lireMigrationQr } from '../helpers/pglite-signalements'

const FICHIER = '20261207_signalements_qr_cloture.sql'
const sql = lireMigrationQr(FICHIER)
/** Le SQL sans ses commentaires « -- … » (aucune chaîne de cette migration ne contient « -- »). */
const code = sql.split('\n').map((ligne) => ligne.replace(/--.*$/, '')).join('\n')

describe(`migration ${FICHIER} : place`, () => {
  it('nommée par le code, datée après le renommage, hors de la chaîne relue par sa garde', () => {
    expect(MIGRATION_CLOTURE_QR).toBe(`supabase/migrations/${FICHIER}`)
    const fichiers = readdirSync(join(process.cwd(), 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort((a, b) => (a < b ? -1 : 1))
    expect(fichiers).toContain(FICHIER)
    expect(FICHIER > '20261126b_vitfixsignal_renommage.sql').toBe(true)
    expect(MIGRATIONS_SIGNALEMENTS_QR as readonly string[]).not.toContain(FICHIER)
    // Aucune migration du produit ne la suit encore : elle s'applique en dernier.
    expect(fichiers.filter((f) => /signalements_qr|vitfixsignal/.test(f)).at(-1)).toBe(FICHIER)
  })
})

describe(`migration ${FICHIER} : forme`, () => {
  it('une seule transaction, délai de verrou borné, PostgREST prévenu à la fin', () => {
    expect(code).toMatch(/^\s*BEGIN;\s*SET LOCAL lock_timeout = '5s';/)
    expect(code.match(/^\s*(BEGIN|COMMIT|ROLLBACK);/gim)?.map((o) => o.trim())).toEqual(['BEGIN;', 'COMMIT;'])
    expect(code).toMatch(/COMMIT;\s*NOTIFY pgrst, 'reload schema';\s*$/)
  })

  it('trois colonnes, nullables, sans valeur par défaut, seulement si elles manquent', () => {
    expect(COLONNES_CLOTURE_QR).toEqual(['cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'])
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_commentaire TEXT;/)
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_email_envoye_le TIMESTAMPTZ;/)
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_email_erreur TEXT;/)
    expect(code.match(/ADD COLUMN/g)).toHaveLength(3)
    expect(code).not.toMatch(/ADD COLUMN IF NOT EXISTS \w+ \w+ (NOT NULL|DEFAULT)/)
  })

  it.each([
    ['signalements_qr_cloture_commentaire_longueur', /CHECK \(cloture_commentaire IS NULL OR char_length\(cloture_commentaire\) BETWEEN 1 AND 1000\) NOT VALID/],
    ['signalements_qr_cloture_email_erreur_longueur', /CHECK \(cloture_email_erreur IS NULL OR char_length\(cloture_email_erreur\) BETWEEN 1 AND 500\) NOT VALID/],
    ['signalements_qr_cloture_email_etat', /CHECK \(cloture_email_envoye_le IS NULL OR cloture_email_erreur IS NULL\) NOT VALID/],
  ])('contrainte %s : créée seulement si absente de pg_constraint, NOT VALID puis VALIDATE', (nom, definition) => {
    expect(code).toMatch(new RegExp(String.raw`conname = '${nom}'\s+AND conrelid = 'signalements_qr'::regclass`))
    expect(code).toMatch(new RegExp(String.raw`ADD CONSTRAINT ${nom}\s`))
    expect(code).toMatch(definition)
    expect(code).toMatch(new RegExp(`ALTER TABLE signalements_qr VALIDATE CONSTRAINT ${nom};`))
    expect(code.indexOf(`ADD CONSTRAINT ${nom}`)).toBeLessThan(code.indexOf(`VALIDATE CONSTRAINT ${nom}`))
  })

  it('borne du commentaire : celle du code', () => {
    expect(COMMENTAIRE_CLOTURE_MAX_QR).toBe(1000)
    expect(code).toContain(`BETWEEN 1 AND ${COMMENTAIRE_CLOTURE_MAX_QR})`)
  })

  it('rien d’autre : ni suppression, ni trigger, ni fonction, ni politique, ni droit, ni écriture de données', () => {
    expect(code).not.toMatch(/\bDROP\b/i)
    expect(code).not.toMatch(/\bTRIGGER\b/i)
    expect(code).not.toMatch(/\bFUNCTION\b/i)
    expect(code).not.toMatch(/\b(POLICY|GRANT|REVOKE|ROW LEVEL SECURITY)\b/i)
    expect(code).not.toMatch(/\b(INSERT|DELETE|TRUNCATE)\b/i)
    expect(code).not.toMatch(/\bUPDATE\b/i)
    // Une seule table touchée.
    expect([...code.matchAll(/ALTER TABLE (\w+)/g)].map((m) => m[1]).filter((t) => t !== 'signalements_qr')).toEqual([])
  })

  it('chaque colonne est commentée, sans le nom du produit (la garde du renommage ne relit pas cette migration)', () => {
    for (const colonne of COLONNES_CLOTURE_QR) expect(code).toMatch(new RegExp(String.raw`COMMENT ON COLUMN signalements_qr\.${colonne} IS '`))
    const commentaires = code.split('\n').filter((ligne) => ligne.startsWith('COMMENT ON '))
    expect(commentaires).toHaveLength(3)
    expect(commentaires.join('\n')).not.toMatch(/Vitfix Signal|vitfixsignal|aj[ _-]?signal/i)
  })

  it('en-tête : application sur demande explicite seulement, rejouable, repli du code, contrôle et retour arrière nommés', () => {
    const entete = sql.split('\nBEGIN;')[0]
    expect(entete).toMatch(/SEULEMENT sur demande explicite/)
    expect(entete).toMatch(/rejouable/)
    expect(entete).toMatch(/42703 \/ PGRST204/)
    expect(entete).toContain('tests/migrations/signalements_qr_cloture.execution.test.ts')
    expect(entete).toContain('docs/rollback-procedures.md')
  })

  it('aucune donnée réelle dans le fichier', () => {
    expect(sql).not.toMatch(/@(?!exemple\.test)[a-z0-9-]+\.[a-z]{2,}/i)
  })
})

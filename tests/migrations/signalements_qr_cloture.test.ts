// @vitest-environment node
// tests/migrations/signalements_qr_cloture.test.ts
//
// Relecture du TEXTE de la migration 20261207_signalements_qr_cloture.sql (décision du 07/12/2026 : e-mail de clôture
// au déclarant, commentaire du gestionnaire, conservation de 12 mois) :
//   - additive et rejouable : quatre colonnes nullables sans valeur par défaut (ADD COLUMN IF NOT EXISTS), contraintes
//     nommées créées seulement si elles manquent, en NOT VALID puis VALIDATE, CREATE OR REPLACE FUNCTION ;
//   - une seule fonction, la purge (signalements_qr_cloture_purger) : elle n'efface que le commentaire et la raison
//     d'échec, 12 mois après cloture_le ; ouverte à service_role seul ;
//   - rien d'autre : ni DROP, ni trigger, ni politique, ni suppression de ligne, ni autre droit ;
//   - ni BEGIN ni COMMIT dans le fichier (l'outil qui l'applique ouvre la transaction), délai de verrou borné ;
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
    // Deux migrations du produit la suivent, toutes deux sans lien avec celle-ci (ordre d'application indifférent) : celle du
    // constat dégât des eaux, qui ne touche que la table des cabinets (signalements_qr_cabinets), et celle des liens du
    // constat et des réglages de l'outil (table signalements_qr_constat_liens, colonnes du cabinet).
    expect(fichiers.filter((f) => /signalements_qr|vitfixsignal/.test(f) && f > FICHIER)).toEqual([
      '20261207d_signalements_qr_constat_dde.sql', '20261209_signalements_qr_constat_liens.sql',
    ])
  })
})

describe(`migration ${FICHIER} : forme`, () => {
  it('ni BEGIN ni COMMIT dans le fichier, délai de verrou borné en première instruction, PostgREST prévenu à la fin', () => {
    // L'outil qui applique la migration ouvre la transaction : un COMMIT du fichier la fermerait avant son heure.
    expect(code).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION|END)\s*;/im)
    expect(code).toMatch(/^\s*SET LOCAL lock_timeout = '5s';/)
    expect(code).toMatch(/NOTIFY pgrst, 'reload schema';\s*$/)
  })

  it('quatre colonnes, nullables, sans valeur par défaut, seulement si elles manquent', () => {
    expect(COLONNES_CLOTURE_QR).toEqual(['cloture_le', 'cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'])
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_le TIMESTAMPTZ;/)
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_commentaire TEXT;/)
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_email_envoye_le TIMESTAMPTZ;/)
    expect(code).toMatch(/ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_email_erreur TEXT;/)
    expect(code.match(/ADD COLUMN/g)).toHaveLength(4)
    expect(code).not.toMatch(/ADD COLUMN IF NOT EXISTS \w+ \w+ (NOT NULL|DEFAULT)/)
  })

  it.each([
    ['signalements_qr_cloture_commentaire_longueur', /CHECK \(cloture_commentaire IS NULL OR char_length\(cloture_commentaire\) BETWEEN 1 AND 1000\) NOT VALID/],
    ['signalements_qr_cloture_email_erreur_longueur', /CHECK \(cloture_email_erreur IS NULL OR char_length\(cloture_email_erreur\) BETWEEN 1 AND 500\) NOT VALID/],
    ['signalements_qr_cloture_email_etat', /CHECK \(cloture_email_envoye_le IS NULL OR cloture_email_erreur IS NULL\) NOT VALID/],
    ['signalements_qr_cloture_datee', /CHECK \(cloture_le IS NOT NULL\s+OR \(cloture_commentaire IS NULL AND cloture_email_envoye_le IS NULL AND cloture_email_erreur IS NULL\)\) NOT VALID/],
  ])('contrainte %s : créée seulement si absente de pg_constraint, NOT VALID puis VALIDATE', (nom, definition) => {
    expect(code).toMatch(new RegExp(String.raw`conname = '${nom}'\s+AND conrelid = 'signalements_qr'::regclass`))
    expect(code).toMatch(new RegExp(String.raw`ADD CONSTRAINT ${nom}\s`))
    expect(code).toMatch(definition)
    expect(code).toMatch(new RegExp(`ALTER TABLE signalements_qr VALIDATE CONSTRAINT ${nom};`))
    expect(code.indexOf(`ADD CONSTRAINT ${nom}`)).toBeLessThan(code.indexOf(`VALIDATE CONSTRAINT ${nom}`))
  })

  it('index partiel de la purge sur cloture_le, créé seulement s’il manque', () => {
    expect(code.replace(/\s+/g, ' ')).toContain(
      'CREATE INDEX IF NOT EXISTS idx_signalements_qr_cloture_le ON signalements_qr (cloture_le) WHERE cloture_le IS NOT NULL;')
    expect(code.match(/\bINDEX\b/gi)).toHaveLength(1)
    expect(code).not.toMatch(/CONCURRENTLY/i)
  })

  it('borne du commentaire : celle du code', () => {
    expect(COMMENTAIRE_CLOTURE_MAX_QR).toBe(1000)
    expect(code).toContain(`BETWEEN 1 AND ${COMMENTAIRE_CLOTURE_MAX_QR})`)
  })

  it('conservation : une seule fonction, qui efface le commentaire et la raison d’échec 12 mois après la clôture, rien d’autre', () => {
    const fonctions = [...code.matchAll(/CREATE OR REPLACE FUNCTION (\w+)\(\) RETURNS (\w+)\s+LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS \$fn\$([\s\S]*?)\$fn\$;/g)]
    expect(fonctions.map((m) => [m[1], m[2]])).toEqual([['signalements_qr_cloture_purger', 'bigint']])
    expect(code.match(/\bFUNCTION\b/gi)).toHaveLength(3) // sa création, et ses deux lignes de droits
    const corps = fonctions[0][3].replace(/\s+/g, ' ')
    expect(corps).toContain(
      "UPDATE signalements_qr SET cloture_commentaire = NULL, cloture_email_erreur = NULL WHERE cloture_le < now() - interval '12 months' " +
      'AND (cloture_commentaire IS NOT NULL OR cloture_email_erreur IS NOT NULL);')
    expect(corps).toContain('GET DIAGNOSTICS v_n = ROW_COUNT; RETURN v_n;')
    // Seule écriture de données du fichier : cet UPDATE, dans la fonction ; aucune ligne supprimée ni créée.
    expect(code.match(/\bUPDATE\b/gi)).toHaveLength(1)
    expect(code).not.toMatch(/\b(INSERT|DELETE|TRUNCATE)\b/i)
    expect(code).not.toMatch(/SECURITY DEFINER/i)
  })

  it('droits de la purge : retirée à PUBLIC, anon et authenticated, ouverte à service_role seul', () => {
    expect(code).toMatch(/REVOKE EXECUTE ON FUNCTION signalements_qr_cloture_purger\(\) FROM PUBLIC, anon, authenticated;/)
    expect(code).toMatch(/GRANT\s+EXECUTE ON FUNCTION signalements_qr_cloture_purger\(\) TO service_role;/)
    expect(code.match(/\b(GRANT|REVOKE)\b/gi)).toHaveLength(2)
  })

  it('rien d’autre : ni suppression, ni trigger, ni politique, une seule table', () => {
    expect(code).not.toMatch(/\bDROP\b/i)
    expect(code).not.toMatch(/\bTRIGGER\b/i)
    expect(code).not.toMatch(/\b(POLICY|ROW LEVEL SECURITY)\b/i)
    expect([...code.matchAll(/ALTER TABLE (\w+)/g)].map((m) => m[1]).filter((t) => t !== 'signalements_qr')).toEqual([])
  })

  it('chaque colonne est commentée, sans le nom du produit (la garde du renommage ne relit pas cette migration)', () => {
    for (const colonne of COLONNES_CLOTURE_QR) expect(code).toMatch(new RegExp(String.raw`COMMENT ON COLUMN signalements_qr\.${colonne} IS '`))
    const commentaires = code.split('\n').filter((ligne) => ligne.startsWith('COMMENT ON '))
    expect(commentaires).toHaveLength(4)
    expect(commentaires.join('\n')).not.toMatch(/Vitfix Signal|vitfixsignal|aj[ _-]?signal/i)
  })

  it('en-tête : application sur demande explicite seulement, rejouable, replis du code, contrôle et retour arrière nommés', () => {
    const entete = sql.split('\nSET LOCAL')[0]
    expect(entete).toMatch(/PGRST202/)
    expect(entete).toMatch(/12 mois après la clôture/)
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

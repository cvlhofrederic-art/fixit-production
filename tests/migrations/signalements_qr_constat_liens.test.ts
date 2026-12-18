// @vitest-environment node
// tests/migrations/signalements_qr_constat_liens.test.ts
//
// Relecture du TEXTE de la migration 20261209_signalements_qr_constat_liens.sql (Vitfix Signal, constat amiable dégât
// des eaux, conception validée le 09/12/2026 : lien d'invitation de l'autre partie, couleurs du cabinet) :
//   - additive et rejouable : CREATE TABLE / INDEX / UNIQUE INDEX IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, contrainte de la table des
//     cabinets créée seulement si absente de pg_constraint, en NOT VALID puis VALIDATE, CREATE OR REPLACE FUNCTION ; ni
//     DROP ni trigger ; aucune écriture de données à l'application ;
//   - table des liens : RLS activée SANS politique, tous les droits retirés à PUBLIC, anon et authenticated (clé service
//     seule) ; la table des cabinets redite sans droit pour anon et authenticated ;
//   - deux fonctions (purge, réglage du cabinet), SECURITY INVOKER, ouvertes à service_role seul ; journal par l'action
//     EXISTANTE cabinet.modifie, noms de champs et énumérations seulement (jamais une couleur) ;
//   - ni BEGIN ni COMMIT, délai de verrou borné, PostgREST prévenu à la fin.
// Son exécution sur un vrai PostgreSQL : tests/migrations/signalements_qr_constat_liens.execution.test.ts.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MIGRATIONS_SIGNALEMENTS_QR } from '../helpers/pglite-signalements'

const DOSSIER = join(process.cwd(), 'supabase/migrations')
const FICHIER = '20261209_signalements_qr_constat_liens.sql'
const CHEMIN = join(DOSSIER, FICHIER)
const sql = existsSync(CHEMIN) ? readFileSync(CHEMIN, 'utf-8').replace(/\r\n/g, '\n') : ''
/** Le SQL sans ses commentaires « -- … » (aucune chaîne de cette migration ne contient « -- »). */
const code = sql.replace(/--[^\n]*/g, '')
/** Ce qui s'exécute une seule fois, à l'application : le SQL sans le corps des fonctions (balise $fn$). */
const horsFonctions = code.replace(/\$fn\$[\s\S]*?\$fn\$/g, '$fn$ $fn$')
const entete = sql.slice(0, Math.max(0, sql.indexOf('\nSET LOCAL')))

const TABLE = 'signalements_qr_constat_liens'
const PURGE = 'signalements_qr_constat_liens_purger'
const REGLAGE = 'signalements_qr_regler_constat_signaleau_cabinet'
const SIGNATURE_REGLAGE = `${REGLAGE}(uuid, text, text, boolean, uuid)`
const COLONNES_CABINET = ['constat_dde_couleur_principale', 'constat_dde_couleur_accent', 'constat_dde_lien_active_le']
const FORMAT_COULEUR = String.raw`'^#[0-9a-f]{6}$'`

/** Fonctions créées : nom → paramètres, type rendu, corps. */
const fonctions = new Map([...code.matchAll(
  /CREATE OR REPLACE FUNCTION (\w+)\(([^)]*)\) RETURNS (\w+)\s+LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS \$fn\$([\s\S]*?)\$fn\$;/g,
)].map((m) => [m[1], { params: m[2].replace(/\s+/g, ' ').trim(), retour: m[3], corps: m[4] }]))
const corpsPurge = fonctions.get(PURGE)?.corps ?? ''
const corpsReglage = fonctions.get(REGLAGE)?.corps ?? ''
const corpsTable = new RegExp(String.raw`CREATE TABLE IF NOT EXISTS ${TABLE} \(([\s\S]*?)\n\);`).exec(code)?.[1] ?? ''

describe(`migration ${FICHIER} : place et en-tête`, () => {
  it('existe, passe après les migrations des cabinets et du constat, hors de la chaîne MIGRATIONS_SIGNALEMENTS_QR', () => {
    expect(existsSync(CHEMIN)).toBe(true)
    const fichiers = readdirSync(DOSSIER).filter((f) => f.endsWith('.sql')).sort((a, b) => a.localeCompare(b))
    expect(fichiers.indexOf(FICHIER)).toBeGreaterThan(fichiers.indexOf('20261111_signalements_qr_gestionnaires.sql'))
    expect(fichiers.indexOf(FICHIER)).toBeGreaterThan(fichiers.indexOf('20261207d_signalements_qr_constat_dde.sql'))
    expect(MIGRATIONS_SIGNALEMENTS_QR as readonly string[]).not.toContain(FICHIER)
  })

  it('dit qu’elle n’est pas appliquée, après quoi elle passe, les replis du code et ses tests', () => {
    expect(entete).toMatch(/NON APPLIQUÉE/)
    expect(entete).toMatch(/SEULEMENT sur demande explicite/)
    expect(entete).toMatch(/APRÈS 20261111_signalements_qr_gestionnaires\.sql/)
    expect(entete).toMatch(/42703/)
    expect(entete).toMatch(/PGRST205/)
    expect(entete).toMatch(/PGRST202/)
    expect(entete).toContain('tests/migrations/signalements_qr_constat_liens.execution.test.ts')
  })
})

describe(`migration ${FICHIER} : forme rejouable`, () => {
  it('ni BEGIN ni COMMIT dans le fichier, délai de verrou borné en première instruction, PostgREST prévenu à la fin', () => {
    expect(code).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION|END)\s*;/im)
    expect(code).toMatch(/^\s*SET LOCAL lock_timeout = '5s';/)
    expect(code).toMatch(/NOTIFY pgrst, 'reload schema';\s*$/)
  })

  it('toute création est rejouable : TABLE / INDEX / UNIQUE INDEX IF NOT EXISTS, OR REPLACE FUNCTION, ADD COLUMN IF NOT EXISTS', () => {
    expect(code.match(/\bCREATE\b/g)?.length).toBeGreaterThan(0)
    expect(code).not.toMatch(/\bCREATE\b(?!\s+(?:TABLE IF NOT EXISTS|INDEX IF NOT EXISTS|UNIQUE INDEX IF NOT EXISTS|OR REPLACE FUNCTION)\b)/)
    expect(code.match(/\bADD COLUMN\b/g)).toHaveLength(3)
    expect(code.match(/\bADD COLUMN IF NOT EXISTS\b/g)).toHaveLength(3)
  })

  it('aucun DROP (ni DROP TRIGGER), aucun trigger, aucune écriture de données à l’application', () => {
    expect(code).not.toMatch(/\bDROP\b/i)
    expect(code).not.toMatch(/\bTRIGGER\b/i)
    expect(horsFonctions).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|TRUNCATE)\b/i)
  })

  it('chaque contrainte ajoutée à une table existante : créée seulement si absente, NOT VALID, puis VALIDATE', () => {
    const ajoutees = [...code.matchAll(/ALTER TABLE (\w+) ADD CONSTRAINT (\w+)\s([^;]*);/g)]
    expect(ajoutees.length).toBeGreaterThan(0)
    for (const [, table, nom, definition] of ajoutees) {
      expect(definition, nom).toMatch(/\bNOT VALID\s*$/)
      expect(code, nom).toMatch(new RegExp(String.raw`IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = '${nom}'\s+AND conrelid = '${table}'::regclass\)`))
      const validation = `ALTER TABLE ${table} VALIDATE CONSTRAINT ${nom};`
      expect(code, nom).toContain(validation)
      expect(code.indexOf(`ADD CONSTRAINT ${nom}`)).toBeLessThan(code.indexOf(validation))
    }
  })
})

describe('réglages du cabinet', () => {
  it.each([
    ['constat_dde_couleur_principale', 'TEXT'], ['constat_dde_couleur_accent', 'TEXT'], ['constat_dde_lien_active_le', 'TIMESTAMPTZ'],
  ])('%s (%s) : ADD COLUMN IF NOT EXISTS, sans défaut (NULL = couleur par défaut, lien inactif)', (colonne, type) => {
    expect(code).toContain(`ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS ${colonne} ${type};`)
  })

  it('trois colonnes sur le cabinet, et seulement elles', () => {
    expect([...code.matchAll(/ADD COLUMN IF NOT EXISTS (\w+)/g)].map((m) => m[1])).toEqual(COLONNES_CABINET)
    const tables = new Set([...code.matchAll(/ALTER TABLE (\w+)/g)].map((m) => m[1]))
    expect([...tables].sort((a, b) => a.localeCompare(b))).toEqual(['signalements_qr_cabinets', TABLE])
  })

  it('couleurs : « #rrggbb » en minuscules, NULL permis', () => {
    const regle = /ADD CONSTRAINT \w+ CHECK \(([\s\S]*?)\) NOT VALID;/.exec(code)?.[1] ?? ''
    expect(regle).toContain(`constat_dde_couleur_principale IS NULL OR constat_dde_couleur_principale ~ ${FORMAT_COULEUR}`)
    expect(regle).toContain(`constat_dde_couleur_accent IS NULL OR constat_dde_couleur_accent ~ ${FORMAT_COULEUR}`)
  })
})

describe('table des liens', () => {
  it('créée seulement si absente, avec les règles du lien', () => {
    expect(corpsTable).not.toBe('')
    const regles = corpsTable.replace(/\s+/g, ' ')
    for (const motif of [
      'id UUID PRIMARY KEY DEFAULT gen_random_uuid()',
      'signalement_id UUID NOT NULL REFERENCES signalements_qr(id) ON DELETE CASCADE',
      'copropriete_id UUID NOT NULL REFERENCES signalements_qr_coproprietes(id) ON DELETE CASCADE',
      'UNIQUE (jeton_empreinte)',
      "CHECK (role IN ('voisin', 'syndic'))",
      "CHECK (partie IN ('A', 'B'))",
      'CHECK (char_length(createur_nom) <= 120)',
      'CHECK (octet_length(instantane::text) <= 20000)',
      'CHECK (reponse IS NULL OR octet_length(reponse::text) <= 80000)',
      "CHECK (expire_le <= cree_le + interval '30 days')",
      'cree_le TIMESTAMPTZ NOT NULL DEFAULT now()',
      'expire_le TIMESTAMPTZ NOT NULL',
    ]) expect(regles, motif).toContain(motif)
  })

  it('index sur le signalement, la copropriété (clé étrangère) et l’expiration, créés seulement s’ils manquent', () => {
    const index = [...code.matchAll(/CREATE INDEX IF NOT EXISTS (\w+)\s+ON (\w+) \((\w+)\);/g)].map((m) => [m[2], m[3]])
    expect(index).toEqual([[TABLE, 'signalement_id'], [TABLE, 'copropriete_id'], [TABLE, 'expire_le']])
    expect(code).not.toMatch(/CONCURRENTLY/i)
  })

  // Tour 2 du lot 1 (10/12/2026) : l'unicité de l'invitation du syndic est garantie par la base, pas par un recompte.
  it('une invitation du syndic par signalement : index unique partiel, créé seulement s’il manque, dit dans l’en-tête', () => {
    const INDEX = 'idx_signalements_qr_constat_liens_syndic_unique'
    expect(code.replace(/\s+/g, ' ')).toContain(`CREATE UNIQUE INDEX IF NOT EXISTS ${INDEX} ON ${TABLE} (signalement_id) WHERE role = 'syndic';`)
    expect(code.match(/\bUNIQUE INDEX\b/g)).toHaveLength(1)
    expect(entete).toContain(INDEX)
    expect(entete).toMatch(/23505/)
    expect(entete).toMatch(/syndic_deja_invite/)
  })

  it('conservation dite dans l’en-tête : à l’annulation ou à la reprise, réponse, instantané et nom du créateur vidés', () => {
    const texte = entete.replace(/\n--\s+/g, ' ')
    expect(texte).toMatch(/réponse à NULL, instantané à \{\}, nom du créateur à ''/)
  })

  it('RLS activée, aucune politique, tous les droits retirés à PUBLIC, anon et authenticated', () => {
    expect(code).toContain(`ALTER TABLE ${TABLE} ENABLE ROW LEVEL SECURITY;`)
    expect(code).not.toMatch(/\bPOLICY\b/i)
    expect(code).toContain(`REVOKE ALL ON ${TABLE} FROM PUBLIC, anon, authenticated;`)
    expect(code).toContain('REVOKE ALL ON signalements_qr_cabinets FROM anon, authenticated;')
  })
})

describe('fonctions', () => {
  it('deux fonctions, SECURITY INVOKER, search_path figé, aucune autre', () => {
    expect([...fonctions.keys()]).toEqual([PURGE, REGLAGE])
    expect(fonctions.get(PURGE)).toMatchObject({ params: '', retour: 'integer' })
    expect(fonctions.get(REGLAGE)).toMatchObject({
      params: 'p_cabinet uuid, p_couleur_principale text, p_couleur_accent text, p_lien boolean, p_acteur uuid', retour: 'jsonb',
    })
    expect(code.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(2)
    expect(code).not.toMatch(/SECURITY DEFINER/i)
  })

  // Vague de correction du lot 1 (10/12/2026) : un lien annulé ou repris reste jusqu'à son expiration (vidé par le
  // serveur), pour rester compté dans les plafonds ; la purge ne supprime plus que les liens expirés.
  it('purge : supprime les liens expirés, eux seuls (ni les annulés ni les repris), et rend leur nombre', () => {
    const corps = corpsPurge.replace(/\s+/g, ' ')
    expect(corps).toContain(`DELETE FROM ${TABLE} WHERE expire_le <= now();`)
    expect(corpsPurge).not.toMatch(/annule_le|repris_le/)
    expect(corps).toContain('GET DIAGNOSTICS v_n = ROW_COUNT; RETURN v_n;')
    expect(corpsPurge.match(/\b(UPDATE|INSERT|DELETE)\b/g)).toEqual(['DELETE'])
  })

  it('réglage : ligne verrouillée, date du lien gardée, rien de changé = ni écriture ni journal, codes 22023 et P0001', () => {
    expect(corpsReglage).toMatch(/FOR UPDATE/)
    expect(corpsReglage).toMatch(/coalesce\(v_lien_le, now\(\)\)/)
    expect(corpsReglage).toMatch(/IF cardinality\(v_champs\) > 0 THEN\s+UPDATE signalements_qr_cabinets[\s\S]*?INSERT INTO signalements_qr_journal[\s\S]*?END IF;/)
    const levees = [...corpsReglage.matchAll(/RAISE EXCEPTION '(\w+)' USING ERRCODE = '([0-9A-Z]{5})'/g)].map((m) => `${m[2]} ${m[1]}`)
    expect(levees).toEqual(['22023 parametre_invalide', 'P0001 a_reverifier'])
  })

  it('journal : action EXISTANTE cabinet.modifie, noms de champs et énumérations seulement, jamais une couleur', () => {
    expect([...corpsReglage.matchAll(/'super_admin', '([a-z_.]+)'/g)].map((m) => m[1])).toEqual(['cabinet.modifie'])
    expect([...corpsReglage.matchAll(/array_append\(v_champs, '(\w+)'\)/g)].map((m) => m[1]))
      .toEqual(['constat_dde_couleur_principale', 'constat_dde_couleur_accent', 'constat_dde_lien'])
    const details = [...corpsReglage.matchAll(/v_details \|\| jsonb_build_object\(([^;]*)\);/g)].map((m) => m[1])
    expect(details).toEqual(["'constat_dde_lien', CASE WHEN p_lien THEN 'active' ELSE 'desactive' END"])
    expect(code).not.toMatch(/signalements_qr_journal_action_valeurs/)
  })

  it('réglage : rend { couleur_principale, couleur_accent, lien_le }', () => {
    expect(corpsReglage.replace(/\s+/g, ' ')).toContain(
      "RETURN jsonb_build_object('couleur_principale', v_n_principale, 'couleur_accent', v_n_accent, 'lien_le', v_n_lien);")
  })

  it('EXECUTE retiré à PUBLIC, anon et authenticated, donné à service_role seul (signatures complètes)', () => {
    for (const signature of [`${PURGE}()`, SIGNATURE_REGLAGE]) {
      expect(code).toContain(`REVOKE EXECUTE ON FUNCTION ${signature} FROM PUBLIC, anon, authenticated;`)
    }
    expect([...code.matchAll(/\bGRANT\b[^;]*;/g)].map((m) => m[0])).toEqual([
      `GRANT  EXECUTE ON FUNCTION ${PURGE}() TO service_role;`,
      `GRANT  EXECUTE ON FUNCTION ${SIGNATURE_REGLAGE} TO service_role;`,
    ])
    expect(code).not.toMatch(/\bTO\s+(anon|authenticated|PUBLIC)\b/i)
  })
})

describe('données', () => {
  it('aucune adresse ni donnée réelle dans le fichier', () => {
    expect(sql).not.toMatch(/@(?!exemple\.test)[a-z0-9-]+\.[a-z]{2,}/i)
  })
})

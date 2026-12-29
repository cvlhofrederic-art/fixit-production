// tests/migrations/signalements_qr_constat_dde.test.ts
//
// Migration 20261207d_signalements_qr_constat_dde.sql (Vitfix Signal, décision du 07/12/2026 : proposition du constat
// amiable dégât des eaux). Le TEXTE SQL est contrôlé ici : additive, rejouable, sans table nouvelle ni trace d'usage,
// réglage inactif par défaut, droits à service_role seul, journal sans valeur.

import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'fs'
import { join } from 'path'

const DOSSIER = join(process.cwd(), 'supabase/migrations')
const FICHIER = '20261207d_signalements_qr_constat_dde.sql'
const CHEMIN = join(DOSSIER, FICHIER)
const sql = existsSync(CHEMIN) ? readFileSync(CHEMIN, 'utf-8').replace(/\r\n/g, '\n') : ''
/** Le SQL sans ses commentaires : une mention en commentaire ne compte pas comme instruction. */
const code = sql.replace(/--[^\n]*/g, '')
/** Ce qui s'exécute une seule fois, à l'application : le SQL sans le corps des fonctions (balise $fn$). */
const horsFonctions = code.replace(/\$fn\$[\s\S]*?\$fn\$/g, '$fn$ $fn$')
const entete = sql.slice(0, Math.max(0, sql.indexOf('-- ── 1.')))
const corps = /AS \$fn\$([\s\S]*?)\$fn\$/.exec(code)?.[1] ?? ''

const COLONNES: Record<string, string> = {
  constat_dde_active_le: 'TIMESTAMPTZ',
  constat_dde_logo_le: 'TIMESTAMPTZ',
  constat_dde_adresse: 'TEXT',
}
const FONCTION = 'signalements_qr_regler_constat_dde_cabinet(uuid, boolean, boolean, text, uuid)'
const CONTRAINTE = 'signalements_qr_cabinets_constat_dde_valide'

describe(`Migration ${FICHIER} : fichier et en-tête`, () => {
  it('existe, passe après les migrations des cabinets, et dit qu’elle n’est pas appliquée', () => {
    expect(existsSync(CHEMIN)).toBe(true)
    const fichiers = readdirSync(DOSSIER).sort((a, b) => a.localeCompare(b))
    expect(fichiers.indexOf(FICHIER)).toBeGreaterThan(fichiers.indexOf('20261119_signalements_qr_bureaux.sql'))
    expect(entete).toMatch(/NON APPLIQUÉE/)
    expect(entete).toMatch(/APRÈS 20261111_signalements_qr_gestionnaires\.sql/)
    expect(entete).toMatch(/INACTIF PAR DÉFAUT/)
  })

  it('se termine par la relecture du schéma par PostgREST', () => {
    expect(code).toMatch(/NOTIFY pgrst, 'reload schema';\s*$/)
  })
})

describe('Réglage du cabinet', () => {
  it.each(Object.entries(COLONNES))('%s (%s) : ADD COLUMN IF NOT EXISTS, sans défaut (NULL = inactif)', (colonne, type) => {
    expect(code).toMatch(new RegExp(`ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS ${colonne} ${type};`))
  })

  it('trois colonnes sur le cabinet, aucune table : rien n’est enregistré sur un signalement ni sur l’usage de l’outil', () => {
    const ajouts = [...code.matchAll(/ADD COLUMN IF NOT EXISTS (\w+)/g)].map((m) => m[1])
    expect(ajouts).toEqual(Object.keys(COLONNES))
    expect(code).not.toMatch(/CREATE TABLE/i)
    expect([...code.matchAll(/ALTER TABLE (\w+)/g)].map((m) => m[1]).every((t) => t === 'signalements_qr_cabinets')).toBe(true)
    expect(code).not.toMatch(/signalements_qr_signalements/)
  })

  it('contrainte nommée, créée seulement si absente, en NOT VALID puis VALIDATE : adresse bornée, pas d’activation sans adresse', () => {
    expect(code).toMatch(new RegExp(`IF NOT EXISTS \\(SELECT 1 FROM pg_constraint WHERE conname = '${CONTRAINTE}'\\s+AND conrelid = 'signalements_qr_cabinets'::regclass\\)`))
    const regle = new RegExp(`ADD CONSTRAINT ${CONTRAINTE} CHECK \\(([\\s\\S]*?)\\) NOT VALID;`).exec(code)?.[1] ?? ''
    expect(regle).toMatch(/char_length\(constat_dde_adresse\) BETWEEN 10 AND 200/)
    expect(regle).toMatch(/constat_dde_adresse !~ '\[\[:cntrl:\]\]'/)
    expect(regle).toMatch(/constat_dde_active_le IS NULL OR constat_dde_adresse IS NOT NULL/)
    expect(code).toMatch(new RegExp(`ALTER TABLE signalements_qr_cabinets VALIDATE CONSTRAINT ${CONTRAINTE};`))
  })
})

describe('Fonction de réglage', () => {
  it('une seule fonction, SECURITY INVOKER, search_path figé', () => {
    const definies = [...code.matchAll(/CREATE OR REPLACE FUNCTION (\w+)/g)].map((m) => m[1])
    expect(definies).toEqual(['signalements_qr_regler_constat_dde_cabinet'])
    expect(code).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp/)
  })

  it('ligne verrouillée, activation sans adresse refusée (23514), codes levés : P0001, 22023 et 23514 seulement', () => {
    expect(corps).toMatch(/FOR UPDATE/)
    expect(corps).toMatch(/IF p_active AND v_n_adresse IS NULL THEN\s+RAISE EXCEPTION 'adresse_requise' USING ERRCODE = '23514'/)
    const codes = new Set([...corps.matchAll(/USING ERRCODE = '([0-9A-Z]{5})'/g)].map((m) => m[1]))
    expect([...codes].sort((a, b) => a.localeCompare(b))).toEqual(['22023', '23514', 'P0001'])
  })

  it('une date déjà posée est gardée ; rien de changé : ni écriture ni journal', () => {
    expect(corps).toMatch(/coalesce\(v_active_le, now\(\)\)/)
    expect(corps).toMatch(/coalesce\(v_logo_le, now\(\)\)/)
    expect(corps).toMatch(/IF cardinality\(v_champs\) > 0 THEN\s+UPDATE signalements_qr_cabinets[\s\S]*?INSERT INTO signalements_qr_journal[\s\S]*?END IF;/)
  })

  it('journal : action EXISTANTE cabinet.modifie, noms de champs et énumérations seulement, jamais l’adresse', () => {
    expect([...corps.matchAll(/'super_admin', '([a-z_.]+)'/g)].map((m) => m[1])).toEqual(['cabinet.modifie'])
    expect([...corps.matchAll(/array_append\(v_champs, '(\w+)'\)/g)].map((m) => m[1])).toEqual(['constat_dde_active', 'constat_dde_logo', 'constat_dde_adresse'])
    const details = [...corps.matchAll(/v_details \|\| jsonb_build_object\(([^;]*)\);/g)].map((m) => m[1]).join(' ')
    expect(details).toMatch(/'active' ELSE 'desactive'/)
    expect(details).toMatch(/'accorde' ELSE 'retire'/)
    expect(details).not.toMatch(/adresse/)
  })

  it('EXECUTE retiré à PUBLIC, anon et authenticated, donné à service_role seul', () => {
    expect(code).toContain(`REVOKE EXECUTE ON FUNCTION ${FONCTION} FROM PUBLIC, anon, authenticated;`)
    expect([...code.matchAll(/\bGRANT\b[^;]*;/g)].map((m) => m[0])).toEqual([`GRANT  EXECUTE ON FUNCTION ${FONCTION} TO service_role;`])
  })
})

describe('Sûreté de la migration', () => {
  it('aucune politique RLS, aucun droit à anon ou authenticated ; droits de la table retirés de nouveau', () => {
    expect(code).not.toMatch(/\bPOLICY\b/i)
    expect(code).not.toMatch(/\bTO\s+(anon|authenticated|PUBLIC)\b/i)
    expect(code).toContain('REVOKE ALL ON signalements_qr_cabinets FROM anon, authenticated;')
  })

  it('aucun DROP, aucune écriture de données à l’application, liste fermée du journal non touchée', () => {
    expect(horsFonctions).not.toMatch(/\bDROP\b/i)
    expect(horsFonctions).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|TRUNCATE)\b/i)
    expect(code).not.toMatch(/signalements_qr_journal_action_valeurs/)
  })
})

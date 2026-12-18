// @vitest-environment node
// tests/migrations/btp_seguros.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261204s_btp_seguros.sql sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ; aucune base
// distante), en un seul exec comme l'éditeur SQL de Supabase, après 20261126_btp_outillage.sql (table outillage_btp,
// appliquée en production le 26/11/2026). Comptes et données fictifs.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'

const OUTILLAGE = lireMigrationQr('20261126_btp_outillage.sql')
const MIGRATION = lireMigrationQr('20261204s_btp_seguros.sql')
const SOCIETE = randomUUID()
const VIATURA = randomUUID()

let db: PGlite

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(OUTILLAGE)
  await db.exec(`
    INSERT INTO auth.users (id) VALUES ('${SOCIETE}');
    INSERT INTO public.outillage_btp (id, owner_id, type, nom, reference) VALUES ('${VIATURA}', '${SOCIETE}', 'vehicule', 'Carrinha', 'AA-00-BB');
  `)
  await db.exec(MIGRATION)
}, 120_000)
afterEach(async () => { await db.close() })

const echec = async (sql: string) => {
  try {
    await db.exec(sql)
    return null
  } catch (e) {
    return erreurPg(e).code
  }
}

const inserer = (colonnes: Record<string, string>) => {
  const valeurs: Record<string, string> = {
    owner_id: `'${SOCIETE}'`, categorie: `'vehicule'`, type_assurance: `'tiers'`, assureur: `'Fidelidade'`, echeance: `'2027-03-01'`,
    ...colonnes,
  }
  return echec(`INSERT INTO public.seguros_btp (${Object.keys(valeurs).join(', ')}) VALUES (${Object.values(valeurs).join(', ')})`)
}

describe('migration 20261204s — seguros BTP', () => {
  it('crée la table vide, avec ses valeurs par défaut', async () => {
    expect((await db.query(`SELECT count(*)::int AS n FROM public.seguros_btp`)).rows).toEqual([{ n: 0 }])
    expect(await inserer({ viatura_id: `'${VIATURA}'`, prime: '412.5' })).toBeNull()
    expect((await db.query(`SELECT periodicite, prime::text AS prime, renouvele_le, date_debut, created_at IS NOT NULL AS date FROM public.seguros_btp`)).rows)
      .toEqual([{ periodicite: 'annuelle', prime: '412.50', renouvele_le: null, date_debut: null, date: true }])
  })

  it('refuse ce que la route refuse aussi', async () => {
    expect(await inserer({ categorie: `'bateau'` })).toBe('23514')
    expect(await inserer({ categorie: `'societe'`, viatura_id: `'${VIATURA}'` })).toBe('23514')
    expect(await inserer({ type_assurance: `'Tous Risques'` })).toBe('23514')
    expect(await inserer({ assureur: `'   '` })).toBe('23514')
    expect(await inserer({ assureur: `'${'x'.repeat(121)}'` })).toBe('23514')
    expect(await inserer({ date_debut: `'2027-03-02'` })).toBe('23514')
    expect(await inserer({ prime: '-1' })).toBe('23514')
    expect(await inserer({ prime: '10000000' })).toBe('23514')
    expect(await inserer({ periodicite: `'quinzaine'` })).toBe('23514')
    expect(await inserer({ objet: `'${'x'.repeat(121)}'` })).toBe('23514')
    expect(await inserer({ numero_police: `'${'x'.repeat(61)}'` })).toBe('23514')
    expect(await inserer({ notes: `'${'x'.repeat(501)}'` })).toBe('23514')
    expect(await inserer({ echeance: 'NULL' })).toBe('23502')
    // Viatura inexistante, compte inexistant : clés étrangères.
    expect(await inserer({ viatura_id: `'${randomUUID()}'` })).toBe('23503')
    expect(await inserer({ owner_id: `'${randomUUID()}'` })).toBe('23503')
    // Début le jour de l'échéance, entreprise sans viatura : admis.
    expect(await inserer({ date_debut: `'2027-03-01'` })).toBeNull()
    expect(await inserer({ categorie: `'societe'`, type_assurance: `'accidents_travail'` })).toBeNull()
  })

  it('une ligne d’outillage supprimée n’efface pas l’assurance (viatura vidée) ; le compte supprimé, si', async () => {
    expect(await inserer({ viatura_id: `'${VIATURA}'` })).toBeNull()
    await db.exec(`DELETE FROM public.outillage_btp WHERE id = '${VIATURA}'`)
    expect((await db.query(`SELECT viatura_id, categorie FROM public.seguros_btp`)).rows).toEqual([{ viatura_id: null, categorie: 'vehicule' }])
    await db.exec(`DELETE FROM auth.users WHERE id = '${SOCIETE}'`)
    expect((await db.query(`SELECT count(*)::int AS n FROM public.seguros_btp`)).rows).toEqual([{ n: 0 }])
  })

  it('RLS active sans policy, aucun droit pour anon et authenticated', async () => {
    expect((await db.query(`SELECT relrowsecurity AS rls FROM pg_class WHERE oid = 'public.seguros_btp'::regclass`)).rows).toEqual([{ rls: true }])
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_policies WHERE tablename = 'seguros_btp'`)).rows).toEqual([{ n: 0 }])
    for (const role of ['anon', 'authenticated']) {
      for (const droit of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        const r = await db.query<{ ok: boolean }>(`SELECT has_table_privilege('${role}', 'public.seguros_btp', '${droit}') AS ok`)
        expect(r.rows[0].ok, `${role} ${droit}`).toBe(false)
      }
    }
  })

  it('rejouable : relancée, elle ne change rien', async () => {
    expect(await inserer({ viatura_id: `'${VIATURA}'` })).toBeNull()
    await db.exec(MIGRATION)
    expect((await db.query(`SELECT count(*)::int AS n FROM public.seguros_btp`)).rows).toEqual([{ n: 1 }])
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid = 'public.seguros_btp'::regclass AND contype = 'c'`)).rows)
      .toEqual([{ n: 11 }])
    // Index des échéances par société, et de la clé étrangère viatura_id (partiel : les lignes sans viatura n'y sont pas).
    const index = await db.query<{ nom: string; def: string }>(`SELECT indexname AS nom, indexdef AS def FROM pg_indexes WHERE tablename = 'seguros_btp' AND indexname <> 'seguros_btp_pkey' ORDER BY indexname`)
    expect(index.rows.map(i => i.nom)).toEqual(['seguros_btp_societe_echeance', 'seguros_btp_viatura'])
    expect(index.rows[1].def).toMatch(/\(viatura_id\) WHERE \(viatura_id IS NOT NULL\)/)
  })
})

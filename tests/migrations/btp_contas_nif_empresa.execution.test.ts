// @vitest-environment node
// tests/migrations/btp_contas_nif_empresa.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261206c_btp_contas_nif_empresa.sql sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ;
// aucune base distante), après 20261204c (tables des contas) et une conta déjà enregistrée, en un seul exec comme
// l'éditeur SQL de Supabase. Données fictives.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'

const CONTAS = lireMigrationQr('20261204c_btp_contas.sql')
const MIGRATION = lireMigrationQr('20261206c_btp_contas_nif_empresa.sql')
const SOCIETE = randomUUID()

let db: PGlite

const insererConta = (colonnesEnPlus = '', valeursEnPlus = '') => db.exec(`
  INSERT INTO public.contas_btp (owner_id, auteur_id, nom_employe, date_depense, categorie, valeur${colonnesEnPlus})
  VALUES ('${SOCIETE}', '${SOCIETE}', 'Gerência', '2026-12-03', 'carburant', 60${valeursEnPlus})
`)

const codeErreur = async (sql: () => Promise<unknown>) => {
  try {
    await sql()
    return null
  } catch (e) {
    return erreurPg(e).code
  }
}

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(`
    CREATE TABLE public.membres_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, prenom text);
    CREATE TABLE public.chantiers_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, titre text NOT NULL);
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    INSERT INTO auth.users (id) VALUES ('${SOCIETE}');
  `)
  await db.exec(CONTAS)
  // Conta enregistrée avant la migration : elle doit garder son calcul (avec NIF).
  await insererConta()
  await db.exec(MIGRATION)
})
afterEach(async () => { await db.close() })

const valeurs = async () =>
  (await db.query<{ nif: boolean }>('SELECT nif_empresa AS nif FROM public.contas_btp ORDER BY created_at, nif_empresa DESC')).rows.map(l => l.nif)

describe('migration 20261206c — contas BTP, fatura au NIF de la société', () => {
  it('les contas déjà enregistrées passent « avec NIF » ; une nouvelle aussi, sauf si elle dit le contraire', async () => {
    expect(await valeurs()).toEqual([true])
    await insererConta()
    await insererConta(', nif_empresa', ', false')
    expect((await valeurs()).sort()).toEqual([false, true, true])
  })

  it('jamais nulle : la case est vraie ou fausse', async () => {
    expect(await codeErreur(() => insererConta(', nif_empresa', ', NULL'))).toBe('23502')
    const id = (await db.query<{ id: string }>('SELECT id FROM public.contas_btp LIMIT 1')).rows[0].id
    expect(await codeErreur(() => db.exec(`UPDATE public.contas_btp SET nif_empresa = NULL WHERE id = '${id}'`))).toBe('23502')
  })

  it('rejouable sans erreur ni changement des valeurs déjà posées', async () => {
    await insererConta(', nif_empresa', ', false')
    await db.exec(MIGRATION)
    expect((await valeurs()).sort()).toEqual([false, true])
    const colonnes = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'contas_btp' AND column_name = 'nif_empresa'",
    )
    expect(colonnes.rows[0].n).toBe(1)
    const commentaire = await db.query<{ c: string | null }>(
      "SELECT col_description('public.contas_btp'::regclass, attnum) AS c FROM pg_attribute WHERE attrelid = 'public.contas_btp'::regclass AND attname = 'nif_empresa'",
    )
    expect(commentaire.rows[0].c).toMatch(/talão sans NIF/)
  })
})

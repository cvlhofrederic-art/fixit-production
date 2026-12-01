// @vitest-environment node
// tests/migrations/btp_outillage_points_viaturas.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261128e_btp_outillage_points_viaturas.sql sur un vrai PostgreSQL (PGlite, WebAssembly, en
// mémoire ; aucune base distante), en un seul exec comme l'éditeur SQL de Supabase, APRÈS la 20261126 (outillage_btp)
// et avec des lignes déjà saisies (outil sur un chantier, outil au dépôt, véhicule) : elles ne doivent pas bouger.
// Comptes et données fictifs.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'

const OUTILLAGE = lireMigrationQr('20261126_btp_outillage.sql')
const MIGRATION = lireMigrationQr('20261128e_btp_outillage_points_viaturas.sql')
const SOCIETE = randomUUID()
const CHANTIER = randomUUID()
const BETONEIRA = randomUUID()
const ESCADOTE = randomUUID()
const CARRINHA = randomUUID()

let db: PGlite

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(`
    CREATE TABLE public.chantiers_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, titre text NOT NULL, statut text NOT NULL DEFAULT 'En attente');
    INSERT INTO auth.users (id) VALUES ('${SOCIETE}');
    INSERT INTO public.chantiers_btp (id, owner_id, titre, statut) VALUES ('${CHANTIER}', '${SOCIETE}', 'Moradia', 'En cours');
  `)
  await db.exec(OUTILLAGE)
  await db.exec(`
    INSERT INTO public.outillage_btp (id, owner_id, type, nom, chantier_id, chantier_depuis) VALUES
      ('${BETONEIRA}', '${SOCIETE}', 'outil', 'Betoneira', '${CHANTIER}', '2026-11-20T09:00:00Z'),
      ('${ESCADOTE}', '${SOCIETE}', 'outil', 'Escadote', NULL, '2026-11-20T09:00:00Z'),
      ('${CARRINHA}', '${SOCIETE}', 'vehicule', 'Carrinha', NULL, '2026-11-20T09:00:00Z');
  `)
  await db.exec(MIGRATION)
})
afterEach(async () => { await db.close() })

const echec = async (sql: string) => {
  try {
    await db.exec(sql)
    return null
  } catch (e) {
    return erreurPg(e).code
  }
}

const nouveauPoint = async (nom = 'Armazém de Águeda', adresse: string | null = 'Rua Exemplo 1, Águeda') => {
  const r = await db.query<{ id: string }>(`INSERT INTO public.outillage_points_btp (owner_id, nom, adresse) VALUES ($1, $2, $3) RETURNING id`, [SOCIETE, nom, adresse])
  return r.rows[0].id
}

describe('migration 20261128e — points nommés et outils rangés dans un véhicule', () => {
  it('les lignes déjà saisies ne bougent pas : nouvelles colonnes vides, chantier et date d’arrivée intacts', async () => {
    const lignes = await db.query(`SELECT nom, chantier_id, point_id, viatura_id, chantier_depuis::text AS depuis FROM public.outillage_btp ORDER BY nom`)
    expect(lignes.rows).toEqual([
      { nom: 'Betoneira', chantier_id: CHANTIER, point_id: null, viatura_id: null, depuis: '2026-11-20 09:00:00+00' },
      { nom: 'Carrinha', chantier_id: null, point_id: null, viatura_id: null, depuis: '2026-11-20 09:00:00+00' },
      { nom: 'Escadote', chantier_id: null, point_id: null, viatura_id: null, depuis: '2026-11-20 09:00:00+00' },
    ])
    expect((await db.query(`SELECT count(*)::int AS n FROM public.outillage_points_btp`)).rows).toEqual([{ n: 0 }])
  })

  it('un point : nom obligatoire (1 à 120), adresse facultative (300 au plus), compte existant', async () => {
    expect(await nouveauPoint()).toBeTruthy()
    expect(await nouveauPoint('Estaleiro', null)).toBeTruthy()
    const insert = (nom: string, adresse = 'NULL') => echec(`INSERT INTO public.outillage_points_btp (owner_id, nom, adresse) VALUES ('${SOCIETE}', ${nom}, ${adresse})`)
    expect(await insert(`'   '`)).toBe('23514')
    expect(await insert(`'${'x'.repeat(121)}'`)).toBe('23514')
    expect(await insert(`'X'`, `'${'x'.repeat(301)}'`)).toBe('23514')
    expect(await insert('NULL')).toBe('23502')
    expect(await echec(`INSERT INTO public.outillage_points_btp (owner_id, nom) VALUES ('${randomUUID()}', 'X')`)).toBe('23503')
  })

  it('un outil va dans un véhicule ou à un point ; jamais à deux endroits ; jamais un véhicule dans un véhicule', async () => {
    const point = await nouveauPoint()
    expect(await echec(`UPDATE public.outillage_btp SET viatura_id = '${CARRINHA}' WHERE id = '${ESCADOTE}'`)).toBeNull()
    expect(await echec(`UPDATE public.outillage_btp SET viatura_id = NULL, point_id = '${point}' WHERE id = '${ESCADOTE}'`)).toBeNull()
    // Deux emplacements à la fois : refusé.
    expect(await echec(`UPDATE public.outillage_btp SET point_id = '${point}' WHERE id = '${BETONEIRA}'`)).toBe('23514')
    expect(await echec(`UPDATE public.outillage_btp SET chantier_id = NULL, point_id = '${point}', viatura_id = '${CARRINHA}' WHERE id = '${BETONEIRA}'`)).toBe('23514')
    // Un véhicule à un point : oui ; dans un véhicule (ou en lui-même) : non.
    expect(await echec(`UPDATE public.outillage_btp SET point_id = '${point}' WHERE id = '${CARRINHA}'`)).toBeNull()
    const autre = randomUUID()
    await db.exec(`INSERT INTO public.outillage_btp (id, owner_id, type, nom) VALUES ('${autre}', '${SOCIETE}', 'vehicule', 'Camião')`)
    expect(await echec(`UPDATE public.outillage_btp SET point_id = NULL, viatura_id = '${autre}' WHERE id = '${CARRINHA}'`)).toBe('23514')
    expect(await echec(`UPDATE public.outillage_btp SET chantier_id = NULL, viatura_id = id WHERE id = '${BETONEIRA}'`)).toBe('23514')
    // Un outil rangé ne devient pas un véhicule sans sortir du véhicule.
    await db.exec(`UPDATE public.outillage_btp SET point_id = NULL, viatura_id = '${CARRINHA}' WHERE id = '${ESCADOTE}'`)
    expect(await echec(`UPDATE public.outillage_btp SET type = 'vehicule' WHERE id = '${ESCADOTE}'`)).toBe('23514')
    // Un point ou un véhicule qui n'existe pas : refusé (clés étrangères).
    expect(await echec(`UPDATE public.outillage_btp SET chantier_id = NULL, point_id = '${randomUUID()}' WHERE id = '${BETONEIRA}'`)).toBe('23503')
    expect(await echec(`UPDATE public.outillage_btp SET chantier_id = NULL, viatura_id = '${randomUUID()}' WHERE id = '${BETONEIRA}'`)).toBe('23503')
  })

  it('supprimer un point ne supprime aucun outil : ce qui y restait revient au dépôt (filet de la clé étrangère)', async () => {
    const point = await nouveauPoint()
    await db.exec(`UPDATE public.outillage_btp SET point_id = '${point}' WHERE id IN ('${ESCADOTE}', '${CARRINHA}')`)
    await db.exec(`DELETE FROM public.outillage_points_btp WHERE id = '${point}'`)
    expect((await db.query(`SELECT count(*)::int AS n, count(point_id)::int AS au_point FROM public.outillage_btp`)).rows).toEqual([{ n: 3, au_point: 0 }])
  })

  it('RLS active sans policy, aucun droit pour anon ni authenticated sur les points ; le service role écrit', async () => {
    expect((await db.query(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.outillage_points_btp'::regclass`)).rows).toEqual([{ relrowsecurity: true }])
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_policies WHERE tablename IN ('outillage_points_btp', 'outillage_btp')`)).rows).toEqual([{ n: 0 }])
    const droits = await db.query(`
      SELECT r.role, t.tbl, d.droit FROM (VALUES ('anon'), ('authenticated')) AS r(role),
        (VALUES ('public.outillage_points_btp'), ('public.outillage_btp')) AS t(tbl), (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) AS d(droit)
      WHERE has_table_privilege(r.role, t.tbl, d.droit)`)
    expect(droits.rows).toEqual([])
    expect((await db.query(`SELECT has_table_privilege('service_role', 'public.outillage_points_btp', 'INSERT') AS ok`)).rows).toEqual([{ ok: true }])
  })

  it('rejouable : relancée, elle ne change rien, ne double ni index ni contrainte, et garde les points', async () => {
    const point = await nouveauPoint()
    await db.exec(`UPDATE public.outillage_btp SET point_id = '${point}' WHERE id = '${ESCADOTE}'`)
    const schema = async () => JSON.stringify([
      (await db.query(`SELECT indexname FROM pg_indexes WHERE tablename IN ('outillage_btp', 'outillage_points_btp') ORDER BY 1`)).rows,
      (await db.query(`SELECT conname FROM pg_constraint WHERE conrelid IN ('public.outillage_btp'::regclass, 'public.outillage_points_btp'::regclass) ORDER BY 1`)).rows,
    ])
    const avant = await schema()
    await db.exec(MIGRATION)
    expect(await schema()).toBe(avant)
    expect((await db.query(`SELECT point_id FROM public.outillage_btp WHERE id = '${ESCADOTE}'`)).rows).toEqual([{ point_id: point }])
  })

  it('ne touche ni aux chantiers ni aux vérifications', async () => {
    expect((await db.query(`SELECT id, titre, statut FROM public.chantiers_btp`)).rows).toEqual([{ id: CHANTIER, titre: 'Moradia', statut: 'En cours' }])
    const colonnes = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'verifications_outillage_btp' ORDER BY 1`)
    expect(colonnes.rows).toHaveLength(13)
  })
})

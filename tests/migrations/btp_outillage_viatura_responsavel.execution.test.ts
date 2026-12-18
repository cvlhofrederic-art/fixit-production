// @vitest-environment node
// tests/migrations/btp_outillage_viatura_responsavel.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261129v_btp_outillage_viatura_responsavel.sql sur un vrai PostgreSQL (PGlite, en mémoire),
// en un seul exec comme l'éditeur SQL de Supabase, après la chaîne de la production (20261126, 20261128d, 20261128e) et
// avec des lignes déjà saisies : elles ne doivent pas bouger. Comptes et données fictifs.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'

const CHAINE = ['20261126_btp_outillage.sql', '20261128d_btp_outillage_categorie.sql', '20261128e_btp_outillage_points_viaturas.sql'].map(lireMigrationQr)
const MIGRATION = lireMigrationQr('20261129v_btp_outillage_viatura_responsavel.sql')
const SOCIETE = randomUUID()
const CARRINHA = randomUUID()
const MARTELO = randomUUID()
const MEMBRE = randomUUID()

let db: PGlite

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(`INSERT INTO auth.users (id) VALUES ('${SOCIETE}');`)
  for (const m of CHAINE) await db.exec(m)
  await db.exec(`
    INSERT INTO public.outillage_btp (id, owner_id, type, nom, chantier_depuis) VALUES
      ('${CARRINHA}', '${SOCIETE}', 'vehicule', 'Carrinha', '2026-11-20T09:00:00Z'),
      ('${MARTELO}', '${SOCIETE}', 'outil', 'Martelo', '2026-11-20T09:00:00Z');
  `)
  await db.exec(MIGRATION)
}, 60_000)
afterEach(async () => { await db.close() })

const echec = async (sql: string) => {
  try {
    await db.exec(sql)
    return null
  } catch (e) {
    return erreurPg(e).code
  }
}

describe('migration 20261129v — responsable d’une viatura', () => {
  it('les lignes existantes ne bougent pas : responsable vide', async () => {
    const lignes = await db.query(`SELECT nom, responsavel_id, chantier_depuis::text AS depuis FROM public.outillage_btp ORDER BY nom`)
    expect(lignes.rows).toEqual([
      { nom: 'Carrinha', responsavel_id: null, depuis: '2026-11-20 09:00:00+00' },
      { nom: 'Martelo', responsavel_id: null, depuis: '2026-11-20 09:00:00+00' },
    ])
  })

  it('un responsable pour une viatura ; jamais pour une ferramenta', async () => {
    expect(await echec(`UPDATE public.outillage_btp SET responsavel_id = '${MEMBRE}' WHERE id = '${CARRINHA}'`)).toBeNull()
    expect(await echec(`UPDATE public.outillage_btp SET responsavel_id = '${MEMBRE}' WHERE id = '${MARTELO}'`)).toBe('23514')
    // Une viatura qui a un responsable ne devient pas une ferramenta sans le perdre.
    expect(await echec(`UPDATE public.outillage_btp SET type = 'outil' WHERE id = '${CARRINHA}'`)).toBe('23514')
  })

  it('sans clé étrangère : une fiche employé inconnue n’est pas refusée par la base (la route le contrôle)', async () => {
    expect(await echec(`UPDATE public.outillage_btp SET responsavel_id = '${randomUUID()}' WHERE id = '${CARRINHA}'`)).toBeNull()
  })

  it('rejouable : relancée, elle ne change rien et garde le responsable', async () => {
    await db.exec(`UPDATE public.outillage_btp SET responsavel_id = '${MEMBRE}' WHERE id = '${CARRINHA}'`)
    const schema = async () => JSON.stringify([
      (await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'outillage_btp' ORDER BY 1`)).rows,
      (await db.query(`SELECT conname FROM pg_constraint WHERE conrelid = 'public.outillage_btp'::regclass ORDER BY 1`)).rows,
    ])
    const avant = await schema()
    await db.exec(MIGRATION)
    expect(await schema()).toBe(avant)
    expect((await db.query(`SELECT responsavel_id FROM public.outillage_btp WHERE id = '${CARRINHA}'`)).rows).toEqual([{ responsavel_id: MEMBRE }])
  })

  it('aucun droit nouveau pour anon ni authenticated', async () => {
    const droits = await db.query(`
      SELECT r.role, d.droit FROM (VALUES ('anon'), ('authenticated')) AS r(role), (VALUES ('SELECT'), ('INSERT'), ('UPDATE')) AS d(droit)
      WHERE has_table_privilege(r.role, 'public.outillage_btp', d.droit)`)
    expect(droits.rows).toEqual([])
  })
})

// @vitest-environment node
// tests/migrations/btp_agendas.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261129_btp_agendas.sql sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ; aucune base
// distante), en un seul exec comme l'éditeur SQL de Supabase. La migration ne crée que deux tables nouvelles : la base
// de départ n'a besoin que des rôles Supabase et de auth.users (plus un chantier, pour vérifier qu'il n'est pas touché).
// Comptes et données fictifs.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'

const MIGRATION = lireMigrationQr('20261129_btp_agendas.sql')
const SOCIETE = randomUUID()
const CHANTIER = randomUUID()
const AGENDA = randomUUID()
const TABLES = ['agendas_btp', 'evenements_agenda_btp'] as const

let db: PGlite

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(`
    CREATE TABLE public.chantiers_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, titre text NOT NULL, statut text NOT NULL DEFAULT 'En attente');
    INSERT INTO auth.users (id) VALUES ('${SOCIETE}');
    INSERT INTO public.chantiers_btp (id, owner_id, titre, statut) VALUES ('${CHANTIER}', '${SOCIETE}', 'Moradia', 'En cours');
  `)
  await db.exec(MIGRATION)
  await db.exec(`INSERT INTO public.agendas_btp (id, owner_id, nom) VALUES ('${AGENDA}', '${SOCIETE}', 'Agenda du gérant')`)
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
const evenement = (colonnes: string, valeurs: string) =>
  echec(`INSERT INTO public.evenements_agenda_btp (owner_id, agenda_id, ${colonnes}) VALUES ('${SOCIETE}', '${AGENDA}', ${valeurs})`)

describe('migration 20261129 — agendas BTP', () => {
  it('crée les deux tables, avec leurs valeurs par défaut', async () => {
    expect((await db.query(`SELECT couleur, position, archive_le FROM public.agendas_btp`)).rows).toEqual([{ couleur: '#2563EB', position: 0, archive_le: null }])
    expect(await evenement('titre, date, heure_debut', `'Visite', '2026-12-16', '09:00'`)).toBeNull()
    expect((await db.query(`SELECT type, statut, journee_entiere, rappel_minutes FROM public.evenements_agenda_btp`)).rows)
      .toEqual([{ type: 'rdv_physique', statut: 'prevu', journee_entiere: false, rappel_minutes: null }])
  })

  it('refuse ce que la route refuse aussi : type, statut, heures, rappel, couleur, longueurs', async () => {
    expect(await evenement('type, titre, date, heure_debut', `'visio', 'X', '2026-12-16', '09:00'`)).toBe('23514')
    expect(await evenement('statut, titre, date, heure_debut', `'reporte', 'X', '2026-12-16', '09:00'`)).toBe('23514')
    expect(await evenement('titre, date', `'Sans heure', '2026-12-16'`)).toBe('23514')
    expect(await evenement('titre, date, heure_debut, heure_fin', `'X', '2026-12-16', '10:00', '09:00'`)).toBe('23514')
    expect(await evenement('titre, date, journee_entiere', `'Séminaire', '2026-12-16', true`)).toBeNull()
    expect(await evenement('titre, date, heure_debut, rappel_minutes', `'X', '2026-12-16', '09:00', 20000`)).toBe('23514')
    expect(await evenement('titre, date, heure_debut', `'   ', '2026-12-16', '09:00'`)).toBe('23514')
    expect(await evenement('titre, date, heure_debut, telephone', `'X', '2026-12-16', '09:00', '${'1'.repeat(41)}'`)).toBe('23514')
    expect(await echec(`INSERT INTO public.agendas_btp (owner_id, nom, couleur) VALUES ('${SOCIETE}', 'X', 'bleu')`)).toBe('23514')
    expect(await echec(`INSERT INTO public.agendas_btp (owner_id, nom) VALUES ('${SOCIETE}', '${'x'.repeat(61)}')`)).toBe('23514')
    // Un agenda qui n'existe pas, un compte qui n'existe pas : refusés (clés étrangères).
    expect(await echec(`INSERT INTO public.evenements_agenda_btp (owner_id, agenda_id, titre, date, heure_debut) VALUES ('${SOCIETE}', '${randomUUID()}', 'X', '2026-12-16', '09:00')`)).toBe('23503')
    expect(await echec(`INSERT INTO public.agendas_btp (owner_id, nom) VALUES ('${randomUUID()}', 'X')`)).toBe('23503')
  })

  it('un chantier supprimé ne supprime pas le rendez-vous qui le cite, et ne bloque pas la suppression', async () => {
    await db.exec(`
      INSERT INTO public.evenements_agenda_btp (owner_id, agenda_id, titre, date, heure_debut, chantier_id) VALUES ('${SOCIETE}', '${AGENDA}', 'Réunion de chantier', '2026-12-16', '09:00', '${CHANTIER}');
      DELETE FROM public.chantiers_btp WHERE id = '${CHANTIER}';
    `)
    expect((await db.query(`SELECT count(*)::int AS n FROM public.evenements_agenda_btp`)).rows).toEqual([{ n: 1 }])
  })

  it('RLS active sans policy, aucun droit pour anon ni authenticated ; le service role écrit', async () => {
    for (const table of TABLES) {
      expect((await db.query(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.${table}'::regclass`)).rows).toEqual([{ relrowsecurity: true }])
      expect((await db.query(`SELECT count(*)::int AS n FROM pg_policies WHERE tablename = '${table}'`)).rows).toEqual([{ n: 0 }])
      const droits = await db.query(`
        SELECT r.role, d.droit, has_table_privilege(r.role, 'public.${table}', d.droit) AS accorde
        FROM (VALUES ('anon'), ('authenticated')) AS r(role), (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) AS d(droit)`)
      expect(droits.rows.filter((r) => (r as { accorde: boolean }).accorde)).toEqual([])
      expect((await db.query(`SELECT has_table_privilege('service_role', 'public.${table}', 'INSERT') AS ok`)).rows).toEqual([{ ok: true }])
    }
  })

  it('rejouable : relancée, elle ne change rien et ne double aucun index', async () => {
    await evenement('titre, date, heure_debut', `'Visite', '2026-12-16', '09:00'`)
    const index = async () => JSON.stringify((await db.query(`SELECT indexname FROM pg_indexes WHERE tablename IN ('agendas_btp', 'evenements_agenda_btp') ORDER BY 1`)).rows)
    const avant = await index()
    await db.exec(MIGRATION)
    expect(await index()).toBe(avant)
    expect((await db.query(`SELECT titre FROM public.evenements_agenda_btp`)).rows).toEqual([{ titre: 'Visite' }])
    expect((await db.query(`SELECT nom FROM public.agendas_btp`)).rows).toEqual([{ nom: 'Agenda du gérant' }])
  })

  it('ne touche à aucune table existante', async () => {
    expect((await db.query(`SELECT id, titre, statut FROM public.chantiers_btp`)).rows).toEqual([{ id: CHANTIER, titre: 'Moradia', statut: 'En cours' }])
    expect((await db.query(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.chantiers_btp'::regclass`)).rows).toEqual([{ relrowsecurity: false }])
  })
})

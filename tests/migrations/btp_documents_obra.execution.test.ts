// @vitest-environment node
// tests/migrations/btp_documents_obra.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261218_documents_obra_btp.sql sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ; aucune
// base distante), en un seul exec comme l'éditeur SQL de Supabase. La base de départ n'a que les rôles Supabase,
// auth.users, une obra (chantiers_btp, propriétaire en cascade comme en production) et la table des seaux de Storage.
// Données fictives.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'
import { traduireErreurBase } from '@/lib/btp/erreurs-base-btp'

const MIGRATION = lireMigrationQr('20261218_documents_obra_btp.sql')
const SOCIETE = randomUUID()
const OBRA = randomUUID()

let db: PGlite

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(`
    CREATE TABLE public.chantiers_btp (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      titre text NOT NULL
    );
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    INSERT INTO auth.users (id) VALUES ('${SOCIETE}');
    INSERT INTO public.chantiers_btp (id, owner_id, titre) VALUES ('${OBRA}', '${SOCIETE}', 'Moradia Gaia');
  `)
  await db.exec(MIGRATION)
}, 120_000) // PGlite démarre lentement quand plusieurs fichiers de test tournent en même temps.
afterEach(async () => { await db.close() })

const erreur = async (sql: string) => {
  try {
    await db.exec(sql)
    return null
  } catch (e) {
    return erreurPg(e)
  }
}
const codeErreur = async (sql: string) => (await erreur(sql))?.code ?? null

/** Document valide, avec des colonnes remplacées : `{ taille: '0' }` → taille 0. */
const insererDocument = (remplacements: Record<string, string> = {}) => {
  const colonnes: Record<string, string> = {
    owner_id: `'${SOCIETE}'`, chantier_id: `'${OBRA}'`, categorie: `'materiais'`, titre: `'Lista de materiais'`,
    chemin: `'${SOCIETE}/${OBRA}_${randomUUID()}.pdf'`, nom_fichier: `'lista.pdf'`, type_mime: `'application/pdf'`,
    taille: '2048', depose_par: `'${SOCIETE}'`, ...remplacements,
  }
  return codeErreur(`INSERT INTO public.documents_obra_btp (${Object.keys(colonnes).join(', ')}) VALUES (${Object.values(colonnes).join(', ')})`)
}
const compter = async (table: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n

describe('migration 20261218 — documents d’obra pour l’équipe', () => {
  it('crée la table vide et un seau privé de 10 Mio (PDF et images)', async () => {
    expect(await compter('public.documents_obra_btp')).toBe(0)
    expect(await insererDocument()).toBeNull()
    expect((await db.query('SELECT categorie, created_at IS NOT NULL AS cree FROM public.documents_obra_btp')).rows)
      .toEqual([{ categorie: 'materiais', cree: true }])
    expect((await db.query('SELECT public, file_size_limit::int AS taille, allowed_mime_types FROM storage.buckets WHERE id = \'documents-obra\'')).rows)
      .toEqual([{ public: false, taille: 10485760, allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] }])
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'documents_obra_btp'")).rows[0].n).toBe(11)
  })

  it('serveur seul : RLS active sans policy, aucun droit pour anon ni authenticated', async () => {
    expect((await db.query<{ rls: boolean }>("SELECT relrowsecurity AS rls FROM pg_class WHERE oid = 'public.documents_obra_btp'::regclass")).rows[0].rls).toBe(true)
    for (const role of ['anon', 'authenticated']) {
      for (const droit of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        const { rows } = await db.query<{ ok: boolean }>(`SELECT has_table_privilege('${role}', 'public.documents_obra_btp', '${droit}') AS ok`)
        expect(rows[0].ok, `${role} ${droit}`).toBe(false)
      }
    }
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_policies WHERE tablename = 'documents_obra_btp'")).rows[0].n).toBe(0)
  })

  it('refuse ce que la route refuse aussi', async () => {
    expect(await insererDocument({ categorie: `'fiche_paie'` })).toBe('23514')
    expect(await insererDocument({ type_mime: `'image/gif'` })).toBe('23514')
    expect(await insererDocument({ taille: '0' })).toBe('23514')
    expect(await insererDocument({ taille: '10485761' })).toBe('23514')
    expect(await insererDocument({ titre: `''` })).toBe('23514')
    expect(await insererDocument({ titre: `'${'x'.repeat(161)}'` })).toBe('23514')
    expect(await insererDocument({ nom_fichier: `''` })).toBe('23514')
    expect(await insererDocument({ chemin: `'a/b/c.pdf'` })).toBeNull()
    expect(await insererDocument({ chemin: `'a/b/c.pdf'` })).toBe('23505')
    // Société ou obra inexistante : clés étrangères.
    expect(await insererDocument({ owner_id: `'${randomUUID()}'` })).toBe('23503')
    expect(await insererDocument({ chantier_id: `'${randomUUID()}'` })).toBe('23503')
  })

  it('une obra qui porte des documents ne se supprime pas, avec un message clair ; sans documents, si', async () => {
    await insererDocument()
    const refus = await erreur(`DELETE FROM public.chantiers_btp WHERE id = '${OBRA}'`)
    expect(refus?.code).toBe('23503')
    // Le message de PostgreSQL nomme la table qui retient l'obra (« on table "documents_obra_btp" »).
    expect(traduireErreurBase({ code: refus?.code, message: refus?.message }, 'delete', 'chantiers_btp')).toEqual({
      status: 409,
      message: 'Ce chantier ne peut pas être supprimé : des documents pour l\'équipe y sont rattachés ; retirez-les d\'abord (bouton « Documents pour l\'équipe »).',
    })
    await db.exec('DELETE FROM public.documents_obra_btp')
    expect(await codeErreur(`DELETE FROM public.chantiers_btp WHERE id = '${OBRA}'`)).toBeNull()
  })

  it('compte de la société supprimé : ses obras et leurs documents partent ensemble, sans erreur', async () => {
    await insererDocument()
    await insererDocument({ categorie: `'planeamento'` })
    expect(await codeErreur(`DELETE FROM auth.users WHERE id = '${SOCIETE}'`)).toBeNull()
    expect(await compter('public.documents_obra_btp')).toBe(0)
    expect(await compter('public.chantiers_btp')).toBe(0)
  })

  it('rejouable sans erreur ni doublon', async () => {
    await insererDocument()
    await db.exec(MIGRATION)
    expect(await compter('public.documents_obra_btp')).toBe(1)
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM storage.buckets WHERE id = 'documents-obra'")).rows[0].n).toBe(1)
  })
})

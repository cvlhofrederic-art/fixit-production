// @vitest-environment node
// tests/migrations/btp_contas.execution.test.ts
//
// EXÉCUTION RÉELLE de 20261204c_btp_contas.sql sur un vrai PostgreSQL (PGlite, WebAssembly, en mémoire ; aucune base
// distante), en un seul exec comme l'éditeur SQL de Supabase. La base de départ n'a que les rôles Supabase, auth.users,
// une fiche employé (membres_btp), une obra (chantiers_btp) et la table des seaux de Storage. Données fictives.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg, lireMigrationQr } from '../helpers/pglite-signalements'

const MIGRATION = lireMigrationQr('20261204c_btp_contas.sql')
const SOCIETE = randomUUID()
const SALARIE = randomUUID()
const FICHE = randomUUID()
const OBRA = randomUUID()

let db: PGlite

beforeEach(async () => {
  db = new PGlite()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  await db.exec(`
    CREATE TABLE public.membres_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, prenom text);
    CREATE TABLE public.chantiers_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, titre text NOT NULL);
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    INSERT INTO auth.users (id) VALUES ('${SOCIETE}'), ('${SALARIE}');
    INSERT INTO public.membres_btp (id, owner_id, prenom) VALUES ('${FICHE}', '${SOCIETE}', 'João');
    INSERT INTO public.chantiers_btp (id, owner_id, titre) VALUES ('${OBRA}', '${SOCIETE}', 'Moradia Gaia');
  `)
  await db.exec(MIGRATION)
})
afterEach(async () => { await db.close() })

const codeErreur = async (sql: string) => {
  try {
    await db.exec(sql)
    return null
  } catch (e) {
    return erreurPg(e).code
  }
}

/** Conta valide, avec des colonnes remplacées : `{ valeur: '0' }` → valeur 0. */
const insererConta = (remplacements: Record<string, string> = {}) => {
  const colonnes: Record<string, string> = {
    owner_id: `'${SOCIETE}'`, auteur_id: `'${SALARIE}'`, membre_id: `'${FICHE}'`, nom_employe: `'João'`,
    date_depense: `'2026-12-03'`, categorie: `'peage'`, valeur: '12.40', chantier_id: `'${OBRA}'`, ...remplacements,
  }
  return codeErreur(`INSERT INTO public.contas_btp (${Object.keys(colonnes).join(', ')}) VALUES (${Object.values(colonnes).join(', ')})`)
}

const idConta = async () => (await db.query<{ id: string }>('SELECT id FROM public.contas_btp LIMIT 1')).rows[0].id
const insererFichier = (contaId: string, remplacements: Record<string, string> = {}) => {
  const colonnes: Record<string, string> = {
    conta_id: `'${contaId}'`, owner_id: `'${SOCIETE}'`, chemin: `'${SOCIETE}/${contaId}/${randomUUID()}.jpg'`,
    nom_fichier: `'talao.jpg'`, type_mime: `'image/jpeg'`, taille: '2048', ...remplacements,
  }
  return codeErreur(`INSERT INTO public.contas_btp_fichiers (${Object.keys(colonnes).join(', ')}) VALUES (${Object.values(colonnes).join(', ')})`)
}
const compter = async (table: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n

describe('migration 20261204c — contas BTP', () => {
  it('crée les deux tables vides et un seau privé de 10 Mio (PDF et images)', async () => {
    expect(await compter('contas_btp')).toBe(0)
    expect(await compter('contas_btp_fichiers')).toBe(0)
    expect(await insererConta()).toBeNull()
    expect((await db.query('SELECT paye_par, rembourse_le, valeur::text AS valeur, created_at IS NOT NULL AS cree FROM public.contas_btp')).rows)
      .toEqual([{ paye_par: 'societe', rembourse_le: null, valeur: '12.40', cree: true }])
    expect((await db.query('SELECT public, file_size_limit::int AS taille, allowed_mime_types FROM storage.buckets WHERE id = \'contas-btp\'')).rows)
      .toEqual([{ public: false, taille: 10485760, allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] }])
  })

  it('serveur seul : RLS active sans policy, aucun droit pour anon ni authenticated', async () => {
    for (const table of ['contas_btp', 'contas_btp_fichiers']) {
      expect((await db.query<{ rls: boolean }>(`SELECT relrowsecurity AS rls FROM pg_class WHERE oid = 'public.${table}'::regclass`)).rows[0].rls).toBe(true)
      for (const role of ['anon', 'authenticated']) {
        for (const droit of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
          const { rows } = await db.query<{ ok: boolean }>(`SELECT has_table_privilege('${role}', 'public.${table}', '${droit}') AS ok`)
          expect(rows[0].ok, `${role} ${droit} ${table}`).toBe(false)
        }
      }
    }
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_policies WHERE tablename LIKE 'contas_btp%'")).rows[0].n).toBe(0)
  })

  it('refuse ce que la route refuse aussi', async () => {
    expect(await insererConta({ categorie: `'bebidas'` })).toBe('23514')
    expect(await insererConta({ valeur: '0' })).toBe('23514')
    expect(await insererConta({ valeur: '-1' })).toBe('23514')
    expect(await insererConta({ valeur: '100000000' })).toBe('22003')
    expect(await insererConta({ nom_employe: `'   '` })).toBe('23514')
    expect(await insererConta({ date_depense: `'1999-12-31'` })).toBe('23514')
    expect(await insererConta({ paye_par: `'cliente'` })).toBe('23514')
    expect(await insererConta({ fournisseur: `'${'x'.repeat(121)}'` })).toBe('23514')
    expect(await insererConta({ description: `'${'x'.repeat(501)}'` })).toBe('23514')
    // Un remboursement n'existe que pour une dépense avancée par l'employé.
    expect(await insererConta({ rembourse_le: `'2026-12-04'` })).toBe('23514')
    expect(await insererConta({ paye_par: `'employe'`, rembourse_le: `'2026-12-04'` })).toBeNull()
    // Société inexistante, fiche ou obra inexistante : clés étrangères.
    expect(await insererConta({ owner_id: `'${randomUUID()}'` })).toBe('23503')
    expect(await insererConta({ membre_id: `'${randomUUID()}'` })).toBe('23503')
    expect(await insererConta({ chantier_id: `'${randomUUID()}'` })).toBe('23503')
  })

  it('justificatifs : type, taille (10 Mio au plus), chemin unique', async () => {
    await insererConta()
    const conta = await idConta()
    expect(await insererFichier(conta, { type_mime: `'text/html'` })).toBe('23514')
    expect(await insererFichier(conta, { taille: '0' })).toBe('23514')
    expect(await insererFichier(conta, { taille: '10485761' })).toBe('23514')
    expect(await insererFichier(conta, { nom_fichier: `''` })).toBe('23514')
    expect(await insererFichier(conta, { chemin: `'a/b/c.jpg'` })).toBeNull()
    expect(await insererFichier(conta, { chemin: `'a/b/c.jpg'` })).toBe('23505')
    expect(await insererFichier(randomUUID())).toBe('23503')
  })

  it('suppressions : la conta emporte ses justificatifs ; fiche ou obra supprimée → conta gardée, lien vidé', async () => {
    await insererConta()
    const conta = await idConta()
    await insererFichier(conta)
    await db.exec(`DELETE FROM public.membres_btp WHERE id = '${FICHE}'; DELETE FROM public.chantiers_btp WHERE id = '${OBRA}';`)
    expect((await db.query('SELECT membre_id, chantier_id, nom_employe FROM public.contas_btp')).rows)
      .toEqual([{ membre_id: null, chantier_id: null, nom_employe: 'João' }])
    await db.exec(`DELETE FROM public.contas_btp WHERE id = '${conta}'`)
    expect(await compter('contas_btp_fichiers')).toBe(0)
  })

  it('compte de l’employé supprimé : la conta reste à la société ; compte de la société supprimé : tout part', async () => {
    await insererConta()
    await insererFichier(await idConta())
    await db.exec(`DELETE FROM auth.users WHERE id = '${SALARIE}'`)
    expect(await compter('contas_btp')).toBe(1)
    await db.exec(`DELETE FROM auth.users WHERE id = '${SOCIETE}'`)
    expect(await compter('contas_btp')).toBe(0)
    expect(await compter('contas_btp_fichiers')).toBe(0)
  })

  it('rejouable sans erreur ni doublon', async () => {
    await insererConta()
    await db.exec(MIGRATION)
    expect(await compter('contas_btp')).toBe(1)
    expect((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM storage.buckets WHERE id = 'contas-btp'")).rows[0].n).toBe(1)
  })
})

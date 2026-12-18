// @vitest-environment node
// tests/migrations/audit_logs_cleanup.execution.test.ts
//
// Purge planifiée du journal de sécurité (supabase/migrations/20261128_audit_logs_cleanup.sql), relevé de la production
// du 28/11/2026 : la page publique de suppression du compte promet un journal gardé 1 an, mais aucune tâche pg_cron ne
// purge public.audit_logs en production (la tâche audit_logs_cleanup de la migration 042 n'y existe pas).
// EXÉCUTÉE sur un vrai PostgreSQL (PGlite, en mémoire ; aucune base distante), en un seul envoi comme l'éditeur SQL :
// - avec le cron.schedule simulé de la CI (code-quality.yml, lu dans le fichier) : la migration passe, deux fois ;
// - avec un pg_cron simulé qui garde ses tâches par nom (upsert, comme pg_cron : « This will replace the existing job via
//   upsert », https://supabase.com/docs/guides/cron/quickstart) : une seule tâche audit_logs_cleanup, chaque dimanche à
//   3 h, même rejouée ; sa commande, exécutée, n'efface que les lignes de plus d'un an ;
// - sans pg_cron (ni schéma ni fonction) : un avertissement, aucune erreur ;
// - l'en-tête dit qui l'applique, quand, et avant quelle date.

import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lireMigrationQr } from '../helpers/pglite-signalements'

const MIGRATION = '20261128_audit_logs_cleanup.sql'
const sql = lireMigrationQr(MIGRATION)

/** Stub de pg_cron de la CI (étape « Stub des schémas Supabase » de code-quality.yml), lu tel quel. */
function stubCronDeLaCi(): string {
  const workflow = readFileSync(join(process.cwd(), '.github/workflows/code-quality.yml'), 'utf8').replace(/\r\n/g, '\n')
  const lignes = workflow.split('\n').map((l) => l.trim()).filter((l) => /^CREATE (SCHEMA IF NOT EXISTS cron|OR REPLACE FUNCTION cron\.)/.test(l))
  expect(lignes).toHaveLength(3)
  return lignes.join('\n')
}

/** pg_cron simulé : cron.job, et cron.schedule qui remplace une tâche de même nom (upsert). */
const PG_CRON_SIMULE = `
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text, active boolean DEFAULT true);
CREATE FUNCTION cron.schedule(job_name text, schedule text, command text) RETURNS bigint LANGUAGE sql AS $$
  INSERT INTO cron.job (jobname, schedule, command) VALUES (job_name, schedule, command)
  ON CONFLICT (jobname) DO UPDATE SET schedule = excluded.schedule, command = excluded.command
  RETURNING jobid
$$;
`

/** Journal de sécurité réduit à ce que la purge lit (migration 042). */
const JOURNAL = 'CREATE TABLE public.audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());'

async function avecBase<T>(preparation: string, essai: (db: PGlite) => Promise<T>): Promise<T> {
  const db = await PGlite.create()
  try {
    if (preparation) await db.exec(preparation)
    return await essai(db)
  } finally {
    await db.close()
  }
}

describe('migration 20261128 : purge à un an du journal de sécurité (audit_logs_cleanup)', () => {
  it('l’en-tête : à appliquer par Frédéric en production, avant de donner l’adresse de la page à Google Play, au plus tard avant le 19/03/2027', () => {
    const entete = sql.slice(0, sql.indexOf('DO $outer$')).replace(/\s*\n--\s*/g, ' ')
    expect(entete).toContain('À APPLIQUER PAR FRÉDÉRIC EN PRODUCTION')
    expect(entete).toContain('AVANT de donner à Google Play l\'adresse de la page publique de suppression du compte')
    expect(entete).toContain('au plus tard avant le 19/03/2027')
    expect(entete).toContain('La tâche audit_logs_cleanup de la migration 042 n\'existe pas en production')
  })

  it('CI (code-quality.yml) : la migration passe avec son cron.schedule simulé, et se rejoue', async () => {
    await avecBase(`${stubCronDeLaCi()}\n${JOURNAL}`, async (db) => {
      await db.exec(sql)
      await db.exec(sql)
    })
  })

  it('pg_cron : une seule tâche audit_logs_cleanup, chaque dimanche à 3 h, même rejouée ; sa commande n’efface que les lignes de plus d’un an', async () => {
    await avecBase(`${PG_CRON_SIMULE}\n${JOURNAL}`, async (db) => {
      await db.exec(sql)
      await db.exec(sql)
      const { rows } = await db.query<{ jobname: string; schedule: string; command: string; active: boolean }>('SELECT jobname, schedule, command, active FROM cron.job')
      expect(rows).toHaveLength(1)
      const [tache] = rows
      expect(tache).toMatchObject({ jobname: 'audit_logs_cleanup', schedule: '0 3 * * 0', active: true })
      expect(tache.command).toBe("DELETE FROM public.audit_logs WHERE created_at < NOW() - INTERVAL '1 year'")
      await db.exec(`
        INSERT INTO public.audit_logs (action, created_at) VALUES
          ('EXPORT_DATA', now() - interval '1 year 1 day'),
          ('DELETE_ACCOUNT', now() - interval '400 days'),
          ('EXPORT_DATA', now() - interval '364 days'),
          ('DELETE_ACCOUNT', now());
      `)
      await db.exec(tache.command)
      const restantes = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.audit_logs')
      expect(restantes.rows[0].n).toBe(2)
      const plusAncienne = await db.query<{ ok: boolean }>("SELECT min(created_at) > now() - interval '1 year' AS ok FROM public.audit_logs")
      expect(plusAncienne.rows[0].ok).toBe(true)
    })
  })

  it('sans pg_cron (ni schéma ni fonction) : un avertissement, aucune erreur, aucune autre écriture', async () => {
    await avecBase(JOURNAL, async (db) => {
      const avertissements: string[] = []
      await db.exec(sql, { onNotice: (avis) => { avertissements.push(avis.message ?? '') } })
      expect(avertissements).toHaveLength(1)
      expect(avertissements[0]).toMatch(/^pg_cron indisponible : purge du journal de sécurité \(audit_logs_cleanup\) non planifiée/)
      const schemas = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_namespace WHERE nspname = 'cron'")
      expect(schemas.rows[0].n).toBe(0)
    })
  })

  it('pg_cron sans la fonction (schéma présent) : un avertissement, aucune erreur', async () => {
    await avecBase(`CREATE SCHEMA cron;\n${JOURNAL}`, async (db) => {
      const avertissements: string[] = []
      await db.exec(sql, { onNotice: (avis) => { avertissements.push(avis.message ?? '') } })
      expect(avertissements).toHaveLength(1)
      expect(avertissements[0]).toMatch(/^pg_cron indisponible/)
    })
  })
})

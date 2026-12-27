// Aides communes des tests des droits de lecture de public.profiles_artisan : migrations 20261115 (visiteurs sans compte)
// et 20261219 (comptes connectés), exécutées sur PGlite ou lues par les tests statiques.

import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'
import { join } from 'path'

/** Texte d'une migration du dépôt, sans BOM, en fins de ligne LF. */
export function lireMigration(fichier: string): string {
  let texte = readFileSync(join(process.cwd(), 'supabase/migrations', fichier), 'utf-8')
  if (texte.charCodeAt(0) === 0xfeff) texte = texte.slice(1)
  return texte.replace(/\r\n/g, '\n')
}

/** Tableau `<nom> constant text[] := array[…]` d'une migration : ses noms de colonnes, dans l'ordre. */
export function tableauDeMigration(migration: string, nom: string): string[] {
  const tableau = new RegExp(`${nom} constant text\\[\\] := array\\[([\\s\\S]*?)\\];`).exec(migration)
  if (!tableau) throw new Error(`tableau ${nom} absent de la migration`)
  return [...tableau[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
}

/** Requête sous un rôle, comme PostgREST (SET ROLE), puis retour au superutilisateur. */
export async function enTantQue(db: PGlite, role: string, sql: string) {
  await db.exec(`SET ROLE ${role}`)
  try {
    return await db.query<Record<string, unknown>>(sql)
  } finally {
    await db.exec('RESET ROLE')
  }
}

/** Colonnes de public.profiles_artisan que ce rôle peut lire, triées. */
export async function colonnesLisibles(db: PGlite, role: string): Promise<string[]> {
  const { rows } = await db.query<{ colonne: string }>(
    `SELECT column_name AS colonne FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles_artisan'
        AND has_column_privilege($1, 'public.profiles_artisan', column_name, 'SELECT')
      ORDER BY column_name`, [role])
  return rows.map((r) => r.colonne)
}

// tests/helpers/schema-suppression-compte.ts
//
// Schéma réduit de la production, pour EXÉCUTER sous PGlite (vrai PostgreSQL en WebAssembly, en mémoire ; aucune base
// distante) la procédure du support (docs/conformite/sentry-alerts.md, « Suppression faite à la main ») et les migrations
// supabase/migrations/20261128b_profiles_artisan_user_id_set_null.sql et 20261128c_suppression_compte_avis_rapports_messages.sql :
// - les clés étrangères données (relevé de la production du 28/11/2026, tests/helpers/cles-suppression-compte.ts), avec
//   leur action à la suppression ;
// - public.profiles_artisan avec ses 90 colonnes de la production (tests/helpers/colonnes-profiles-artisan.ts) et
//   public.chantiers_btp avec ses 25 (relevé du 28/11/2026), ni plus ni moins : une requête qui nomme une colonne absente
//   de la production y échoue (42703), comme en production ;
// - chaque autre table n'a que les colonnes que ces clés et les requêtes données nomment ;
// - auth.users (id, email, raw_user_meta_data, raw_app_meta_data : colonnes de l'auth de Supabase), storage.objects
//   (seau, nom, date).
// Les requêtes sont lues dans la procédure et lancées telles quelles, en un seul envoi chacune, comme dans l'éditeur SQL
// de Supabase (transaction implicite : une erreur annule tout). Aucune donnée réelle.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COLONNES_CHANTIERS_BTP_PRODUCTION, type CleEtrangere } from './cles-suppression-compte'
import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from './colonnes-profiles-artisan'

/** Procédure du support, fins de ligne ramenées à LF. */
export const PROCEDURE = readFileSync(join(process.cwd(), 'docs/conformite/sentry-alerts.md'), 'utf8').replace(/\r\n/g, '\n')

/** Bloc SQL qui suit le premier repère donné dans la procédure (à partir de `depuis`, s'il est donné). */
export function blocSql(titre: string, depuis = 0): string {
  const debut = PROCEDURE.indexOf(titre, depuis)
  if (debut < 0) throw new Error(`${titre} introuvable dans la procédure`)
  const ouverture = PROCEDURE.indexOf('```sql', debut)
  return PROCEDURE.slice(ouverture + '```sql'.length, PROCEDURE.indexOf('```', ouverture + 1))
}

/** Blocs SQL d'une section de la procédure, entre deux titres. */
export function blocsSqlDeLaSection(debut: string, fin: string): string[] {
  const i = PROCEDURE.indexOf(debut)
  const j = PROCEDURE.indexOf(fin, i + 1)
  if (i < 0 || j < 0) throw new Error(`Section ${debut} introuvable dans la procédure`)
  return [...PROCEDURE.slice(i, j).matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql)
}

/** Requête de la procédure pour ce compte, cette fiche (`''` sans fiche), cette société, ce chemin et cette adresse. */
export function pour(sql: string, valeurs: { compte?: string; fiche?: string; societe?: string; chemin?: string; adresse?: string }): string {
  return sql
    .replaceAll("'<compte>'", `'${valeurs.compte ?? ''}'`)
    .replaceAll("'<fiche>'", `'${valeurs.fiche ?? ''}'`)
    .replaceAll("'<societe>'", `'${valeurs.societe ?? ''}'`)
    .replaceAll('<chemin>', valeurs.chemin ?? '')
    .replaceAll("'<adresse>'", `'${valeurs.adresse ?? ''}'`)
}

export const ACTION_SQL: Record<CleEtrangere['action'], string> = {
  cascade: 'CASCADE', restrict: 'RESTRICT', 'aucune action': 'NO ACTION', 'set null': 'SET NULL',
}

/** Tables dont les colonnes sont celles de la production : les requêtes n'y ajoutent rien. */
const COLONNES_FIXES: ReadonlyMap<string, readonly string[]> = new Map([
  ['profiles_artisan', COLONNES_PROFILES_ARTISAN_PRODUCTION],
  ['chantiers_btp', COLONNES_CHANTIERS_BTP_PRODUCTION],
])

/** Type d'une colonne du schéma réduit : identifiants et clés en uuid, textes, et les quelques autres. */
function typeDe(table: string, colonne: string): string {
  if (table === 'profiles_artisan') {
    if (colonne === 'active') return 'boolean DEFAULT true'
    // Note de la fiche, que tient POST /api/reviews (relevé de la production du 28/11/2026 : numeric et integer).
    if (colonne === 'rating_avg') return 'numeric'
    if (colonne === 'rating_count') return 'integer'
    return ['user_id', 'referral_parrain_id'].includes(colonne) ? 'uuid' : 'text'
  }
  if (table === 'booking_reviews' && colonne === 'rating') return 'integer' // relevé du 28/11/2026 : integer NOT NULL
  if (table === 'chantiers_btp') {
    if (colonne === 'owner_id') return 'uuid'
    if (colonne === 'membres_ids') return "uuid[] NOT NULL DEFAULT '{}'::uuid[]" // migration 20261116
    if (colonne === 'sous_taches') return "jsonb NOT NULL DEFAULT '[]'::jsonb" // migration 063
    if (colonne === 'alerte_meteo') return 'boolean NOT NULL DEFAULT false' // migration 20261126b
    if (colonne === 'equipe_par_jour') return "jsonb NOT NULL DEFAULT '{}'::jsonb" // migration 20261128f
    if (colonne === 'jours_travail') return "jsonb NOT NULL DEFAULT '{}'::jsonb" // migration 20261130
    return 'text'
  }
  if (table === 'user_storage') return { key: 'text', value: 'jsonb' }[colonne] ?? 'uuid'
  if (colonne === 'attachment_url') return 'text'
  if (colonne === 'metadata') return 'jsonb' // conversation_messages.metadata (côté d'un message, lib/messagerie-pro.ts)
  // Parrainage (migration 010 : adresses IP, identifiants de paiement, dates) et description d'un crédit, journal.
  if (/^(ip|ip_[a-z_]+|stripe_[a-z_]+|description|detail|type_evenement|type)$/.test(colonne)) return 'text'
  if (/^date_[a-z_]+$/.test(colonne)) return 'timestamptz'
  return 'uuid'
}

/**
 * Tables publiques du schéma réduit et leurs colonnes (id en plus) : celles des clés, celles que nomment les écritures et
 * les sous-requêtes des requêtes données (jamais pour profiles_artisan ni chantiers_btp, aux colonnes de la production)
 * et celles données en plus (une table sans clé, comme pt_fiscal_documents en production).
 */
export function colonnesDuSchema(
  clesDuSchema: readonly CleEtrangere[],
  requetes: readonly string[],
  tablesEnPlus: Readonly<Record<string, readonly string[]>> = {},
): Map<string, Set<string>> {
  const colonnes = new Map<string, Set<string>>([
    ...[...COLONNES_FIXES].map(([table, liste]) => [table, new Set(liste.filter((c) => c !== 'id'))] as const),
    ['user_storage', new Set(['user_id', 'key', 'value'])],
    ['booking_messages', new Set(['attachment_url'])],
  ])
  const ajouter = (table: string, colonne?: string) => {
    if (!colonnes.has(table)) colonnes.set(table, new Set())
    if (colonne && colonne !== 'id' && !COLONNES_FIXES.has(table)) colonnes.get(table)!.add(colonne)
  }
  for (const [table, liste] of Object.entries(tablesEnPlus)) for (const colonne of liste) ajouter(table, colonne)
  for (const c of clesDuSchema) {
    ajouter(c.table, c.colonne)
    if (c.cible !== 'auth.users') ajouter(c.cible)
  }
  for (const sql of requetes) {
    for (const [, table, colonne] of sql.matchAll(/(?:delete from|update) public\.([a-z_]+) (?:set [a-z_]+ = null )?where ([a-z_]+)/g)) ajouter(table, colonne)
    for (const [, table, colonne] of sql.matchAll(/from public\.([a-z_]+) (?:[a-z] )?where (?:[a-z]\.)?([a-z_]+)/g)) ajouter(table, colonne)
    for (const [, table, affectations] of sql.matchAll(/update public\.([a-z_]+) set ([\s\S]*?)\swhere /g)) {
      for (const [, colonne] of affectations.matchAll(/([a-z_]+) = /g)) ajouter(table, colonne)
    }
  }
  return colonnes
}

/** Contrainte de clé étrangère, nommée `nom` (jamais le nom canonique : la migration 20261128b ne le présume pas). */
export function contrainte(c: CleEtrangere, nom: string): string {
  return `ALTER TABLE public.${c.table} ADD CONSTRAINT ${nom} FOREIGN KEY (${c.colonne}) `
    + `REFERENCES ${c.cible === 'auth.users' ? 'auth.users' : `public.${c.cible}`}(id) ON DELETE ${ACTION_SQL[c.action]};`
}

/** Le schéma réduit, prêt à être exécuté ; les clés sont nommées cle_0, cle_1… dans l'ordre donné. */
export function schemaReduit(colonnes: ReadonlyMap<string, ReadonlySet<string>>, clesDuSchema: readonly CleEtrangere[]): string {
  const tables = [...colonnes].map(([table, cols]) =>
    `CREATE TABLE public.${table} (id uuid PRIMARY KEY DEFAULT gen_random_uuid()${[...cols].map((c) => `, ${c} ${typeDe(table, c)}`).join('')});`)
  return [
    'CREATE SCHEMA auth;',
    'CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb);',
    'CREATE SCHEMA storage;',
    'CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, created_at timestamptz NOT NULL DEFAULT now());',
    ...tables,
    ...clesDuSchema.map((c, rang) => contrainte(c, `cle_${rang}`)),
  ].join('\n')
}

/** Noms qualifiés de toutes les tables du schéma réduit (pour les vider entre deux essais). */
export const tablesDuSchema = (colonnes: ReadonlyMap<string, ReadonlySet<string>>): string[] =>
  ['auth.users', 'storage.objects', ...[...colonnes.keys()].map((t) => `public.${t}`)]

/** Clés étrangères de la base, sous la forme du relevé (table, colonne, cible, action), triées. */
export const LECTURE_CLES_SQL = `
select c.conrelid::regclass::text as table_, a.attname as colonne, c.confrelid::regclass::text as cible,
       case c.confdeltype when 'c' then 'cascade' when 'n' then 'set null' when 'r' then 'restrict'
                          when 'a' then 'aucune action' else c.confdeltype::text end as action
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
where c.contype = 'f'
order by 1, 2, 3`

/** Clé du relevé ramenée à la forme de LECTURE_CLES_SQL (tables publiques sans leur schéma, comme regclass les écrit). */
export const formeLue = (c: CleEtrangere): string => `${c.table}.${c.colonne} → ${c.cible} (${c.action})`

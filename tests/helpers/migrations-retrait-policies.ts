// Lecture des migrations SQL du dépôt pour les tests d'une migration qui retire des policies RLS
// (20261104_rls_policies_roles_serveur, 20261207_syndic_coproprios_self_read_retrait…).
import { expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

export const DOSSIER_MIGRATIONS = join(process.cwd(), 'supabase/migrations')

/** SQL sans commentaires : une mention en commentaire ne compte pas comme instruction. */
export function sansCommentairesSql(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '')
}

/** Texte d'une migration du dépôt, commentaires retirés. */
export function lireMigrationSansCommentaires(fichier: string): string {
  return sansCommentairesSql(readFileSync(join(DOSSIER_MIGRATIONS, fichier), 'utf-8'))
}

export const echapperRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Fichiers de migration dans l'ordre d'application : nom de fichier, comme la CLI Supabase. */
export function fichiersMigrations(): string[] {
  return readdirSync(DOSSIER_MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
}

export interface InstructionPolicy {
  fichier: string
  verbe: 'CREATE' | 'ALTER' | 'DROP'
  /** « table.policy », en minuscules, sans le schéma public. */
  cle: string
  texte: string
}

/** Instructions CREATE / ALTER / DROP POLICY de tout le dépôt, dans l'ordre d'application. */
export function instructionsPolicies(): InstructionPolicy[] {
  const motif =
    /\b(CREATE|ALTER|DROP)\s+POLICY\s+(?:IF\s+EXISTS\s+)?(?:"([^"]+)"|(\w+))\s+ON\s+(?:public\.)?"?(\w+)"?[^;]*;/gi
  return fichiersMigrations().flatMap((fichier) =>
    [...lireMigrationSansCommentaires(fichier).matchAll(motif)].map((m) => ({
      fichier,
      verbe: m[1].toUpperCase() as InstructionPolicy['verbe'],
      cle: `${m[4].toLowerCase()}.${(m[2] ?? m[3]).toLowerCase()}`,
      texte: m[0],
    })),
  )
}

/**
 * Cas communs à une migration qui ne fait que retirer des policies : aucune policy créée ou modifiée, aucune
 * condition sur auth.users ou sur les métadonnées modifiables par l'utilisateur, les policies conservées non
 * visées, ni table, ni droits, ni activation de la RLS touchés, attente des verrous bornée.
 * À appeler dans un describe ; `lireSql` est lu au moment du test (fichier absent : chaîne vide).
 */
export function casRetraitSeul(lireSql: () => string, conservees: readonly string[]): void {
  it('ne crée ni ne modifie aucune policy (aucun remplacement)', () => {
    expect(lireSql()).not.toMatch(/\bCREATE\s+POLICY\b/i)
    expect(lireSql()).not.toMatch(/\bALTER\s+POLICY\b/i)
  })

  it('ne lit ni auth.users ni raw_user_meta_data', () => {
    expect(lireSql()).not.toMatch(/auth\.users/i)
    expect(lireSql()).not.toMatch(/raw_user_meta_data|user_metadata/i)
  })

  it.each(conservees)('ne touche pas à %s', (policy) => {
    expect(lireSql()).not.toMatch(new RegExp(`"${echapperRegex(policy)}"`, 'i'))
  })

  it('ne touche ni aux tables, ni aux droits, ni à l’activation de la RLS', () => {
    expect(lireSql()).not.toMatch(/\b(ALTER|DROP|CREATE)\s+TABLE\b/i)
    expect(lireSql()).not.toMatch(/\b(GRANT|REVOKE)\b/i)
    expect(lireSql()).not.toMatch(/ROW\s+LEVEL\s+SECURITY/i)
  })

  it('borne l’attente des verrous (DROP POLICY verrouille la table)', () => {
    expect(lireSql()).toMatch(/set\s+local\s+lock_timeout\s*=\s*'\d+s'\s*;/i)
  })
}

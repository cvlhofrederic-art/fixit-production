import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'

// Migration 20261207_syndic_coproprios_self_read_retrait.sql : retrait de la policy
// coproprios_self_read, dont la condition lit auth.users (non lisible par le rôle authenticated).
// Suite de 20261104_rls_policies_roles_serveur.sql (même motif pour audit_logs et documents_audit_log).

const DOSSIER = join(process.cwd(), 'supabase/migrations')
const FICHIER = '20261207_syndic_coproprios_self_read_retrait.sql'

/** SQL sans commentaires : une mention en commentaire ne compte pas comme instruction. */
function sansCommentaires(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '')
}

function lire(fichier: string): string {
  return sansCommentaires(readFileSync(join(DOSSIER, fichier), 'utf-8'))
}

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Policies de syndic_coproprios conservées : accès du cabinet et de son équipe.
const POLICIES_CONSERVEES = ['coproprios_owner_all', 'coproprios_team_select', 'coproprios_team_update']

describe(`Migration ${FICHIER}`, () => {
  it('existe', () => {
    expect(existsSync(join(DOSSIER, FICHIER))).toBe(true)
  })

  const sql = existsSync(join(DOSSIER, FICHIER)) ? lire(FICHIER) : ''

  it('retire coproprios_self_read sur public.syndic_coproprios (DROP POLICY IF EXISTS)', () => {
    expect(sql).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS\s+"coproprios_self_read"\s+ON\s+public\.syndic_coproprios\s*;/i)
  })

  it('ne crée ni ne modifie aucune policy (aucun remplacement)', () => {
    expect(sql).not.toMatch(/\bCREATE\s+POLICY\b/i)
    expect(sql).not.toMatch(/\bALTER\s+POLICY\b/i)
  })

  it('ne lit pas auth.users', () => {
    expect(sql).not.toMatch(/auth\.users/i)
  })

  it.each(POLICIES_CONSERVEES)('ne touche pas à %s', (policy) => {
    expect(sql).not.toMatch(new RegExp(`"${echapper(policy)}"`, 'i'))
  })

  it('ne touche ni aux tables, ni aux droits, ni à l’activation de la RLS', () => {
    expect(sql).not.toMatch(/\b(ALTER|DROP|CREATE)\s+TABLE\b/i)
    expect(sql).not.toMatch(/\b(GRANT|REVOKE)\b/i)
    expect(sql).not.toMatch(/ROW\s+LEVEL\s+SECURITY/i)
  })

  it('borne l’attente des verrous (DROP POLICY verrouille la table)', () => {
    expect(sql).toMatch(/set\s+local\s+lock_timeout\s*=\s*'\d+s'\s*;/i)
  })
})

describe('Base reconstruite depuis le dépôt', () => {
  // Ordre d'application : nom de fichier, comme la CLI Supabase.
  const fichiers = readdirSync(DOSSIER).filter((f) => f.endsWith('.sql')).sort()

  // Instructions CREATE / ALTER / DROP POLICY de tout le dépôt, dans l'ordre d'application.
  const MOTIF_POLICY =
    /\b(CREATE|ALTER|DROP)\s+POLICY\s+(?:IF\s+EXISTS\s+)?(?:"([^"]+)"|(\w+))\s+ON\s+(?:public\.)?"?(\w+)"?[^;]*;/gi
  const instructions = fichiers.flatMap((fichier) =>
    [...lire(fichier).matchAll(MOTIF_POLICY)].map((m) => ({
      fichier,
      verbe: m[1].toUpperCase(),
      cle: `${m[4].toLowerCase()}.${(m[2] ?? m[3]).toLowerCase()}`,
      texte: m[0],
    })),
  )

  it('la dernière instruction qui vise coproprios_self_read est le DROP de cette migration', () => {
    const visees = instructions.filter((i) => i.cle === 'syndic_coproprios.coproprios_self_read')
    expect(visees.at(-1)).toMatchObject({ fichier: FICHIER, verbe: 'DROP' })
  })

  it('aucune policy encore définie ne lit auth.users', () => {
    // État final de chaque policy = sa dernière instruction. Une policy est évaluée avec les droits
    // de l'utilisateur qui interroge la table : une condition sur auth.users ne peut pas servir au
    // rôle authenticated. Lire l'identité par auth.uid() ou auth.jwt(), ou passer par le serveur.
    const derniere = new Map<string, { fichier: string; verbe: string; texte: string }>()
    for (const i of instructions) derniere.set(i.cle, i)
    const fautives = [...derniere.entries()]
      .filter(([, i]) => i.verbe !== 'DROP' && /auth\.users/i.test(i.texte))
      .map(([cle, i]) => `${cle} (${i.fichier})`)
    expect(fautives).toEqual([])
  })
})

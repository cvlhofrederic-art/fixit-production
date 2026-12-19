// @vitest-environment node
// tests/migrations/profiles_artisan_lecture_comptes.execution.test.ts
//
// EXÉCUTION RÉELLE de la migration 20261219_profiles_artisan_lecture_comptes.sql (constat F1 du test d'intrusion simulé
// du 18/12/2026) sur un vrai PostgreSQL (PGlite, en mémoire, aucune base distante). Table reconstruite avec les 91
// colonnes de production, la politique de lecture des fiches actives, les droits par défaut de Supabase et la migration
// 20261115 déjà passée (visiteurs sans compte limités), comme en production. Vérifié :
//   - les listes du script sont celles du code (colonnes privées des tests, SELECT_PROPRE_FICHE du tableau de bord) ;
//   - avant : un compte connecté lit toutes les colonnes, Kbis et IBAN compris ;
//   - après, en deux passes (rejouable) : il ne lit plus que les colonnes du tableau de bord, toute colonne privée et
//     « * » sont refusés (42501), sa propre fiche se lit avec SELECT_PROPRE_FICHE, la politique des lignes tient, ses
//     écritures sans retour de colonne privée passent ; visiteurs sans compte et serveur inchangés ;
//   - un droit venu de PUBLIC, une colonne des écrans absente : le script s'arrête en erreur sans rien changer ;
//   - table absente : rien à faire, aucune erreur.
// Aucune donnée réelle : des fiches d'exemple.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'
import { join } from 'path'
import { COLONNES_LECTURE_ANONYME, COLONNES_PROPRE_FICHE, SELECT_PROPRE_FICHE } from '@/lib/fiche-publique'
import {
  COLONNES_PROFILES_ARTISAN_EN_ATTENTE,
  COLONNES_PROFILES_ARTISAN_PRIVEES,
  COLONNES_PROFILES_ARTISAN_PRODUCTION,
} from '../helpers/colonnes-profiles-artisan'
import { ECHAFAUDAGE_SUPABASE_SQL, erreurPg } from '../helpers/pglite-signalements'

const lireMigration = (fichier: string) => {
  let texte = readFileSync(join(process.cwd(), 'supabase/migrations', fichier), 'utf-8')
  if (texte.charCodeAt(0) === 0xfeff) texte = texte.slice(1)
  return texte.replace(/\r\n/g, '\n')
}
const MIGRATION = lireMigration('20261219_profiles_artisan_lecture_comptes.sql')
const MIGRATION_ANONYME = lireMigration('20261115_profiles_artisan_lecture_anonyme.sql')

/** Colonnes privées que les écrans du compte lisent encore (réponse automatique, assurance et activité des devis). */
const PRIVEES_GARDEES = ['auto_reply_message', 'insurance_number', 'type_activite']
const trier = (liste: readonly string[]) => [...liste].sort((a, b) => { if (a === b) return 0; return a < b ? -1 : 1 })

const tableauDuScript = (nom: string): string[] => {
  const tableau = MIGRATION.match(new RegExp(`${nom} constant text\\[\\] := array\\[([\\s\\S]*?)\\];`))
  expect(tableau).not.toBeNull()
  return [...(tableau?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
}

const TYPES: Record<string, string> = {
  id: 'uuid PRIMARY KEY', user_id: 'uuid', active: 'boolean', verified: 'boolean', auto_accept: 'boolean',
  categories: 'text[]', intervention_zones: 'jsonb', conditions_intervention: 'jsonb', paiement_modes: 'jsonb',
  kyc_checks: 'jsonb', rating_avg: 'numeric', rating_count: 'integer', zone_radius_km: 'integer',
  latitude: 'double precision', longitude: 'double precision', hourly_rate: 'numeric', last_seen_at: 'timestamptz',
}

const ID_FICHE = '4f0b7c1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b'
const ID_COMPTE = '550e8400-e29b-41d4-a716-446655440000'

const tableSql = (colonnes: readonly string[]) => `
CREATE TABLE public.profiles_artisan (
  ${colonnes.map((c) => `${c} ${TYPES[c] ?? 'text'}`).join(',\n  ')}
);
ALTER TABLE public.profiles_artisan ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view active artisan profiles" ON public.profiles_artisan FOR SELECT USING (active = true);
INSERT INTO public.profiles_artisan (id, user_id, active, verified, slug, company_name, phone, email, language, kbis_url,
  id_document_verso_url, paiement_modes, kyc_status, insurance_number, auto_reply_message, type_activite)
VALUES ('${ID_FICHE}', '${ID_COMPTE}', true, true, 'batiment-sud-exemple', 'BATIMENT SUD EXEMPLE', '04 00 00 00 00',
  'contact@batiment-sud.test', 'fr', 'exemple/kbis/exemple.pdf', 'exemple/identity-verso/exemple.png',
  '[{"type":"virement","iban":"IBAN-EXEMPLE"}]', 'approved', 'RC-EXEMPLE-0001', 'Bonjour, je vous réponds vite.', 'bic_services'),
  ('1b4e28ba-2fa1-11d2-883f-0016d3cca427', null, false, true, 'fiche-inactive', 'FICHE INACTIVE', null, null, 'fr', null,
  null, null, null, null, null, null);
`

// Table de production reconstruite : 91 colonnes (relevé repris dans tests/helpers/colonnes-profiles-artisan.ts).
const COLONNES_TABLE = [...COLONNES_PROFILES_ARTISAN_PRODUCTION, ...COLONNES_PROFILES_ARTISAN_EN_ATTENTE]

async function base(options: { table?: boolean; colonnes?: readonly string[] } = {}): Promise<PGlite> {
  const db = await PGlite.create()
  await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
  if (options.table !== false) {
    await db.exec(tableSql(options.colonnes ?? COLONNES_TABLE))
    await db.exec(MIGRATION_ANONYME)
  }
  return db
}

/** Requête sous un rôle, comme PostgREST (SET ROLE et identité du compte), puis retour au superutilisateur. */
async function enTantQue(db: PGlite, role: string, sql: string) {
  await db.exec(`SET ROLE ${role}`)
  try {
    return await db.query<Record<string, unknown>>(sql)
  } finally {
    await db.exec('RESET ROLE')
  }
}

async function colonnesLisibles(db: PGlite, role: string): Promise<string[]> {
  const { rows } = await db.query<{ colonne: string }>(
    `SELECT column_name AS colonne FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles_artisan'
        AND has_column_privilege($1, 'public.profiles_artisan', column_name, 'SELECT')
      ORDER BY column_name`, [role])
  return rows.map((r) => r.colonne)
}

describe('listes du script = listes du code', () => {
  it('colonnes_privees : les colonnes privées des tests, moins les trois que les écrans du compte lisent', () => {
    expect(trier(tableauDuScript('colonnes_privees'))).toEqual(
      trier(COLONNES_PROFILES_ARTISAN_PRIVEES.filter((c) => !PRIVEES_GARDEES.includes(c))),
    )
  })

  it('colonnes_ecrans : exactement SELECT_PROPRE_FICHE (tableau de bord et espace mobile)', () => {
    expect(tableauDuScript('colonnes_ecrans')).toEqual([...COLONNES_PROPRE_FICHE])
    expect(COLONNES_PROPRE_FICHE).toHaveLength(57)
  })

  it('le tableau de bord lit toutes les colonnes de production qui ne sont pas privées', () => {
    const privees = tableauDuScript('colonnes_privees')
    expect(trier(COLONNES_PROPRE_FICHE)).toEqual(trier(COLONNES_PROFILES_ARTISAN_PRODUCTION.filter((c) => !privees.includes(c))))
  })
})

describe('exécution sur une table reconstruite comme en production', () => {
  let db: PGlite

  beforeAll(async () => {
    db = await base()
  }, 60_000)

  afterAll(async () => {
    await db.close()
  })

  it('avant : un compte connecté lit toutes les colonnes, Kbis et IBAN compris', async () => {
    expect(await colonnesLisibles(db, 'authenticated')).toHaveLength(COLONNES_TABLE.length)
    const { rows } = await enTantQue(db, 'authenticated', 'SELECT kbis_url, paiement_modes FROM public.profiles_artisan')
    expect(rows).toEqual([{ kbis_url: 'exemple/kbis/exemple.pdf', paiement_modes: [{ type: 'virement', iban: 'IBAN-EXEMPLE' }] }])
  })

  it('deux passes sans erreur ; un compte connecté ne lit plus que les colonnes du tableau de bord', async () => {
    await db.exec(MIGRATION)
    await db.exec(MIGRATION)
    expect(await colonnesLisibles(db, 'authenticated')).toEqual(trier(COLONNES_PROPRE_FICHE))
  })

  it.each(['kbis_url', 'id_document_verso_url', 'paiement_modes', 'kyc_status', 'referral_code', 'subscription_tier', 'last_seen_at', '*'])(
    'compte connecté : SELECT %s refusé',
    async (colonne) => {
      const erreur = await enTantQue(db, 'authenticated', `SELECT ${colonne} FROM public.profiles_artisan`).then(() => null, erreurPg)
      expect(erreur?.code).toBe('42501')
    },
  )

  it('compte connecté : sa fiche se lit avec SELECT_PROPRE_FICHE, la politique des lignes tient', async () => {
    const { rows } = await enTantQue(db, 'authenticated',
      `SELECT ${SELECT_PROPRE_FICHE} FROM public.profiles_artisan WHERE user_id = '${ID_COMPTE}'`)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      company_name: 'BATIMENT SUD EXEMPLE',
      insurance_number: 'RC-EXEMPLE-0001',
      auto_reply_message: 'Bonjour, je vous réponds vite.',
      type_activite: 'bic_services',
    })
    expect(Object.keys(rows[0])).toHaveLength(57)
    const inactive = await enTantQue(db, 'authenticated', `SELECT id FROM public.profiles_artisan WHERE slug = 'fiche-inactive'`)
    expect(inactive.rows).toEqual([])
  })

  it('compte connecté : ses écritures (dernière connexion, validation automatique avec retour de l’identifiant) passent', async () => {
    // Aucune politique d'écriture dans cette table d'essai : 0 ligne touchée, mais aucun refus de droit (42501).
    await expect(enTantQue(db, 'authenticated',
      `UPDATE public.profiles_artisan SET last_seen_at = now() WHERE id = '${ID_FICHE}'`)).resolves.toBeDefined()
    await expect(enTantQue(db, 'authenticated',
      `UPDATE public.profiles_artisan SET auto_accept = true WHERE id = '${ID_FICHE}' RETURNING id`)).resolves.toBeDefined()
  })

  it('visiteurs sans compte et serveur : inchangés', async () => {
    expect(await colonnesLisibles(db, 'anon')).toEqual([...COLONNES_LECTURE_ANONYME])
    expect(await colonnesLisibles(db, 'service_role')).toHaveLength(COLONNES_TABLE.length)
  })
})

describe('cas particuliers', () => {
  it('un droit de lecture accordé à PUBLIC : le script s’arrête en erreur et rien n’est changé', async () => {
    const db = await base()
    try {
      await db.exec('GRANT SELECT ON public.profiles_artisan TO PUBLIC')
      const erreur = await db.exec(MIGRATION).then(() => null, erreurPg)
      expect(erreur?.message).toContain('Colonnes privées encore lisibles par les comptes connectés')
      expect(erreur?.message).toContain('kbis_url')
      // Transaction annulée : le compte connecté garde sa lecture de la table entière.
      expect(await colonnesLisibles(db, 'authenticated')).toHaveLength(COLONNES_TABLE.length)
    } finally {
      await db.close()
    }
  }, 60_000)

  it('une colonne des écrans absente de la table : le script s’arrête avant tout retrait', async () => {
    const db = await base({ colonnes: COLONNES_TABLE.filter((c) => c !== 'mediator_url') })
    try {
      const erreur = await db.exec(MIGRATION).then(() => null, erreurPg)
      expect(erreur?.message).toContain('Colonnes lues par le tableau de bord absentes de la table : mediator_url')
      expect(await colonnesLisibles(db, 'authenticated')).toHaveLength(COLONNES_TABLE.length - 1)
    } finally {
      await db.close()
    }
  }, 60_000)

  it('table absente : aucune erreur, rien à faire', async () => {
    const db = await base({ table: false })
    try {
      await expect(db.exec(MIGRATION)).resolves.toBeDefined()
    } finally {
      await db.close()
    }
  }, 60_000)
})

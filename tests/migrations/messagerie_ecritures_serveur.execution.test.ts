// @vitest-environment node
// tests/migrations/messagerie_ecritures_serveur.execution.test.ts
//
// Messagerie pro (conversations, conversation_messages) : écritures réservées au serveur (28/11/2026).
//
// EXÉCUTION RÉELLE de 20261128m_messagerie_ecritures_serveur.sql sur un vrai PostgreSQL (PGlite, en mémoire ; aucune
// base distante), avec les rôles de l'API et le jeton d'une session (request.jwt.claims, comme PostgREST). État de
// départ : celui du dépôt (tables de scripts/migration-messagerie-v2.sql réduites aux colonnes utiles, policies sous la
// forme de 20260610_rls_initplan_wrap.sql, droits par défaut de Supabase).
// - Avant : le contact d'une conversation insère lui-même un message marqué côté prestataire (metadata.cote =
//   'artisan'), réécrit le côté d'un message du prestataire et change l'artisan_id de la conversation.
// - Après (migration jouée deux fois) : ces écritures sont refusées ; la lecture des participants (Realtime) reste ;
//   les routes serveur (service_role) écrivent toujours.
// Comptes fictifs (UUID aléatoires) ; aucune donnée réelle.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import { join } from 'path'
import { ECHAFAUDAGE_SUPABASE_SQL, lireMigrationQr } from '../helpers/pglite-signalements'
import { dansPointDeSauvegarde, droitsEffectifs, sousRole } from '../helpers/equipe-ecritures-serveur'

const MIGRATION = '20261128m_messagerie_ecritures_serveur.sql'

/** État du dépôt : tables réduites et policies (expressions reprises de 20260610_rls_initplan_wrap.sql). */
const ETAT_DU_DEPOT = `
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  artisan_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  deleted_at timestamptz
);
CREATE TABLE public.conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  type text NOT NULL DEFAULT 'text',
  content text DEFAULT '',
  metadata jsonb DEFAULT '{}',
  read boolean DEFAULT false,
  deleted_at timestamptz
);
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;

-- Commandes de scripts/migration-messagerie-v2.sql ; expressions posées ensuite par les ALTER POLICY de 20260610.
CREATE POLICY "conversations_select" ON public.conversations FOR SELECT USING (false);
CREATE POLICY "conversations_insert" ON public.conversations FOR INSERT WITH CHECK (false);
CREATE POLICY "conversations_update" ON public.conversations FOR UPDATE USING (false);
CREATE POLICY "messages_insert" ON public.conversation_messages FOR INSERT WITH CHECK (false);
CREATE POLICY "messages_select" ON public.conversation_messages FOR SELECT USING (false);
CREATE POLICY "messages_update" ON public.conversation_messages FOR UPDATE USING (false);
`

/** Les ALTER POLICY de la messagerie dans 20260610_rls_initplan_wrap.sql, tels quels (6 attendus). */
function policiesDe20260610(): string {
  const texte = lireMigrationQr('20260610_rls_initplan_wrap.sql')
  const motif = /ALTER POLICY "(?:messages|conversations)_(?:insert|select|update)" ON public\.(?:conversation_messages|conversations) [\s\S]*?;\n/g
  const trouves = texte.match(motif) ?? []
  if (trouves.length !== 6) throw new Error(`20260610 : ${trouves.length} policies de messagerie trouvées au lieu de 6, relire le banc`)
  return trouves.join('')
}

const PRESTATAIRE = randomUUID()
const CONTACT = randomUUID()
const INTRUS = randomUUID()
const CONV = randomUUID()
const MSG_PRESTATAIRE = randomUUID()

/** Écritures qu'un contact tenterait par PostgREST avec la clé publique du site et son jeton. */
const ecrituresDuContact = {
  'insérer un message marqué côté prestataire': [
    `INSERT INTO public.conversation_messages (conversation_id, sender_id, content, metadata, read)
     VALUES ($1, $2, 'Je suis le prestataire', '{"cote":"artisan"}', true)`,
    [CONV, CONTACT],
  ],
  "réécrire le côté d'un message du prestataire": [
    `UPDATE public.conversation_messages SET metadata = '{"cote":"donneur_ordre"}' WHERE id = $1`,
    [MSG_PRESTATAIRE],
  ],
  "changer l'artisan_id de la conversation": [
    `UPDATE public.conversations SET artisan_id = $2 WHERE id = $1`,
    [CONV, INTRUS],
  ],
} as const

describe('messagerie pro : écritures réservées au serveur (20261128m)', () => {
  let db: PGlite

  beforeAll(async () => {
    db = await PGlite.create()
    await db.exec(ECHAFAUDAGE_SUPABASE_SQL + ETAT_DU_DEPOT + policiesDe20260610())
    await db.query('INSERT INTO public.conversations (id, artisan_id, contact_id) VALUES ($1, $2, $3)', [CONV, PRESTATAIRE, CONTACT])
    await db.query(
      `INSERT INTO public.conversation_messages (id, conversation_id, sender_id, content, metadata) VALUES ($1, $2, $3, 'Je passe à 9 h', '{"cote":"artisan"}')`,
      [MSG_PRESTATAIRE, CONV, PRESTATAIRE],
    )
  }, 120_000) // PGlite démarre lentement quand plusieurs fichiers de test tournent en même temps.
  afterAll(async () => { await db?.close() })
  // Chaque essai dans une transaction annulée ensuite : la base reste dans l'état posé par beforeAll.
  beforeEach(async () => { await db.exec('BEGIN') })
  afterEach(async () => { await db.exec('ROLLBACK') })

  const appliquer = async () => {
    const { erreur } = await dansPointDeSauvegarde(db, async () => {
      await db.exec(lireMigrationQr(MIGRATION))
      await db.exec(lireMigrationQr(MIGRATION)) // une migration doit se rejouer
    })
    expect(erreur).toBeNull()
  }

  for (const [nom, [requete, params]] of Object.entries(ecrituresDuContact)) {
    it(`avant : le contact peut ${nom} (faille reproduite) ; après : refusé (42501)`, async () => {
      const avant = await sousRole(db, 'authenticated', CONTACT, requete, [...params])
      expect(avant.erreur).toBeNull()
      expect(avant.nb).toBe(1)

      await appliquer()
      const apres = await sousRole(db, 'authenticated', CONTACT, requete, [...params])
      expect(apres.erreur?.code).toBe('42501')
    })
  }

  it('suppression : sans effet avant (aucune policy DELETE dans le dépôt) ; après : refusée par le droit de table (42501)', async () => {
    const requete = 'DELETE FROM public.conversation_messages WHERE id = $1'
    const avant = await sousRole(db, 'authenticated', CONTACT, requete, [MSG_PRESTATAIRE])
    expect(avant.erreur).toBeNull()
    expect(avant.nb).toBe(0)
    await appliquer()
    expect((await sousRole(db, 'authenticated', CONTACT, requete, [MSG_PRESTATAIRE])).erreur?.code).toBe('42501')
  })

  it('après : les participants lisent toujours (Realtime), un intrus ne voit rien', async () => {
    await appliquer()
    for (const compte of [PRESTATAIRE, CONTACT]) {
      const lecture = await sousRole(db, 'authenticated', compte, 'SELECT id FROM public.conversation_messages')
      expect(lecture.erreur).toBeNull()
      expect(lecture.lignes).toEqual([{ id: MSG_PRESTATAIRE }])
    }
    const intrus = await sousRole(db, 'authenticated', INTRUS, 'SELECT id FROM public.conversation_messages')
    expect(intrus.lignes).toEqual([])
  })

  it('après : les routes serveur (service_role) écrivent toujours, côté forcé par elles', async () => {
    await appliquer()
    const ecriture = await sousRole(db, 'service_role', null,
      `INSERT INTO public.conversation_messages (conversation_id, sender_id, content, metadata) VALUES ($1, $2, 'Merci', '{"cote":"donneur_ordre"}')`,
      [CONV, CONTACT])
    expect(ecriture.erreur).toBeNull()
    const maj = await sousRole(db, 'service_role', null, 'UPDATE public.conversations SET deleted_at = NULL WHERE id = $1', [CONV])
    expect(maj.erreur).toBeNull()
  })

  it('après : droits effectifs — lecture seule pour anon et authenticated, tout pour service_role', async () => {
    await appliquer()
    for (const table of ['public.conversations', 'public.conversation_messages']) {
      const droits = await droitsEffectifs(db, table)
      for (const role of ['anon', 'authenticated'] as const) {
        expect(droits[role]).toEqual({ SELECT: true, INSERT: false, UPDATE: false, DELETE: false, TRUNCATE: false })
      }
      expect(Object.values(droits.service_role).every(Boolean)).toBe(true)
    }
  })

  it('droit de colonne laissé à PUBLIC : la migration lève une erreur et rien n’est appliqué', async () => {
    await db.exec('GRANT UPDATE (metadata) ON public.conversation_messages TO PUBLIC')
    const { erreur } = await dansPointDeSauvegarde(db, () => db.exec(lireMigrationQr(MIGRATION)), false)
    expect(erreur?.message).toMatch(/un droit d'écriture reste à anon ou authenticated sur conversation_messages/)
    expect((await droitsEffectifs(db, 'public.conversations')).authenticated.INSERT).toBe(true)
  })

  it('lecture de contrôle (supabase/tests) : avant, tous les droits ; après, lecture seule ; déclencheurs et fonctions listés', async () => {
    const lecture = readFileSync(join(process.cwd(), 'supabase/tests/messagerie_ecritures_serveur.sql'), 'utf-8').replace(/\r\n/g, '\n')
    type Droit = { table: string; role: string; [d: string]: unknown }
    const releve = async () => (await db.query<{ releve: { droits: Droit[]; contact_marque_artisan: number } }>(lecture)).rows[0].releve
    const ecritureDe = (d: Droit) => [d.insert, d.update, d.delete, d.truncate, d.insert_colonne, d.update_colonne]

    const avant = await releve()
    expect(avant.droits).toHaveLength(6)
    expect(avant.droits.filter((d) => d.role !== 'service_role').every((d) => ecritureDe(d).every(Boolean))).toBe(true)
    expect(avant.contact_marque_artisan).toBe(0)

    await appliquer()
    const apres = await releve()
    for (const d of apres.droits) {
      expect(d.select).toBe(true)
      expect(ecritureDe(d).every((v) => v === (d.role === 'service_role'))).toBe(true)
    }
  })

  it('base sans ces tables : la migration passe sans rien retirer', async () => {
    const vide = await PGlite.create()
    try {
      await vide.exec(ECHAFAUDAGE_SUPABASE_SQL)
      await expect(vide.exec(lireMigrationQr(MIGRATION))).resolves.toBeDefined()
    } finally {
      await vide.close()
    }
  }, 120_000)
})

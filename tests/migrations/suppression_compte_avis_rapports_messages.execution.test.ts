// @vitest-environment node
// tests/migrations/suppression_compte_avis_rapports_messages.execution.test.ts
//
// Migration supabase/migrations/20261128c_suppression_compte_avis_rapports_messages.sql, relevé de la production du
// 28/11/2026 : booking_reviews.client_id, rapports_btp.owner_id et conversation_messages.sender_id (NOT NULL) vers
// auth.users sont sans action à la suppression, si bien que la base refuse de supprimer un compte qui a laissé un avis,
// écrit un rapport ou envoyé un message, même dans sa propre conversation (décision de Frédéric du 28/11/2026 : ouvrir
// la suppression en ligne à ces comptes). EXÉCUTÉE sur un vrai PostgreSQL (PGlite, en mémoire ; aucune base distante),
// en un seul envoi comme l'éditeur SQL, sur un schéma construit depuis les clés de la production
// (tests/helpers/cles-suppression-compte.ts), la migration 20261128b déjà appliquée (ordre conseillé), le déclencheur des
// rattachements BTP (20261115) chargé tel quel sur rapports_btp :
// - avant : chacun de ces comptes voit sa suppression refusée (23503), rien n'est effacé ;
// - après : elle passe ; l'avis, les rapports et les chantiers partent avec le compte ; ses conversations partent avec
//   leurs messages ; son message dans la conversation d'une autre partie (la société d'un salarié) y reste, sans
//   expéditeur, metadata.cote gardé ; rien d'un autre compte n'est touché ;
// - rapports_btp.chantier_id, inchangée : quel que soit l'ordre de création des clés, elle ne retient plus la
//   suppression du compte une fois ses rapports en cascade ; supprimer un chantier qui a un rapport reste refusé, avec le
//   même message à l'écran ; un rapport ne désigne qu'un chantier du même compte (déclencheur 20261115) ;
// - la migration fait exactement ce changement (clés lues après elle : CLES_APRES_MIGRATIONS_20261128B_C), garde le nom
//   des contraintes et leur validation, ne touche à aucune ligne ; rejouée, elle ne change rien ; elle passe aussi avant
//   la migration 20261128b ; sur la base des migrations du dépôt (stub de la CI, 052, 064) comme sans table, colonne ou
//   clé : des avis, aucune erreur ; ancienne clé NOT VALID, reportable, en cascade à la mise à jour : recréée telle ;
// - les clés qui retiennent encore le compte après les deux migrations sont BLOQUANTES_APRES_MIGRATIONS_B_C (25) ;
// - l'en-tête dit qui l'applique, quand, pourquoi, ce qui change et ce qui ne change pas, et le contrôle.
// Comptes fictifs (UUID aléatoires) ; aucune donnée réelle.

import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lireMigrationQr } from '../helpers/pglite-signalements'
import {
  BLOQUANTES_APRES_MIGRATIONS_B_C, CLES_APRES_MIGRATION_20261128B, CLES_APRES_MIGRATIONS_20261128B_C,
  CLES_MIGRATION_20261128C, CLES_PRODUCTION_28_11_2026, FERMETURE_CASCADES_28_11_2026, clesBloquantes, nomCle,
  type CleEtrangere,
} from '../helpers/cles-suppression-compte'
import { LECTURE_CLES_SQL, blocSql, colonnesDuSchema, formeLue, schemaReduit } from '../helpers/schema-suppression-compte'
import { traduireErreurBase } from '@/lib/btp/erreurs-base-btp'

const MIGRATION = lireMigrationQr('20261128c_suppression_compte_avis_rapports_messages.sql')
const MIGRATION_B = lireMigrationQr('20261128b_profiles_artisan_user_id_set_null.sql')
const RATTACHEMENTS = lireMigrationQr('20261115_btp_rattachements_meme_compte.sql')
const REQUETE_3 = blocSql('Requête 3 —')

/** Fonction et déclencheur des rattachements BTP sur rapports_btp, lus dans la migration 20261115. */
const FONCTION_RATTACHEMENTS = /create or replace function public\.btp_rattachements_meme_compte\(\)[\s\S]*?\n\$\$;/.exec(RATTACHEMENTS)?.[0] ?? ''
const DECLENCHEUR_RAPPORTS = /create or replace trigger btp_rattachements_meme_compte before insert or update on public\.rapports_btp\s+for each row execute function public\.btp_rattachements_meme_compte\(\);/
  .exec(RATTACHEMENTS)?.[0] ?? ''

/** Les trois clés de la migration : nom, action, report, validation, et la nullité de leur colonne. */
const LECTURE_CLES_MIGRATION = `
select c.oid::int as oid, c.conrelid::regclass::text as table_, a.attname as colonne, c.conname,
       c.confdeltype::text as suppression, c.confupdtype::text as mise_a_jour, c.condeferrable as reportable,
       c.condeferred as reportee, c.convalidated as validee, a.attnotnull as non_nulle
from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
  and ((c.conrelid = to_regclass('public.booking_reviews') and a.attname = 'client_id')
    or (c.conrelid = to_regclass('public.rapports_btp') and a.attname = 'owner_id')
    or (c.conrelid = to_regclass('public.conversation_messages') and a.attname = 'sender_id'))
order by 2, 3`

/** Rôle sous lequel l'auth de Supabase supprime un compte (GoTrue), avec le seul droit qu'il lui faut ici. */
const ROLE_AUTH = `
CREATE ROLE supabase_auth_admin NOLOGIN;
GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
GRANT SELECT, DELETE ON auth.users TO supabase_auth_admin;
`

/** Tables de la migration : leurs colonnes de clé NOT NULL en production (relevé du 28/11/2026) le sont aussi ici. */
const TABLES_MIGRATION = ['booking_reviews', 'rapports_btp', 'conversation_messages']

/**
 * Base au schéma de la production (clés données, 20261128b appliquée par défaut ; NOT NULL des colonnes de clé des
 * tables de la migration, comme en production), déclencheur des rapports chargé.
 */
async function baseDeProduction(clesDuSchema: readonly CleEtrangere[] = CLES_APRES_MIGRATION_20261128B): Promise<PGlite> {
  const db = await PGlite.create()
  await db.exec(schemaReduit(colonnesDuSchema(clesDuSchema, [REQUETE_3], { conversation_messages: ['metadata'] }), clesDuSchema))
  for (const cle of clesDuSchema.filter((c) => c.nonNulle && TABLES_MIGRATION.includes(c.table))) {
    await db.exec(`ALTER TABLE public.${cle.table} ALTER COLUMN ${cle.colonne} SET NOT NULL;`)
  }
  await db.exec(FONCTION_RATTACHEMENTS)
  await db.exec(DECLENCHEUR_RAPPORTS)
  await db.exec(ROLE_AUTH)
  return db
}

async function avecBase<T>(fabrique: () => Promise<PGlite>, essai: (db: PGlite) => Promise<T>): Promise<T> {
  const db = await fabrique()
  try {
    return await essai(db)
  } finally {
    await db.close()
  }
}

/** Applique une migration ; rend ses avis (RAISE NOTICE). */
async function appliquer(db: PGlite, migration = MIGRATION): Promise<string[]> {
  const avis: string[] = []
  await db.exec(migration, { onNotice: (n) => { avis.push(n.message ?? '') } })
  return avis
}

async function poser(db: PGlite, table: string, ligne: Record<string, unknown>): Promise<string> {
  const id = (ligne.id as string | undefined) ?? randomUUID()
  const valeurs: Record<string, unknown> = { ...ligne, id }
  const noms = Object.keys(valeurs)
  await db.query(`INSERT INTO ${table} (${noms.join(', ')}) VALUES (${noms.map((_, i) => `$${i + 1}`).join(', ')})`, noms.map((n) => valeurs[n]))
  return id
}

const compter = async (db: PGlite, table: string, condition = 'true') =>
  Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${condition}`)).rows[0].n)

/** Suppression du compte comme l'auth de Supabase la fait : DELETE sur auth.users, sous son rôle. */
async function supprimerLeCompte(db: PGlite, compte: string): Promise<void> {
  await db.exec('SET ROLE supabase_auth_admin')
  try {
    await db.query('DELETE FROM auth.users WHERE id = $1', [compte])
  } finally {
    await db.exec('RESET ROLE')
  }
}

const clesLues = async (db: PGlite) => (await db.query<{ table_: string; colonne: string; cible: string; action: string }>(LECTURE_CLES_SQL))
  .rows.map((r) => `${r.table_}.${r.colonne} → ${r.cible} (${r.action})`).sort((a, b) => a.localeCompare(b))
const formes = (liste: readonly CleEtrangere[]) => liste.map(formeLue).sort((a, b) => a.localeCompare(b))

/**
 * Un client qui a laissé un avis, une société qui a un chantier et un rapport, un artisan qui écrit dans sa propre
 * conversation, un salarié qui écrit dans la conversation de sa société ; et, pour chacun, la même chose chez un autre
 * compte, qui ne doit pas bouger.
 */
async function poserComptes(db: PGlite) {
  const [client, autreClient, societe, autreSociete, artisan, gerant, salarie, donneurOrdre] = await Promise.all(
    Array.from({ length: 8 }, () => poser(db, 'auth.users', {})))
  const ficheArtisan = randomUUID()
  const avis = await poser(db, 'public.booking_reviews', { client_id: client, artisan_id: ficheArtisan })
  const autreAvis = await poser(db, 'public.booking_reviews', { client_id: autreClient, artisan_id: ficheArtisan })
  const chantier = await poser(db, 'public.chantiers_btp', { owner_id: societe, titre: 'Chantier exemple' })
  const rapport = await poser(db, 'public.rapports_btp', { owner_id: societe, chantier_id: chantier })
  const rapportSansChantier = await poser(db, 'public.rapports_btp', { owner_id: societe })
  const autreChantier = await poser(db, 'public.chantiers_btp', { owner_id: autreSociete, titre: 'Autre chantier' })
  const autreRapport = await poser(db, 'public.rapports_btp', { owner_id: autreSociete, chantier_id: autreChantier })
  const conversationArtisan = await poser(db, 'public.conversations', { artisan_id: artisan, contact_id: donneurOrdre })
  await poser(db, 'public.conversation_messages', { conversation_id: conversationArtisan, sender_id: artisan, metadata: { cote: 'artisan' } })
  await poser(db, 'public.conversation_messages', { conversation_id: conversationArtisan, sender_id: donneurOrdre, metadata: { cote: 'donneur_ordre' } })
  const conversationSociete = await poser(db, 'public.conversations', { artisan_id: gerant, contact_id: donneurOrdre })
  const messageSalarie = await poser(db, 'public.conversation_messages', {
    conversation_id: conversationSociete, sender_id: salarie, metadata: { cote: 'artisan' },
  })
  const messageDonneur = await poser(db, 'public.conversation_messages', {
    conversation_id: conversationSociete, sender_id: donneurOrdre, metadata: { cote: 'donneur_ordre' },
  })
  return {
    client, autreClient, avis, autreAvis, societe, chantier, rapport, rapportSansChantier, autreChantier, autreRapport, artisan,
    conversationArtisan, salarie, gerant, conversationSociete, messageSalarie, messageDonneur, donneurOrdre,
  }
}

describe('migration 20261128c : avis laissés et rapports en cascade, messages envoyés en set null', () => {
  it('l’en-tête : qui l’applique et quand, le retour arrière, pourquoi, ce qui change, ce qui ne change pas, le contrôle', () => {
    const entete = MIGRATION.slice(0, MIGRATION.indexOf('set local lock_timeout')).replace(/\s*\n--\s*/g, ' ')
    for (const passage of [
      'À APPLIQUER PAR FRÉDÉRIC EN PRODUCTION', 'AVANT DE DONNER l\'adresse de la page publique de suppression du compte à Google Play',
      'Elle ne dépend d\'aucune version du site', 'juste après la migration 20261128b',
      'RETOUR ARRIÈRE : aucun n\'est nécessaire',
      'Pourquoi : relevé de la production du 28/11/2026', 'booking_reviews.client_id', 'rapports_btp.owner_id',
      'conversation_messages.sender_id, colonne NOT NULL', 'la route répond 500 suppression_impossible',
      'Ce qui change :', 'ON DELETE CASCADE, l\'avis part avec le compte', 'ON DELETE SET NULL, la colonne devient nullable',
      'Ce qui ne change pas : rapports_btp.chantier_id', 'supprimer un chantier qui a un rapport reste refusé',
      'Rejouable', 'lock_timeout', 'Potential issues detected', 'Contrôle après exécution (lecture seule)',
      'conversation_messages sender_id n true false',
    ]) {
      expect(entete, passage).toContain(passage)
    }
    expect(MIGRATION).toMatch(/^set local lock_timeout = '5s';$/m)
    const corps = MIGRATION.slice(MIGRATION.indexOf('set local lock_timeout'))
    // Ni déclencheur retiré ni ligne touchée : seulement des clés et un NOT NULL.
    expect(corps).not.toMatch(/drop trigger|\bdelete from\b|\bupdate public\.|\binsert into\b|chantier_id/i)
  })

  it('avant la migration : un avis laissé, un rapport ou un message envoyé (même dans sa propre conversation) font refuser la suppression du compte (23503), rien n’est effacé', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      const comptes = await poserComptes(db)
      for (const compte of [comptes.client, comptes.societe, comptes.artisan, comptes.salarie]) {
        await expect(supprimerLeCompte(db, compte), compte).rejects.toMatchObject({ code: '23503' })
      }
      expect(await compter(db, 'auth.users')).toBe(8)
      expect(await compter(db, 'public.booking_reviews')).toBe(2)
      expect(await compter(db, 'public.rapports_btp')).toBe(3)
      expect(await compter(db, 'public.conversation_messages')).toBe(4)
    })
  })

  it('après : chaque suppression passe ; l’avis, les rapports et les chantiers partent avec le compte, ses conversations avec leurs messages ; le message d’un salarié reste dans la conversation de sa société, sans expéditeur ; rien d’un autre compte ne bouge', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      const c = await poserComptes(db)
      await appliquer(db)
      for (const compte of [c.client, c.societe, c.artisan, c.salarie]) await supprimerLeCompte(db, compte)
      expect(await compter(db, 'auth.users')).toBe(4)
      expect((await db.query('SELECT id FROM public.booking_reviews')).rows).toEqual([{ id: c.autreAvis }])
      expect((await db.query('SELECT id FROM public.rapports_btp')).rows).toEqual([{ id: c.autreRapport }])
      expect((await db.query('SELECT id FROM public.chantiers_btp')).rows).toEqual([{ id: c.autreChantier }])
      expect(await compter(db, 'public.conversations', `id = '${c.conversationArtisan}'`)).toBe(0)
      expect(await compter(db, 'public.conversation_messages', `conversation_id = '${c.conversationArtisan}'`)).toBe(0)
      expect((await db.query('SELECT id, sender_id, metadata FROM public.conversation_messages ORDER BY sender_id NULLS FIRST')).rows).toEqual([
        { id: c.messageSalarie, sender_id: null, metadata: { cote: 'artisan' } },
        { id: c.messageDonneur, sender_id: c.donneurOrdre, metadata: { cote: 'donneur_ordre' } },
      ])
    })
  })

  // La clé rapports_btp.chantier_id reste sans action : la base la vérifie après les cascades du compte (celle des
  // chantiers met ses vérifications à la suite de celles du compte), donc après celle des rapports. Essai sur les clés
  // créées dans l'ordre du relevé et dans l'ordre inverse, déjà dans leur état d'après la migration.
  it('rapports_btp.chantier_id inchangée : quel que soit l’ordre des clés, elle ne retient plus la suppression d’une société une fois ses rapports en cascade', async () => {
    for (const ordre of [CLES_APRES_MIGRATIONS_20261128B_C, [...CLES_APRES_MIGRATIONS_20261128B_C].reverse()]) {
      await avecBase(() => baseDeProduction(ordre), async (db) => {
        const c = await poserComptes(db)
        await supprimerLeCompte(db, c.societe)
        expect(await compter(db, 'public.rapports_btp', `owner_id = '${c.societe}'`)).toBe(0)
        expect(await compter(db, 'public.chantiers_btp', `owner_id = '${c.societe}'`)).toBe(0)
      })
    }
    // Sans la cascade des rapports (production d'aujourd'hui), la même clé la retient.
    await avecBase(() => baseDeProduction([...CLES_APRES_MIGRATION_20261128B].reverse()), async (db) => {
      const c = await poserComptes(db)
      await expect(supprimerLeCompte(db, c.societe)).rejects.toMatchObject({ code: '23503' })
    })
  })

  it('écran Chantiers : supprimer un chantier qui a un rapport reste refusé, avec le même message ; un rapport ne désigne qu’un chantier du même compte', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      const c = await poserComptes(db)
      await appliquer(db)
      const refus = await db.query('DELETE FROM public.chantiers_btp WHERE id = $1', [c.chantier]).then(() => null, (e: { code?: string; message?: string; detail?: string }) => e)
      expect(refus).toMatchObject({ code: '23503' })
      expect(traduireErreurBase({ code: refus?.code, message: refus?.message, details: refus?.detail }, 'delete', 'chantiers_btp'))
        .toEqual({ status: 409, message: 'Ce chantier ne peut pas être supprimé : un rapport y est rattaché.' })
      // Déclencheur des rattachements (20261115) : le rapport d'un autre compte sur ce chantier est refusé, par lui seul
      // (ce compte existe, la clé owner_id est satisfaite : sans le déclencheur, le rapport passerait).
      await expect(poser(db, 'public.rapports_btp', { owner_id: c.artisan, chantier_id: c.chantier }))
        .rejects.toMatchObject({ code: '23503', message: 'chantier_id : fiche liée hors du compte' })
      expect(await compter(db, 'public.chantiers_btp', `id = '${c.chantier}'`)).toBe(1)
    })
  })

  it('la migration fait exactement ce changement : les clés lues après elle sont celles des deux migrations, mêmes noms, toujours validées, sender_id devenu nullable', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      expect(await clesLues(db)).toEqual(formes(CLES_APRES_MIGRATION_20261128B))
      const avant = (await db.query<{ table_: string; conname: string }>(LECTURE_CLES_MIGRATION)).rows
      const nom = (table: string) => avant.find((r) => r.table_ === table)?.conname
      expect(await appliquer(db)).toEqual([
        `Migration 20261128c : ${nom('booking_reviews')} passée de ON DELETE NO ACTION à ON DELETE CASCADE.`,
        `Migration 20261128c : ${nom('rapports_btp')} passée de ON DELETE NO ACTION à ON DELETE CASCADE.`,
        `Migration 20261128c : ${nom('conversation_messages')} passée de ON DELETE NO ACTION à ON DELETE SET NULL.`,
        'Migration 20261128c : NOT NULL retiré de conversation_messages.sender_id.',
      ])
      expect(await clesLues(db)).toEqual(formes(CLES_APRES_MIGRATIONS_20261128B_C))
      const parNom = (liste: readonly CleEtrangere[]) => [...liste].sort((a, b) => nomCle(a).localeCompare(nomCle(b)))
      const changees = CLES_APRES_MIGRATIONS_20261128B_C.filter((c, rang) => c.action !== CLES_APRES_MIGRATION_20261128B[rang].action)
      expect(parNom(changees)).toEqual(parNom(CLES_MIGRATION_20261128C))
      expect((await db.query(LECTURE_CLES_MIGRATION)).rows).toEqual([
        expect.objectContaining({ table_: 'booking_reviews', conname: nom('booking_reviews'), suppression: 'c', mise_a_jour: 'a', reportable: false, validee: true, non_nulle: true }),
        expect.objectContaining({ table_: 'conversation_messages', conname: nom('conversation_messages'), suppression: 'n', mise_a_jour: 'a', reportable: false, validee: true, non_nulle: false }),
        expect.objectContaining({ table_: 'rapports_btp', conname: nom('rapports_btp'), suppression: 'c', mise_a_jour: 'a', reportable: false, validee: true, non_nulle: true }),
      ])
      // Le contrôle de l'en-tête rend ces trois lignes.
      const entete = MIGRATION.slice(0, MIGRATION.indexOf('set local lock_timeout'))
      const controle = entete.slice(entete.indexOf('--   select')).split('\n').filter((l) => l.startsWith('--   ')).map((l) => l.slice(5)).join('\n')
      expect((await db.query(controle.replace(/;$/, ''))).rows).toEqual([
        { table_: 'booking_reviews', colonne: 'client_id', confdeltype: 'c', convalidated: true, attnotnull: true },
        { table_: 'conversation_messages', colonne: 'sender_id', confdeltype: 'n', convalidated: true, attnotnull: false },
        { table_: 'rapports_btp', colonne: 'owner_id', confdeltype: 'c', convalidated: true, attnotnull: true },
      ])
    })
  })

  it('rejouée, elle ne change rien (mêmes contraintes) ; elle passe aussi avant la migration 20261128b, puis celle-ci après elle', async () => {
    await avecBase(() => baseDeProduction(), async (db) => {
      await appliquer(db)
      const apres = (await db.query(LECTURE_CLES_MIGRATION)).rows
      const avis = await appliquer(db)
      expect((await db.query(LECTURE_CLES_MIGRATION)).rows).toEqual(apres)
      expect(avis).toEqual([
        expect.stringMatching(/^Migration 20261128c : \S+ déjà en ON DELETE CASCADE, rien à faire\.$/),
        expect.stringMatching(/^Migration 20261128c : \S+ déjà en ON DELETE CASCADE, rien à faire\.$/),
        expect.stringMatching(/^Migration 20261128c : \S+ déjà en ON DELETE SET NULL, rien à faire\.$/),
      ])
    })
    await avecBase(() => baseDeProduction(CLES_PRODUCTION_28_11_2026), async (db) => {
      await appliquer(db)
      await appliquer(db, MIGRATION_B)
      expect(await clesLues(db)).toEqual(formes(CLES_APRES_MIGRATIONS_20261128B_C))
    })
  })

  it('sans la table, sans la colonne ou sans la clé : un avis, aucune erreur, rien n’est touché', async () => {
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec(`
        CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
        CREATE TABLE public.booking_reviews (id uuid PRIMARY KEY, client_id uuid NOT NULL);
        CREATE TABLE public.rapports_btp (id uuid PRIMARY KEY);
      `)
      return db
    }, async (db) => {
      expect(await appliquer(db)).toEqual([
        'Migration 20261128c : aucune clé de booking_reviews.client_id vers auth.users, rien à faire.',
        'Migration 20261128c : colonne rapports_btp.owner_id absente, rien à faire.',
        'Migration 20261128c : public.conversation_messages absente, rien à faire.',
      ])
      expect(await clesLues(db)).toEqual([])
      expect((await db.query<{ n: boolean }>("SELECT attnotnull AS n FROM pg_attribute WHERE attrelid = 'public.booking_reviews'::regclass AND attname = 'client_id'")).rows[0].n).toBe(true)
      await db.exec('DROP SCHEMA auth CASCADE;')
      expect(await appliquer(db)).toEqual(['Migration 20261128c : auth.users absente, rien à faire.'])
    })
  })

  it('ancienne clé NOT VALID, reportable, en cascade à la mise à jour : recréée telle, sans échec sur une ligne ancienne', async () => {
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec(`
        CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
        CREATE TABLE public.conversation_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sender_id uuid NOT NULL);
        -- Un message ancien dont l'expéditeur n'existe plus, d'avant la clé : NOT VALID ne le vérifie pas.
        INSERT INTO public.conversation_messages (sender_id) VALUES ('${randomUUID()}');
        ALTER TABLE public.conversation_messages ADD CONSTRAINT lien_expediteur FOREIGN KEY (sender_id) REFERENCES auth.users(id)
          ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED NOT VALID;
      `)
      return db
    }, async (db) => {
      await appliquer(db)
      expect((await db.query(LECTURE_CLES_MIGRATION)).rows).toEqual([expect.objectContaining({
        conname: 'lien_expediteur', suppression: 'n', mise_a_jour: 'c', reportable: true, reportee: true, validee: false, non_nulle: false,
      })])
      expect(await compter(db, 'public.conversation_messages')).toBe(1)
    })
  })

  it('CI (code-quality.yml) : avec le stub des schémas Supabase du workflow, la baseline 052 et la migration 064, elle passe, deux fois, sans rien changer', async () => {
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/code-quality.yml'), 'utf8').replace(/\r\n/g, '\n')
    const lignes = workflow.slice(workflow.indexOf('- name: Stub des schémas Supabase')).split('\n')
    const debut = lignes.findIndex((l) => l.includes("<<'SQL'"))
    const fin = lignes.findIndex((l, rang) => rang > debut && l.trim() === 'SQL')
    const stub = lignes.slice(debut + 1, fin).map((l) => l.trim()).join('\n')
    const rapports = lireMigrationQr('064_rapports_btp.sql')
    expect(rapports).toMatch(/owner_id\s+UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/)
    await avecBase(async () => {
      const db = await PGlite.create()
      await db.exec(stub)
      await db.exec(lireMigrationQr('052_baseline_missing_tables.sql'))
      // Chantiers de la migration 029, réduits à la clé que nomme la migration 064.
      await db.exec('CREATE TABLE IF NOT EXISTS public.chantiers_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE);')
      await db.exec(rapports)
      return db
    }, async (db) => {
      const avant = await clesLues(db)
      for (let passage = 0; passage < 2; passage += 1) {
        expect(await appliquer(db)).toEqual([
          'Migration 20261128c : aucune clé de booking_reviews.client_id vers auth.users, rien à faire.',
          expect.stringMatching(/^Migration 20261128c : \S+ déjà en ON DELETE CASCADE, rien à faire\.$/),
          'Migration 20261128c : public.conversation_messages absente, rien à faire.',
        ])
      }
      expect(await clesLues(db)).toEqual(avant)
    })
  })

  it('clés qui retiennent encore le compte après les deux migrations : celles que donnent les clés, 25, dont plus aucune des avis, rapports et messages', () => {
    const tri = (liste: readonly CleEtrangere[]) => liste.map(nomCle).sort((a, b) => a.localeCompare(b))
    const syndic = ['syndic_missions.signalement_id']
    expect(BLOQUANTES_APRES_MIGRATIONS_B_C).toHaveLength(25)
    expect(tri(clesBloquantes(CLES_APRES_MIGRATIONS_20261128B_C))).toEqual(tri(BLOQUANTES_APRES_MIGRATIONS_B_C).filter((n) => !syndic.includes(n)))
    expect(tri(clesBloquantes(CLES_APRES_MIGRATION_20261128B))).toEqual(tri(FERMETURE_CASCADES_28_11_2026.bloquantesApres).filter((n) => !syndic.includes(n)))
    for (const nom of ['booking_reviews.client_id', 'conversation_messages.sender_id', 'rapports_btp.owner_id', 'rapports_btp.chantier_id']) {
      expect(tri(BLOQUANTES_APRES_MIGRATIONS_B_C), nom).not.toContain(nom)
    }
  })
})

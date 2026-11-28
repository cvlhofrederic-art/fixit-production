// @vitest-environment node
// tests/lib/procedure-suppression-manuelle.execution.test.ts
//
// Procédure du support (docs/conformite/sentry-alerts.md, « Suppression faite à la main »), EXÉCUTÉE sur un vrai
// PostgreSQL (PGlite, en mémoire ; aucune base distante) : les requêtes sont lues dans la procédure et lancées telles
// quelles, en un seul envoi chacune, comme dans l'éditeur SQL de Supabase (transaction implicite : une erreur annule
// tout). Le schéma est réduit aux clés étrangères du relevé de la production du 28/11/2026
// (tests/helpers/cles-suppression-compte.ts), avec leur action à la suppression, et à celles des chantiers et des séries
// des migrations 029, 040, 060 et 061 ; la fiche a les colonnes de la production (tests/helpers/colonnes-profiles-artisan
// .ts) ; chaque autre table n'a que les colonnes que ces clés et ces requêtes nomment.
// - cas A : la requête 3, puis « Delete user », efface tout ce qui retenait la fiche et la fiche de particulier (id = le
//   compte), sans erreur de clé ; les filleuls gardent leur fiche, sans parrain. Joué aussi avec les clés que le relevé
//   ne donne pas (profiles_artisan.user_id, profiles_client.id, en cascade) : « Delete user » AVANT la requête 3 y est
//   refusé dès que la fiche a une réservation (relecture adverse du 28/11/2026, reprise de la quatrième passe) ;
// - cas A refusé : un avis laissé, un rapport de chantier (par le compte ou par un chantier du compte), un message envoyé
//   par le compte, dans la conversation d'une société ou dans la sienne (la clé sans action est vérifiée avant la
//   cascade des conversations), les pointages et les DC4 d'une société retiennent le compte ; la requête 3 bis les
//   efface, puis « Delete user » passe ;
// - cas B : les requêtes 3 (sans ses lignes « sauf cas B »), 5 et 7 ne laissent que les tables conservées, la fiche
//   réduite à l'identité de l'émetteur et les chantiers qu'un document conservé désigne, vidés ; l'inventaire (requête 6)
//   ne compte plus rien d'autre que ce qui reste à faire à la main ; entière, la requête 3 est refusée (devis.artisan_id
//   en restrict) et rien n'est effacé ; le compte ne peut pas être supprimé ;
// - relevé unique, seconde requête : les fichiers sous le dossier d'un compte ou d'une fiche disparus, et rien d'autre
//   (jamais ceux des cabinets de syndic, ni les sous-dossiers d'un compte présent).
// Comptes et chemins fictifs (UUID aléatoires) ; aucune donnée réelle.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CLES_COMPTE_A_RELEVER, CLES_MIGRATIONS_A_RELEVER, CLES_PRODUCTION_28_11_2026, type CleEtrangere,
} from '../helpers/cles-suppression-compte'
import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from '../helpers/colonnes-profiles-artisan'

const procedure = readFileSync(join(process.cwd(), 'docs/conformite/sentry-alerts.md'), 'utf8').replace(/\r\n/g, '\n')

/** Bloc SQL qui suit le titre donné dans la procédure. */
function blocSql(titre: string): string {
  const debut = procedure.indexOf(titre)
  if (debut < 0) throw new Error(`${titre} introuvable dans la procédure`)
  const ouverture = procedure.indexOf('```sql', debut)
  return procedure.slice(ouverture + '```sql'.length, procedure.indexOf('```', ouverture + 1))
}

const REQUETE_3 = blocSql('Requête 3 —')
const REQUETE_3_BIS = blocSql('Requête 3 bis —')
const REQUETE_5 = blocSql('Requête 5 —')
const REQUETE_6 = blocSql('Requête 6 —')
const REQUETE_7 = blocSql('Requête 7 —')
const RELEVE_UNIQUE = (() => {
  const section = procedure.slice(procedure.indexOf('### Relevé unique'), procedure.indexOf('## Configuration recommandée'))
  return [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql)[1]
})()

/** Requête de la procédure pour ce compte et cette fiche (valeurs de remplacement de la procédure). */
const pour = (sql: string, compte: string, fiche: string) => sql.replaceAll("'<compte>'", `'${compte}'`).replaceAll("'<fiche>'", `'${fiche}'`)
/** Requête 3 telle que le cas B la lance : sans ses lignes « sauf cas B ». */
const sansLignesCasB = (sql: string) => sql.split('\n').filter((l) => !l.includes('-- sauf cas B')).join('\n')

const CLES: readonly CleEtrangere[] = [...CLES_PRODUCTION_28_11_2026, ...CLES_MIGRATIONS_A_RELEVER]
/** Refus d'une clé étrangère : 23503 (sans action, foreign_key_violation) ou 23001 (restrict, restrict_violation). */
const REFUS_DE_CLE = { code: expect.stringMatching(/^23(503|001)$/) }
const ACTION_SQL: Record<CleEtrangere['action'], string> = { cascade: 'CASCADE', restrict: 'RESTRICT', 'aucune action': 'NO ACTION', 'set null': 'SET NULL' }
/** Colonnes de texte ; les autres sont des uuid (identifiants et clés), sauf active et value. */
const TEXTE = new Set([
  'key', 'client', 'adresse', 'description', 'equipe',
  ...COLONNES_PROFILES_ARTISAN_PRODUCTION.filter((c) => !['id', 'user_id', 'referral_parrain_id', 'active'].includes(c)),
])
const typeDe = (colonne: string): string =>
  ({ active: 'boolean DEFAULT true', value: 'jsonb' } as Record<string, string>)[colonne] ?? (TEXTE.has(colonne) ? 'text' : 'uuid')

/** Tables publiques du schéma réduit, avec leurs colonnes (id en plus) : celles des clés et des requêtes d'écriture. */
function colonnesDuSchema(): Map<string, Set<string>> {
  const colonnes = new Map<string, Set<string>>([
    ['profiles_artisan', new Set(COLONNES_PROFILES_ARTISAN_PRODUCTION.filter((c) => c !== 'id'))],
    ['user_storage', new Set(['user_id', 'key', 'value'])],
  ])
  const ajouter = (table: string, colonne?: string) => {
    if (!colonnes.has(table)) colonnes.set(table, new Set())
    if (colonne && colonne !== 'id') colonnes.get(table)!.add(colonne)
  }
  for (const c of [...CLES, ...CLES_COMPTE_A_RELEVER]) {
    ajouter(c.table, c.colonne)
    if (c.cible !== 'auth.users') ajouter(c.cible)
  }
  for (const sql of [REQUETE_3, REQUETE_3_BIS, REQUETE_5, REQUETE_7]) {
    for (const [, table, colonne] of sql.matchAll(/(?:delete from|update) public\.([a-z_]+) (?:set [a-z_]+ = null )?where ([a-z_]+)/g)) ajouter(table, colonne)
    for (const [, table, colonne] of sql.matchAll(/from public\.([a-z_]+) (?:[a-z] )?where (?:[a-z]\.)?([a-z_]+)/g)) ajouter(table, colonne)
    for (const [, table, affectations] of sql.matchAll(/update public\.([a-z_]+) set ([\s\S]*?)\swhere /g)) {
      for (const [, colonne] of affectations.matchAll(/([a-z_]+) = /g)) ajouter(table, colonne)
    }
  }
  return colonnes
}

function schemaReduit(colonnes: Map<string, Set<string>>): string {
  const tables = [...colonnes].map(([table, cols]) =>
    `CREATE TABLE public.${table} (id uuid PRIMARY KEY DEFAULT gen_random_uuid()${[...cols].map((c) => `, ${c} ${typeDe(c)}`).join('')});`)
  return [
    'CREATE SCHEMA auth;',
    'CREATE TABLE auth.users (id uuid PRIMARY KEY, raw_user_meta_data jsonb);',
    'CREATE SCHEMA storage;',
    'CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, created_at timestamptz NOT NULL DEFAULT now());',
    ...tables,
    ...CLES.map((c, rang) => contrainte(c, `cle_${rang}`)),
  ].join('\n')
}

function contrainte(c: CleEtrangere, nom: string): string {
  return `ALTER TABLE public.${c.table} ADD CONSTRAINT ${nom} FOREIGN KEY (${c.colonne}) `
    + `REFERENCES ${c.cible === 'auth.users' ? 'auth.users' : `public.${c.cible}`}(id) ON DELETE ${ACTION_SQL[c.action]};`
}

/** Clés que le relevé du 28/11/2026 ne donne pas : le schéma du relevé seul, puis chacune, puis les deux. */
const VARIANTES: ReadonlyArray<readonly [string, readonly CleEtrangere[]]> = [
  ['relevé du 28/11/2026 seul', []],
  ...CLES_COMPTE_A_RELEVER.map((c) => [`${c.table}.${c.colonne} en cascade`, [c]] as const),
  ['les deux en cascade', CLES_COMPTE_A_RELEVER],
]

describe('procédure du support, exécutée (PGlite) : requêtes 3, 3 bis, 5, 6 et 7, cas A et B, relevé unique', () => {
  let db: PGlite
  let toutes: string[]

  /** Insère une ligne (colonnes nommées) ; rend son id. */
  async function poser(table: string, ligne: Record<string, unknown>): Promise<string> {
    const id = (ligne.id as string | undefined) ?? randomUUID()
    const valeurs: Record<string, unknown> = { ...ligne, id }
    const noms = Object.keys(valeurs)
    await db.query(`INSERT INTO ${table} (${noms.join(', ')}) VALUES (${noms.map((_, i) => `$${i + 1}`).join(', ')})`, noms.map((n) => valeurs[n]))
    return id
  }
  const compter = async (table: string, condition = 'true') =>
    Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${condition}`)).rows[0].n)
  const supprimerLeCompte = (compte: string) => db.query('DELETE FROM auth.users WHERE id = $1', [compte])
  const viderTout = () => db.exec(`TRUNCATE ${toutes.join(', ')} CASCADE;`)

  /** Joue `essai` avec, en plus du schéma, les clés données (ajoutées sur des tables vides, retirées ensuite). */
  async function avecCles(cles: readonly CleEtrangere[], essai: () => Promise<void>): Promise<void> {
    for (const [rang, c] of cles.entries()) await db.exec(contrainte(c, `variante_${rang}`))
    try {
      await essai()
    } finally {
      await viderTout()
      for (const [rang, c] of cles.entries()) await db.exec(`ALTER TABLE public.${c.table} DROP CONSTRAINT variante_${rang};`)
    }
  }

  beforeAll(async () => {
    db = await PGlite.create()
    const colonnes = colonnesDuSchema()
    await db.exec(schemaReduit(colonnes))
    toutes = ['auth.users', 'storage.objects', ...[...colonnes.keys()].map((t) => `public.${t}`)]
  })

  afterAll(async () => {
    await db.close()
  })

  beforeEach(async () => {
    await viderTout()
  })

  /** Un compte, sa fiche (et un service), ce qui la désigne, sa fiche de particulier ; un filleul et un autre client. */
  async function poserArtisan() {
    const compte = await poser('auth.users', {})
    const fiche = await poser('public.profiles_artisan', { user_id: compte, company_name: 'Artisan Exemple' })
    const autreCompte = await poser('auth.users', {})
    const filleul = await poser('public.profiles_artisan', { user_id: autreCompte, company_name: 'Filleul Exemple', referral_parrain_id: fiche })
    const clientAutre = await poser('auth.users', {})
    const ficheClientAutre = await poser('public.profiles_client', { id: clientAutre })
    // En production, la fiche de particulier a pour id le compte, et user_id vide.
    await poser('public.profiles_client', { id: compte })
    const service = await poser('public.services', { artisan_id: fiche })
    const reservation = await poser('public.bookings', { artisan_id: fiche, service_id: service, client_id: ficheClientAutre })
    await poser('public.bookings', { artisan_id: filleul, client_id: compte })
    await poser('public.reviews', { artisan_id: fiche, client_id: ficheClientAutre, booking_id: reservation })
    await poser('public.reviews', { artisan_id: filleul, client_id: compte })
    await poser('public.booking_reviews', { artisan_id: fiche, client_id: clientAutre })
    await poser('public.declarations_sociales', { artisan_id: fiche })
    const parrainage = await poser('public.referrals', { parrain_id: fiche, filleul_id: filleul })
    await poser('public.referral_risk_log', { artisan_id: fiche, referral_id: parrainage })
    // La fiche est aussi la filleule d'un autre parrain : ce parrainage reste (la base vide filleul_id), son journal
    // anti-fraude, qui désigne la fiche, part. Un avis sur la fiche sans réservation : seule sa ligne de la requête 3 le
    // retire (ceux d'une réservation partent avec elle, en cascade).
    const compteParrain = await poser('auth.users', {})
    const parrain = await poser('public.profiles_artisan', { user_id: compteParrain, company_name: 'Parrain Exemple' })
    const parrainageRecu = await poser('public.referrals', { parrain_id: parrain, filleul_id: fiche })
    await poser('public.referral_risk_log', { artisan_id: fiche, referral_id: parrainageRecu })
    await poser('public.reviews', { artisan_id: fiche, client_id: ficheClientAutre })
    await poser('public.availability', { artisan_id: fiche })
    await poser('public.pt_fiscal_series', { artisan_id: fiche })
    // Notifications : elles désignent le compte (relevé du 28/11/2026).
    await poser('public.artisan_notifications', { artisan_id: compte })
    // Messagerie du compte : ses conversations partent en cascade avec lui, avec les messages de son interlocuteur (un
    // message qu'il a envoyé, lui, retient le compte : test « cas A refusé »).
    const conversation = await poser('public.conversations', { artisan_id: compte, contact_id: clientAutre })
    await poser('public.conversation_messages', { conversation_id: conversation, sender_id: clientAutre })
    return { compte, fiche, filleul, autreCompte, clientAutre, ficheClientAutre, parrain, compteParrain, conversation }
  }

  it.each(VARIANTES)('cas A (%s) : la requête 3, puis « Delete user », efface sans erreur de clé tout ce qui retenait la fiche, et la fiche de particulier', async (_variante, cles) => {
    await avecCles(cles, async () => {
      const { compte, fiche, filleul, autreCompte, ficheClientAutre, parrain, compteParrain } = await poserArtisan()
      await db.exec(pour(REQUETE_3, compte, fiche))
      await supprimerLeCompte(compte)
      expect(await compter('auth.users', `id = '${compte}'`)).toBe(0)
      // La fiche et sa fiche de particulier (id = le compte) sont effacées ; le filleul garde la sienne, sans parrain.
      expect((await db.query('SELECT id, user_id, referral_parrain_id FROM public.profiles_artisan ORDER BY company_name')).rows).toEqual([
        { id: filleul, user_id: autreCompte, referral_parrain_id: null },
        { id: parrain, user_id: compteParrain, referral_parrain_id: null },
      ])
      expect((await db.query('SELECT id FROM public.profiles_client')).rows).toEqual([{ id: ficheClientAutre }])
      for (const table of ['reviews', 'booking_reviews', 'declarations_sociales', 'referral_risk_log', 'services', 'availability', 'pt_fiscal_series', 'artisan_notifications']) {
        expect(await compter(`public.${table}`, table === 'reviews' ? `artisan_id = '${fiche}' OR client_id = '${compte}'` : 'true'), table).toBe(0)
      }
      // Le parrainage que la fiche a reçu reste à son parrain, sans filleul ; ceux qu'elle a faits partent avec elle.
      expect((await db.query('SELECT parrain_id, filleul_id FROM public.referrals')).rows).toEqual([{ parrain_id: parrain, filleul_id: null }])
      expect(await compter('public.bookings')).toBe(0)
      expect(await compter('public.conversation_messages')).toBe(0)
    })
  })

  // Si la fiche ou la fiche de particulier part en cascade avec le compte, « Delete user » d'abord (l'ordre de la route,
  // et celui de la procédure avant le 28/11/2026) est refusé : la réservation reçue par la fiche, ou celle du particulier,
  // la désigne sans action. D'où l'ordre du cas A : requête 3, puis « Delete user ».
  it.each(VARIANTES.slice(1))('cas A (%s) : « Delete user » AVANT la requête 3 est refusé, rien n’est effacé', async (_variante, cles) => {
    await avecCles(cles, async () => {
      const { compte, fiche } = await poserArtisan()
      await expect(supprimerLeCompte(compte)).rejects.toMatchObject(REFUS_DE_CLE)
      expect(await compter('auth.users', `id = '${compte}'`)).toBe(1)
      expect(await compter('public.profiles_artisan', `id = '${fiche}'`)).toBe(1)
    })
  })

  it('cas A : sans les lignes ajoutées le 28/11/2026, la base refuse la requête 3 (clés sans action vers la fiche ou la fiche de particulier)', async () => {
    for (const retiree of [
      'delete from public.reviews where artisan_id', 'delete from public.declarations_sociales', 'delete from public.referral_risk_log',
      'update public.profiles_artisan set referral_parrain_id', 'delete from public.reviews where client_id',
    ]) {
      await viderTout()
      const { compte, fiche } = await poserArtisan()
      const amputee = REQUETE_3.split('\n').filter((l) => !l.startsWith(retiree)).join('\n')
      expect(amputee, retiree).not.toBe(REQUETE_3)
      await expect(db.exec(pour(amputee, compte, fiche)), retiree).rejects.toMatchObject(REFUS_DE_CLE)
    }
  })

  // Relevé du 28/11/2026 : conversation_messages.sender_id est sans action. PostgreSQL la vérifie avant que la cascade
  // conversations → conversation_messages n'efface les messages : un message envoyé dans SA conversation retient aussi le
  // compte (pas seulement celui d'un salarié dans la conversation de sa société). Pointages et DC4 d'une société : en
  // restrict (relecture adverse du 28/11/2026, reprise : la requête 3 bis ne les effaçait pas).
  it('cas A refusé : avis laissé, rapports de chantier, message envoyé (même dans sa propre conversation), pointages et DC4 retiennent le compte ; la requête 3 bis les efface, puis « Delete user » passe', async () => {
    const societe = await poser('auth.users', {})
    const salarie = await poser('auth.users', {})
    const interlocuteur = await poser('auth.users', {})
    const conversationSociete = await poser('public.conversations', { artisan_id: societe, contact_id: interlocuteur })
    await poser('public.conversation_messages', { conversation_id: conversationSociete, sender_id: interlocuteur })
    const retenues: Array<[string, () => Promise<unknown>]> = [
      ['avis laissé', () => poser('public.booking_reviews', { client_id: salarie })],
      ['rapport de chantier du compte', () => poser('public.rapports_btp', { owner_id: salarie })],
      ['rapport d’un autre sur un chantier du compte', async () => {
        const chantier = await poser('public.chantiers_btp', { owner_id: salarie })
        return poser('public.rapports_btp', { owner_id: societe, chantier_id: chantier })
      }],
      ['message dans une conversation de la société', () => poser('public.conversation_messages', { conversation_id: conversationSociete, sender_id: salarie })],
      ['message dans sa propre conversation, que la cascade emporterait', async () => {
        const sienne = await poser('public.conversations', { artisan_id: salarie, contact_id: interlocuteur })
        return poser('public.conversation_messages', { conversation_id: sienne, sender_id: salarie })
      }],
      ['pointages (compte d’une société)', () => poser('public.pointages_btp', { owner_id: salarie })],
      ['DC4 (compte d’une société)', () => poser('public.dc4_btp', { owner_id: salarie })],
    ]
    for (const [cas, poserRetenue] of retenues) {
      await poserRetenue()
      await expect(supprimerLeCompte(salarie), cas).rejects.toMatchObject(REFUS_DE_CLE)
      await db.exec(pour(REQUETE_3_BIS, salarie, ''))
      await supprimerLeCompte(salarie)
      expect(await compter('auth.users', `id = '${salarie}'`), cas).toBe(0)
      // Le compte est recréé pour le cas suivant.
      await poser('auth.users', { id: salarie })
    }
    // La conversation de la société reste, avec le message de son interlocuteur.
    expect((await db.query('SELECT sender_id FROM public.conversation_messages')).rows).toEqual([{ sender_id: interlocuteur }])
  })

  // Relecture adverse du 28/11/2026 (reprise) : le cas B n'avait pas de requête d'écriture pour ce que la cascade du compte
  // et de la fiche aurait effacé (disponibilités et notifications comprises : la requête 3 les effaçait par la mauvaise
  // colonne), ni la liste des colonnes de la fiche à vider, ni d'inventaire de ce qui reste.
  it('cas B : requêtes 3 (sans ses lignes « sauf cas B »), 5 et 7 : ne restent que les tables conservées, la fiche réduite à l’identité de l’émetteur et les chantiers qu’un document désigne, vidés ; l’inventaire ne compte plus que ce qui reste à faire à la main', async () => {
    const { compte, fiche, filleul, parrain, conversation, clientAutre } = await poserArtisan()
    await db.query(`UPDATE public.profiles_artisan SET bio = 'Présentation', phone = '0000000000', email = 'artisan@exemple.test', slug = 'artisan-exemple',
      siret = '00000000000000', legal_form = 'SARL', company_address = '1 rue de l’Exemple', insurance_name = 'Assureur Exemple', language = 'fr',
      logo_url = 'logos/x.png', kyc_status = 'approved' WHERE id = $1`, [fiche])
    const chantierGarde = await poser('public.chantiers_btp', {
      owner_id: compte, client: 'Client Exemple', adresse: '2 rue de l’Exemple', description: 'Description', equipe: 'Équipe Exemple',
    })
    const chantierLibre = await poser('public.chantiers_btp', { owner_id: compte, client: 'Client Exemple' })
    const serie = (await db.query<{ id: string }>('SELECT id FROM public.pt_fiscal_series')).rows[0].id
    // Conservés.
    await poser('public.devis', { artisan_id: fiche, artisan_user_id: compte, chantier_id: chantierGarde })
    await poser('public.factures', { artisan_id: fiche, artisan_user_id: compte })
    await poser('public.doc_sequences', { artisan_user_id: compte })
    await poser('public.pt_fiscal_documents', { series_id: serie })
    await poser('public.depenses_btp', { owner_id: compte, chantier_id: chantierGarde })
    await poser('public.user_storage', { user_id: compte, key: 'fixit_documents_x', value: '[{"numero":"DEV-1"}]' })
    await poser('public.user_storage', { user_id: compte, key: 'fixit_drafts_x', value: '[{"id":"b1"}]' })
    // Ce que la cascade du compte et de la fiche aurait effacé.
    await poser('public.photos', { artisan_id: fiche })
    await poser('public.credits_log', { artisan_id: fiche })
    await poser('public.marches_candidatures', { artisan_id: fiche, artisan_user_id: compte })
    await poser('public.booking_reviews', { client_id: compte })
    await poser('public.rapports_btp', { owner_id: compte, chantier_id: chantierLibre })
    await poser('public.conversation_messages', { conversation_id: conversation, sender_id: compte })
    await poser('public.pointages_btp', { owner_id: compte, chantier_id: chantierLibre })
    await poser('public.dc4_btp', { owner_id: compte })
    await poser('public.charges_fixes', { owner_id: compte })
    await poser('public.user_storage', { user_id: compte, key: 'fixit_reglages_x', value: '{"theme":"clair"}' })
    for (const table of ['analytics_events', 'audit_logs', 'data_requests']) await poser(`public.${table}`, { user_id: compte })
    // Une offre publiée : à effacer à la main, après avoir vu ce qui en dépend ; l'inventaire la montre.
    await poser('public.marches', { publisher_user_id: compte })

    await db.exec(pour(sansLignesCasB(REQUETE_3), compte, fiche))
    await db.exec(pour(REQUETE_5, compte, fiche))
    await db.exec(pour(REQUETE_7, compte, fiche))

    // Le compte et la fiche restent ; les tables conservées et les lignes qu'elles désignent aussi.
    expect(await compter('auth.users', `id = '${compte}'`)).toBe(1)
    for (const table of ['devis', 'factures', 'doc_sequences', 'pt_fiscal_documents', 'pt_fiscal_series', 'depenses_btp']) {
      expect(await compter(`public.${table}`), table).toBe(1)
    }
    expect((await db.query('SELECT key FROM public.user_storage ORDER BY key')).rows).toEqual([{ key: 'fixit_documents_x' }, { key: 'fixit_drafts_x' }])
    // Le chantier qu'un document désigne reste, vidé ; l'autre part.
    expect((await db.query('SELECT id, client, adresse, description, equipe, latitude, longitude FROM public.chantiers_btp')).rows).toEqual([
      { id: chantierGarde, client: null, adresse: null, description: null, equipe: null, latitude: null, longitude: null },
    ])
    // La fiche, dépubliée, garde l'identité de l'émetteur (et, à trancher, l'assurance) ; le reste reprend sa valeur par défaut.
    const [ligne] = (await db.query<Record<string, unknown>>('SELECT * FROM public.profiles_artisan WHERE id = $1', [fiche])).rows
    expect(ligne).toMatchObject({
      active: false, user_id: compte, company_name: 'Artisan Exemple', siret: '00000000000000', legal_form: 'SARL',
      company_address: '1 rue de l’Exemple', insurance_name: 'Assureur Exemple', language: 'fr',
      bio: null, phone: null, email: null, slug: null, logo_url: null, kyc_status: null,
    })
    // Rien de ce que la cascade aurait effacé ne reste ; le journal de sécurité reste, sans lien avec le compte.
    for (const [table, condition] of [
      ['availability', 'true'], ['artisan_notifications', 'true'], ['photos', 'true'], ['credits_log', 'true'], ['marches_candidatures', 'true'],
      ['booking_reviews', 'true'], ['rapports_btp', 'true'], ['conversations', 'true'], ['conversation_messages', 'true'], ['pointages_btp', 'true'],
      ['dc4_btp', 'true'], ['charges_fixes', 'true'], ['profiles_client', `id = '${compte}'`], ['services', 'true'], ['reviews', `artisan_id = '${fiche}'`],
      ['analytics_events', 'user_id IS NOT NULL'], ['audit_logs', 'user_id IS NOT NULL'], ['data_requests', 'user_id IS NOT NULL'],
    ] as const) {
      expect(await compter(`public.${table}`, condition), table).toBe(0)
    }
    expect(await compter('public.audit_logs')).toBe(1)
    // Parrainages : ceux de la fiche partent (avec leur journal) ; celui qu'elle a reçu reste à son parrain, sans filleul.
    expect((await db.query('SELECT parrain_id, filleul_id FROM public.referrals')).rows).toEqual([{ parrain_id: parrain, filleul_id: null }])
    expect((await db.query('SELECT referral_parrain_id FROM public.profiles_artisan WHERE id = $1', [filleul])).rows).toEqual([{ referral_parrain_id: null }])
    expect(await compter('public.conversations', `contact_id = '${clientAutre}'`)).toBe(0)

    // Inventaire (requête 6, lecture seule) : seules les tables conservées, le chantier gardé et l'offre publiée, à
    // effacer à la main.
    const inventaire = (await db.query<{ table_: string; colonne: string; lignes: number }>(pour(REQUETE_6, compte, fiche))).rows
    expect(inventaire.length).toBeGreaterThan(40)
    expect(inventaire.filter((l) => l.lignes > 0).map((l) => `${l.table_}.${l.colonne}`).sort()).toEqual([
      'chantiers_btp.owner_id', 'depenses_btp.owner_id', 'devis.artisan_id', 'devis.artisan_user_id', 'doc_sequences.artisan_user_id',
      'factures.artisan_id', 'factures.artisan_user_id', 'marches.publisher_user_id',
    ])
  })

  it('cas B : entière, la requête 3 est refusée (devis.artisan_id en restrict) et rien n’est effacé ; le compte ne peut pas être supprimé', async () => {
    const { compte, fiche } = await poserArtisan()
    const chantier = await poser('public.chantiers_btp', { owner_id: compte })
    await poser('public.devis', { artisan_id: fiche, artisan_user_id: compte, chantier_id: chantier })
    await poser('public.factures', { artisan_id: fiche, artisan_user_id: compte })
    await poser('public.doc_sequences', { artisan_user_id: compte })
    // Le compte ne peut pas être supprimé : les documents le désignent (sans action, restrict).
    await expect(supprimerLeCompte(compte)).rejects.toMatchObject(REFUS_DE_CLE)
    // Entière, la requête 3 est refusée (devis.artisan_id et factures.artisan_id en restrict) : rien n'est effacé.
    const avant = await compter('public.reviews')
    await expect(db.exec(pour(REQUETE_3, compte, fiche))).rejects.toMatchObject(REFUS_DE_CLE)
    expect(await compter('public.reviews')).toBe(avant)
    expect(await compter('public.profiles_artisan', `id = '${fiche}'`)).toBe(1)
  })

  it('relevé unique, seconde requête : les fichiers sous le dossier d’un compte ou d’une fiche disparus, et rien d’autre', async () => {
    const parti = randomUUID() // compte supprimé avant la mise en production, ses fichiers restés
    const ficheDisparue = randomUUID()
    const present = await poser('auth.users', {})
    const fichePresente = await poser('public.profiles_artisan', { user_id: present, company_name: 'Société Exemple', logo_url: `https://exemple.test/storage/v1/object/public/profile-photos/logos/${parti}/logo-societe.png` })
    const objets: Array<[string, string]> = [
      ['artisan-documents', `${parti}/kbis/piece-kbis.pdf`],
      ['artisan-documents', `misc/${parti}/document.pdf`],
      ['artisan-documents', `wallet/${ficheDisparue}/rc_pro/attestation.pdf`],
      ['artisan-photos', `${ficheDisparue}/chantier.jpg`],
      ['profile-photos', `logos/${ficheDisparue}/1764200000000_aaaaaaaa.png`],
      ['tracking', `proprietaires/${parti}/TRK-MIH2K3L4-AB12`],
      ['tracking', 'TRK-MIH2K3L4-AB12.json'],
      // Rien de ce qui suit n'est relevé : compte ou fiche présents, logo d'une société déposé par un salarié parti et que
      // sa fiche désigne encore, fichiers à la racine (première requête), autre seau, session d'un compte présent.
      ['artisan-documents', `${present}/kbis/piece-kbis.pdf`],
      ['artisan-photos', `${fichePresente}/chantier.jpg`],
      ['profile-photos', `logos/${parti}/logo-societe.png`],
      ['profile-photos', 'profiles/1764000000000_dddddddd.jpg'],
      ['artisan-documents', 'identity/1761000000000_abcd1234.jpg'],
      ['mission-reports', `${parti}/rapport.pdf`],
      ['tracking', `proprietaires/${present}/TRK-MIH2K3L5-CD34`],
      ['tracking', 'TRK-MIH2K3L5-CD34.json'],
      // Relecture adverse du 28/11/2026 (reprise) : ni les données des cabinets de syndic (GED, interventions, logo),
      // déposées sous le compte d'un cabinet ou d'un collaborateur partis, ni le sous-dossier d'un compte présent dont le
      // nom a la forme d'un identifiant.
      ['artisan-documents', `syndic-ged/${parti}/pv-ag.pdf`],
      ['artisan-documents', `syndic-interventions/${parti}/photo.jpg`],
      ['profile-photos', `syndic-logos/${parti}/logo.png`],
      ['artisan-documents', `${present}/${randomUUID()}/piece.pdf`],
    ]
    for (const [seau, nom] of objets) await poser('storage.objects', { bucket_id: seau, name: nom })
    const { rows } = await db.query<{ seau: string; chemin: string }>(RELEVE_UNIQUE)
    // Ordre de tri de la base (collation) laissé de côté : la liste, triée ici.
    const parOrdre = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
    expect(rows.map((r) => `${r.seau}/${r.chemin}`).sort(parOrdre)).toEqual([
      `artisan-documents/${parti}/kbis/piece-kbis.pdf`,
      `artisan-documents/misc/${parti}/document.pdf`,
      `artisan-documents/wallet/${ficheDisparue}/rc_pro/attestation.pdf`,
      `artisan-photos/${ficheDisparue}/chantier.jpg`,
      `profile-photos/logos/${ficheDisparue}/1764200000000_aaaaaaaa.png`,
      'tracking/TRK-MIH2K3L4-AB12.json',
      `tracking/proprietaires/${parti}/TRK-MIH2K3L4-AB12`,
    ].sort(parOrdre))
  })
})

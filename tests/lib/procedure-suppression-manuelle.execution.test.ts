// @vitest-environment node
// tests/lib/procedure-suppression-manuelle.execution.test.ts
//
// Procédure du support (docs/conformite/sentry-alerts.md, « Suppression faite à la main »), EXÉCUTÉE sur un vrai
// PostgreSQL (PGlite, en mémoire ; aucune base distante) : les requêtes sont lues dans la procédure et lancées telles
// quelles, en un seul envoi chacune, comme dans l'éditeur SQL de Supabase (transaction implicite : une erreur annule
// tout). Schéma réduit de la production (tests/helpers/schema-suppression-compte.ts) : les clés étrangères du relevé du
// 28/11/2026 telles qu'elles seront une fois la migration 20261128b appliquée (CLES_APRES_MIGRATION_20261128B :
// profiles_artisan.user_id en set null), la fiche avec ses 90 colonnes de la production et les chantiers avec leurs 25,
// ni plus ni moins (une requête qui nommerait une colonne absente de la production y échoue, 42703).
// - cas A : la requête 3, puis « Delete user », efface tout ce qui retenait la fiche et la fiche de particulier (id = le
//   compte), crédit d'un filleul détaché compris, sans erreur de clé, et les favoris, les séries fiscales du compte et
//   le journal de l'équipe d'une société ; les filleuls gardent leur fiche, sans parrain. « Delete user » AVANT la
//   requête 3 : refusé avant la migration dès que la fiche a une réservation ; après (clé en set null et déclencheur de
//   la migration, chargée telle quelle), il passe mais laisse la fiche, user_id vide, dépubliée et pleine, et la fiche de
//   particulier : d'où la requête 3 d'abord ;
// - requête de départ : compte, fiche et société d'un salarié, depuis l'adresse du demandeur ;
// - requête 3 ter : les accès d'un résident refermés depuis son adresse, ou depuis la fiche de son lot quand l'adresse
//   n'est plus connue ; celle des autres occupants n'est pas touchée ;
// - cas A refusé : un avis laissé, un rapport de chantier (par le compte ou par un chantier du compte), un message envoyé
//   par le compte, dans la conversation d'une société ou dans la sienne (la clé sans action est vérifiée avant la
//   cascade des conversations), les pointages et les DC4 d'une société retiennent le compte ; la requête 3 bis les
//   efface, puis « Delete user » passe ;
// - cas B : les requêtes 3 (sans ses lignes « sauf cas B »), 5 et 7 ne laissent que les tables conservées, la fiche
//   réduite à l'identité de l'émetteur et les chantiers qu'un document conservé désigne, vidés ; l'inventaire (requête 6)
//   ne compte plus rien d'autre que ce qui reste à faire à la main ; entière, la requête 3 est refusée (devis.artisan_id
//   en restrict) et rien n'est effacé ; le compte ne peut pas être supprimé ;
// - requêtes 1 et 2 et vérification d'un fichier à vérifier (alerte 8), sur les 90 colonnes de la production : un compte
//   et sa fiche, un salarié et sa société, un fichier que désigne id_document_verso_url ; chaque requête de la procédure
//   qui nomme public.profiles_artisan s'exécute sur ce schéma ;
// - requête 1 confrontée à dossiersDuCompte (lib/suppression-compte-fichiers.ts) : exactement les fichiers des dossiers
//   que la route efface, dans chaque seau (documents des salariés et justificatifs des contas compris, constat du
//   19/12/2026), pour un titulaire et pour un salarié, avec et sans fiche, jamais ceux d'un autre compte ;
// - relevé unique : la seconde requête relève les fichiers sous le dossier d'un compte ou d'une fiche disparus, et rien
//   d'autre (jamais ceux des cabinets de syndic, ni les sous-dossiers d'un compte présent) ; la troisième, les fichiers
//   posés à la racine des seaux de dépôt que plus rien ne désigne ;
// - cinquième passe, décisions de Frédéric du 28/11/2026 : le parrainage par lequel la fiche s'est inscrite reste à son
//   parrain sans rien de son inscription (adresses IP, dates du clic et de l'inscription, identifiants de paiement), sans
//   journal (lignes écrites au nom du parrain comprises), et le crédit du parrain ne nomme plus la fiche, aux cas A et B ;
//   au cas B, le message du compte dans la conversation d'une autre partie y reste, sans expéditeur (requête 5) ;
// - documents tenus pour une société BTP, décision de Frédéric du 19/12/2026 (effacés avec son compte) : au cas B, la
//   requête 5 efface ses documents des salariés et de l'entreprise, ses notes de frais et ses documents d'obra ; sur les
//   migrations réelles 20261204 et 20261204c, effacer avant elle les fiches des employés (ce que donne l'inventaire) est
//   refusé, un document désignant sa fiche sans action ; après elle, elles s'effacent, les justificatifs des notes de
//   frais partis en cascade, et une autre société garde tout ; la requête 5 n'efface aucune fiche avant ces documents.
// Comptes et chemins fictifs (UUID aléatoires) ; aucune donnée réelle.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { ECHAFAUDAGE_SUPABASE_SQL, lireMigrationQr } from '../helpers/pglite-signalements'
import { CLES_APRES_MIGRATION_20261128B, CLE_FICHE_VERS_COMPTE, nomCle } from '../helpers/cles-suppression-compte'
import {
  PROCEDURE, blocSql, blocsSqlDeLaSection, colonnesDuSchema, pour, schemaReduit, tablesDuSchema,
} from '../helpers/schema-suppression-compte'
import { dossiersDuCompte } from '@/lib/suppression-compte-fichiers'

/** Migration 20261128b, chargée telle quelle : la clé y est déjà en set null, elle pose son déclencheur. */
const MIGRATION_20261128B = lireMigrationQr('20261128b_profiles_artisan_user_id_set_null.sql')
const REQUETE_DEPART = blocSql('Requête de départ —')
const REQUETE_3 = blocSql('Requête 3 —')
const REQUETE_3_BIS = blocSql('Requête 3 bis —')
const REQUETE_5 = blocSql('Requête 5 —')
const REQUETE_6 = blocSql('Requête 6 —')
const REQUETE_7 = blocSql('Requête 7 —')
const REQUETE_1 = blocSql('Requête 1 —')
const REQUETE_2 = blocSql('Requête 2 —')
const VERIFICATION = blocSql('**Vérification d\'un fichier à vérifier**')
const [, RELEVE_UNIQUE, RELEVE_UNIQUE_RACINES] = blocsSqlDeLaSection('### Relevé unique', '## Configuration recommandée')

/** Requête 3 telle que le cas B la lance : sans ses lignes « sauf cas B ». */
const sansLignesCasB = (sql: string) => sql.split('\n').filter((l) => !l.includes('-- sauf cas B')).join('\n')

const CLES = CLES_APRES_MIGRATION_20261128B
/** Nom, dans le schéma réduit, de la clé de la fiche vers le compte (cle_<rang>). */
const CLE_FICHE = `cle_${CLES.findIndex((c) => nomCle(c) === nomCle(CLE_FICHE_VERS_COMPTE) && c.cible === CLE_FICHE_VERS_COMPTE.cible)}`
/** Refus d'une clé étrangère : 23503 (sans action, foreign_key_violation) ou 23001 (restrict, restrict_violation). */
const REFUS_DE_CLE = { code: expect.stringMatching(/^23(503|001)$/) }

/** Ce qu'un parrainage note de l'inscription de son filleul (/api/referral/click, lib/referral-signup.ts, webhook Stripe). */
const TRACES_INSCRIPTION = {
  ip_clic: '192.0.2.1', ip_inscription: '192.0.2.2', date_clic: '2026-11-01T10:00:00Z', date_inscription: '2026-11-01T10:05:00Z',
  stripe_customer_id_filleul: 'cus_exemple', stripe_payment_method_filleul: 'pm_exemple',
}
/** Le parrainage reçu par la fiche, tel qu'il reste à son parrain après la requête 3 (et la suppression, ou la requête 5). */
const LECTURE_PARRAINAGE_RECU = `SELECT parrain_id, filleul_id, ${Object.keys(TRACES_INSCRIPTION).join(', ')} FROM public.referrals`
const PARRAINAGE_SANS_FILLEUL = { filleul_id: null, ...Object.fromEntries(Object.keys(TRACES_INSCRIPTION).map((c) => [c, null])) }

describe('procédure du support, exécutée (PGlite) : requêtes 1, 2, 3, 3 bis, 5, 6 et 7, vérification, cas A et B, relevé unique', () => {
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

  /** Joue `essai` avec la clé de la fiche vers le compte en cascade, comme avant la migration 20261128b. */
  async function avantLaMigration(essai: () => Promise<void>): Promise<void> {
    const changer = (action: string) => db.exec(`ALTER TABLE public.profiles_artisan DROP CONSTRAINT ${CLE_FICHE}, `
      + `ADD CONSTRAINT ${CLE_FICHE} FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE ${action};`)
    await changer('CASCADE')
    try {
      await essai()
    } finally {
      await viderTout()
      await changer('SET NULL')
    }
  }

  beforeAll(async () => {
    db = await PGlite.create()
    // pt_fiscal_documents : un document fiscal portugais conservé au cas B ; sa colonne series_id n'a pas de clé en
    // production (relevé du 28/11/2026).
    // referral_risk_log : adresse IP, navigateur et type de l'événement, que le clic écrit au nom du parrain.
    const colonnes = colonnesDuSchema(CLES, [REQUETE_3, REQUETE_3_BIS, REQUETE_5, REQUETE_7], {
      pt_fiscal_documents: ['series_id'], referral_risk_log: ['ip', 'detail', 'type_evenement'],
    })
    await db.exec(schemaReduit(colonnes, CLES))
    // Le déclencheur de la migration, qui dépublie la fiche dont le compte disparaît : la production une fois la migration
    // appliquée.
    await db.exec(MIGRATION_20261128B)
    toutes = tablesDuSchema(colonnes)
  })

  afterAll(async () => {
    await db.close()
  })

  beforeEach(async () => {
    await viderTout()
  })

  /**
   * Un compte, sa fiche (et un service), ce qui la désigne, sa fiche de particulier ; un filleul, crédité d'un parrainage
   * de la fiche, et un autre client.
   */
  async function poserArtisan() {
    const compte = await poser('auth.users', {})
    const fiche = await poser('public.profiles_artisan', { user_id: compte, company_name: 'Artisan Exemple', phone: '0000000000' })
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
    // Le crédit que le filleul a reçu de ce parrainage (credits_log.referral_id, sans action) : il reste au filleul.
    const creditFilleul = await poser('public.credits_log', { artisan_id: filleul, referral_id: parrainage })
    // La fiche est aussi la filleule d'un autre parrain : ce parrainage reste (la base vide filleul_id), son journal
    // anti-fraude, qui désigne la fiche, part. Un avis sur la fiche sans réservation : seule sa ligne de la requête 3 le
    // retire (ceux d'une réservation partent avec elle, en cascade).
    const compteParrain = await poser('auth.users', {})
    const parrain = await poser('public.profiles_artisan', { user_id: compteParrain, company_name: 'Parrain Exemple' })
    // Ce que ce parrainage a noté de l'inscription de la fiche (clic, inscription, premier paiement), son journal écrit au
    // nom du parrain (clic : adresse IP, navigateur ; récompense) et le crédit du parrain, qui nomme la fiche : effacés
    // de ce qui la concerne par la requête 3 (décision de Frédéric du 28/11/2026).
    const parrainageRecu = await poser('public.referrals', { parrain_id: parrain, filleul_id: fiche, ...TRACES_INSCRIPTION })
    await poser('public.referral_risk_log', { artisan_id: fiche, referral_id: parrainageRecu })
    await poser('public.referral_risk_log', {
      artisan_id: parrain, referral_id: parrainageRecu, type_evenement: 'clic', ip: '192.0.2.1', detail: '{"user_agent":"Navigateur exemple"}',
    })
    await poser('public.referral_risk_log', { artisan_id: parrain, referral_id: parrainageRecu, type_evenement: 'recompense_distribuee' })
    await poser('public.credits_log', { artisan_id: parrain, referral_id: parrainageRecu, description: `Parrainage validé — filleul ${fiche}` })
    await poser('public.reviews', { artisan_id: fiche, client_id: ficheClientAutre })
    await poser('public.availability', { artisan_id: fiche })
    await poser('public.pt_fiscal_series', { artisan_id: fiche })
    // Séries fiscales du compte (/api/portugal-fiscal/series), favoris du particulier (/api/favorites), journal de
    // l'équipe de la société (/api/pro/team) : ils désignent le compte, sans clé.
    await poser('public.pt_fiscal_series', { artisan_id: compte })
    await poser('public.client_favorites', { client_id: compte })
    await poser('public.pro_team_audit_log', { company_id: compte })
    // Notifications : elles désignent le compte (relevé du 28/11/2026).
    await poser('public.artisan_notifications', { artisan_id: compte })
    // Messagerie du compte : ses conversations partent en cascade avec lui, avec les messages de son interlocuteur (un
    // message qu'il a envoyé, lui, retient le compte : test « cas A refusé »).
    const conversation = await poser('public.conversations', { artisan_id: compte, contact_id: clientAutre })
    await poser('public.conversation_messages', { conversation_id: conversation, sender_id: clientAutre })
    return { compte, fiche, filleul, autreCompte, clientAutre, ficheClientAutre, parrain, compteParrain, conversation, creditFilleul }
  }

  it('cas A : la requête 3, puis « Delete user », efface sans erreur de clé tout ce qui retenait la fiche, et la fiche de particulier', async () => {
    const { compte, fiche, filleul, autreCompte, ficheClientAutre, parrain, compteParrain, creditFilleul } = await poserArtisan()
    await db.exec(pour(REQUETE_3, { compte, fiche }))
    await supprimerLeCompte(compte)
    expect(await compter('auth.users', `id = '${compte}'`)).toBe(0)
    // La fiche et sa fiche de particulier (id = le compte) sont effacées ; le filleul garde la sienne, sans parrain.
    expect((await db.query('SELECT id, user_id, referral_parrain_id FROM public.profiles_artisan ORDER BY company_name')).rows).toEqual([
      { id: filleul, user_id: autreCompte, referral_parrain_id: null },
      { id: parrain, user_id: compteParrain, referral_parrain_id: null },
    ])
    expect((await db.query('SELECT id FROM public.profiles_client')).rows).toEqual([{ id: ficheClientAutre }])
    for (const table of [
      'reviews', 'booking_reviews', 'declarations_sociales', 'referral_risk_log', 'services', 'availability', 'pt_fiscal_series', 'artisan_notifications',
      'client_favorites', 'pro_team_audit_log',
    ]) {
      expect(await compter(`public.${table}`, table === 'reviews' ? `artisan_id = '${fiche}' OR client_id = '${compte}'` : 'true'), table).toBe(0)
    }
    // Le parrainage que la fiche a reçu reste à son parrain, sans filleul ni rien de son inscription, sans journal (le
    // compte de referral_risk_log à 0, plus haut, comprend les lignes écrites au nom du parrain) ; le crédit du parrain ne
    // nomme plus la fiche. Celui qu'elle a fait part avec elle, et le crédit que le filleul en avait reçu lui reste, sans
    // ce lien.
    expect((await db.query(LECTURE_PARRAINAGE_RECU)).rows).toEqual([{ parrain_id: parrain, ...PARRAINAGE_SANS_FILLEUL }])
    expect((await db.query('SELECT id, artisan_id, referral_id, description FROM public.credits_log ORDER BY artisan_id = $1', [parrain])).rows).toEqual([
      { id: creditFilleul, artisan_id: filleul, referral_id: null, description: null },
      { id: expect.any(String), artisan_id: parrain, referral_id: expect.any(String), description: 'Parrainage validé' },
    ])
    expect(await compter('public.bookings')).toBe(0)
    expect(await compter('public.conversation_messages')).toBe(0)
  })

  // « Delete user » d'abord (l'ordre de la route, et celui de la procédure avant le 28/11/2026) : refusé tant que la fiche
  // part en cascade avec le compte (relevé du 28/11/2026) ; une fois la migration 20261128b appliquée, il passe mais
  // laisse la fiche, user_id vide et toujours active, et la fiche de particulier. D'où l'ordre du cas A : requête 3, puis
  // « Delete user ».
  it('« Delete user » AVANT la requête 3 : refusé avant la migration 20261128b, rien n’est effacé', async () => {
    await avantLaMigration(async () => {
      const { compte, fiche } = await poserArtisan()
      await expect(supprimerLeCompte(compte)).rejects.toMatchObject(REFUS_DE_CLE)
      expect(await compter('auth.users', `id = '${compte}'`)).toBe(1)
      expect(await compter('public.profiles_artisan', `id = '${fiche}'`)).toBe(1)
    })
  })

  it('« Delete user » AVANT la requête 3, après la migration 20261128b : il passe, mais la fiche reste, user_id vide, dépubliée par le déclencheur et pleine, avec la fiche de particulier', async () => {
    const { compte, fiche } = await poserArtisan()
    await db.query('UPDATE public.profiles_artisan SET active = true WHERE id = $1', [fiche])
    await supprimerLeCompte(compte)
    expect(await compter('auth.users', `id = '${compte}'`)).toBe(0)
    expect((await db.query('SELECT user_id, active, phone FROM public.profiles_artisan WHERE id = $1', [fiche])).rows).toEqual([
      { user_id: null, active: false, phone: '0000000000' },
    ])
    expect(await compter('public.profiles_client', `id = '${compte}'`)).toBe(1)
    // La requête 3, lancée ensuite, efface encore tout.
    await db.exec(pour(REQUETE_3, { compte, fiche }))
    expect(await compter('public.profiles_artisan', `id = '${fiche}'`)).toBe(0)
    expect(await compter('public.profiles_client', `id = '${compte}'`)).toBe(0)
  })

  it('cas A : sans les lignes ajoutées le 28/11/2026, la base refuse la requête 3 (clés sans action vers la fiche, ses parrainages ou la fiche de particulier)', async () => {
    for (const retiree of [
      'delete from public.reviews where artisan_id', 'delete from public.declarations_sociales', 'delete from public.referral_risk_log',
      'update public.profiles_artisan set referral_parrain_id', 'delete from public.reviews where client_id',
      'update public.credits_log set referral_id',
    ]) {
      await viderTout()
      const { compte, fiche } = await poserArtisan()
      const amputee = REQUETE_3.split('\n').filter((l) => !l.startsWith(retiree)).join('\n')
      expect(amputee, retiree).not.toBe(REQUETE_3)
      await expect(db.exec(pour(amputee, { compte, fiche })), retiree).rejects.toMatchObject(REFUS_DE_CLE)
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
      await db.exec(pour(REQUETE_3_BIS, { compte: salarie }))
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
    const { compte, fiche, filleul, autreCompte, parrain, conversation, clientAutre, creditFilleul } = await poserArtisan()
    await db.query(`UPDATE public.profiles_artisan SET bio = 'Présentation', phone = '0000000000', email = 'artisan@exemple.test', slug = 'artisan-exemple',
      siret = '00000000000000', legal_form = 'SARL', company_address = '1 rue de l’Exemple', insurance_name = 'Assureur Exemple', language = 'fr',
      logo_url = 'logos/x.png', kyc_status = 'approved' WHERE id = $1`, [fiche])
    const chantierGarde = await poser('public.chantiers_btp', {
      owner_id: compte, titre: 'Chantier Exemple', client: 'Client Exemple', adresse: '2 rue de l’Exemple', ville: 'Exempleville',
      code_postal: '00000', description: 'Description', equipe: 'Équipe Exemple', membres_ids: [randomUUID()],
      sous_taches: JSON.stringify([{ titre: 'Tâche exemple' }]), budget: '1000',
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
    // Un message du compte dans la conversation d'une autre partie (celle d'une société, pour un salarié).
    const conversationAilleurs = await poser('public.conversations', { artisan_id: autreCompte, contact_id: clientAutre })
    const messageAilleurs = await poser('public.conversation_messages', { conversation_id: conversationAilleurs, sender_id: compte })
    await poser('public.pointages_btp', { owner_id: compte, chantier_id: chantierLibre })
    await poser('public.dc4_btp', { owner_id: compte })
    await poser('public.charges_fixes', { owner_id: compte })
    // Documents tenus pour la société, effacés avec elle (décision de Frédéric du 19/12/2026).
    for (const table of ['documents_salaries_btp', 'contas_btp', 'documents_obra_btp']) await poser(`public.${table}`, { owner_id: compte })
    await poser('public.user_storage', { user_id: compte, key: 'fixit_reglages_x', value: '{"theme":"clair"}' })
    for (const table of ['analytics_events', 'audit_logs', 'data_requests']) await poser(`public.${table}`, { user_id: compte })
    // Une offre publiée : à effacer à la main, après avoir vu ce qui en dépend ; l'inventaire la montre.
    await poser('public.marches', { publisher_user_id: compte })

    await db.exec(pour(sansLignesCasB(REQUETE_3), { compte, fiche }))
    await db.exec(pour(REQUETE_5, { compte, fiche }))
    await db.exec(pour(REQUETE_7, { compte, fiche }))

    // Le compte et la fiche restent ; les tables conservées et les lignes qu'elles désignent aussi (les séries de la fiche
    // et du compte).
    expect(await compter('auth.users', `id = '${compte}'`)).toBe(1)
    for (const table of ['devis', 'factures', 'doc_sequences', 'pt_fiscal_documents', 'depenses_btp']) {
      expect(await compter(`public.${table}`), table).toBe(1)
    }
    expect(await compter('public.pt_fiscal_series', `artisan_id IN ('${fiche}', '${compte}')`)).toBe(2)
    // Favoris et journal de l'équipe : effacés au cas B aussi (la requête 3, sans ses lignes « sauf cas B »).
    for (const table of ['client_favorites', 'pro_team_audit_log']) expect(await compter(`public.${table}`), table).toBe(0)
    expect((await db.query('SELECT key FROM public.user_storage ORDER BY key')).rows).toEqual([{ key: 'fixit_documents_x' }, { key: 'fixit_drafts_x' }])
    // Le chantier qu'un document désigne reste, vidé (colonnes de la production) ; l'autre part.
    expect((await db.query(`SELECT id, titre, budget, client, adresse, ville, code_postal, description, sous_taches, equipe, membres_ids,
      latitude, longitude FROM public.chantiers_btp`)).rows).toEqual([{
      id: chantierGarde, titre: 'Chantier Exemple', budget: '1000', client: null, adresse: null, ville: null, code_postal: null,
      description: null, sous_taches: [], equipe: null, membres_ids: [], latitude: null, longitude: null,
    }])
    // La fiche, dépubliée, garde l'identité de l'émetteur (et, à trancher, l'assurance) ; le reste reprend sa valeur par défaut.
    const [ligne] = (await db.query<Record<string, unknown>>('SELECT * FROM public.profiles_artisan WHERE id = $1', [fiche])).rows
    expect(ligne).toMatchObject({
      active: false, user_id: compte, company_name: 'Artisan Exemple', siret: '00000000000000', legal_form: 'SARL',
      company_address: '1 rue de l’Exemple', insurance_name: 'Assureur Exemple', language: 'fr',
      bio: null, phone: null, email: null, slug: null, logo_url: null, kyc_status: null,
    })
    // Rien de ce que la cascade aurait effacé ne reste ; le journal de sécurité reste, sans lien avec le compte.
    for (const [table, condition] of [
      ['availability', 'true'], ['artisan_notifications', 'true'], ['photos', 'true'], ['credits_log', `artisan_id = '${fiche}'`], ['marches_candidatures', 'true'],
      ['booking_reviews', 'true'], ['rapports_btp', 'true'], ['conversations', `artisan_id = '${compte}' OR contact_id = '${compte}'`],
      ['conversation_messages', `sender_id = '${compte}' OR conversation_id = '${conversation}'`], ['pointages_btp', 'true'],
      ['dc4_btp', 'true'], ['charges_fixes', 'true'], ['profiles_client', `id = '${compte}'`], ['services', 'true'], ['reviews', `artisan_id = '${fiche}'`],
      ['documents_salaries_btp', 'true'], ['contas_btp', 'true'], ['documents_obra_btp', 'true'],
      ['analytics_events', 'user_id IS NOT NULL'], ['audit_logs', 'user_id IS NOT NULL'], ['data_requests', 'user_id IS NOT NULL'],
    ] as const) {
      expect(await compter(`public.${table}`, condition), table).toBe(0)
    }
    expect(await compter('public.audit_logs')).toBe(1)
    // Parrainages : ceux de la fiche partent (avec leur journal ; le crédit du filleul reste, sans lien) ; celui qu'elle a
    // reçu reste à son parrain, sans filleul ni rien de son inscription, sans journal ; le crédit du parrain ne nomme plus
    // la fiche.
    expect((await db.query(LECTURE_PARRAINAGE_RECU)).rows).toEqual([{ parrain_id: parrain, ...PARRAINAGE_SANS_FILLEUL }])
    expect(await compter('public.referral_risk_log')).toBe(0)
    expect((await db.query('SELECT description FROM public.credits_log WHERE artisan_id = $1', [parrain])).rows).toEqual([{ description: 'Parrainage validé' }])
    expect((await db.query('SELECT referral_id FROM public.credits_log WHERE id = $1', [creditFilleul])).rows).toEqual([{ referral_id: null }])
    // Le message que le compte a envoyé dans la conversation d'une autre partie y reste, sans expéditeur (requête 5, comme
    // la suppression une fois la migration 20261128c appliquée).
    expect((await db.query('SELECT id, sender_id FROM public.conversation_messages')).rows).toEqual([{ id: messageAilleurs, sender_id: null }])
    expect((await db.query('SELECT referral_parrain_id FROM public.profiles_artisan WHERE id = $1', [filleul])).rows).toEqual([{ referral_parrain_id: null }])
    expect(await compter('public.conversations', `id = '${conversation}'`)).toBe(0)
    expect(await compter('public.conversations', `contact_id = '${clientAutre}'`)).toBe(1)

    // Inventaire (requête 6, lecture seule) : seules les tables conservées, la fiche gardée, le chantier gardé et l'offre
    // publiée, à effacer à la main.
    const inventaire = (await db.query<{ table_: string; colonne: string; lignes: number }>(pour(REQUETE_6, { compte, fiche }))).rows
    expect(inventaire.length).toBeGreaterThan(40)
    expect(inventaire.filter((l) => l.lignes > 0).map((l) => `${l.table_}.${l.colonne}`).sort()).toEqual([
      'chantiers_btp.owner_id', 'depenses_btp.owner_id', 'devis.artisan_id', 'devis.artisan_user_id', 'doc_sequences.artisan_user_id',
      'factures.artisan_id', 'factures.artisan_user_id', 'marches.publisher_user_id', 'profiles_artisan.user_id',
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
    await expect(db.exec(pour(REQUETE_3, { compte, fiche }))).rejects.toMatchObject(REFUS_DE_CLE)
    expect(await compter('public.reviews')).toBe(avant)
    expect(await compter('public.profiles_artisan', `id = '${fiche}'`)).toBe(1)
  })

  // Constat 1 du contrôle final de la quatrième passe : sur le schéma de la production, les requêtes 1 et 2 et la
  // vérification échouaient toutes (« column … id_document_url does not exist »).
  it('requête 2, sur les 90 colonnes de la production : les fichiers que désignent les colonnes d’un compte et de sa fiche, id_document_verso_url comprise', async () => {
    const compte = await poser('auth.users', { raw_user_meta_data: JSON.stringify({ profile_photo_url: `https://exemple.test/storage/v1/object/public/profile-photos/clients/${randomUUID()}/photo.jpg` }) })
    const verso = 'identity-verso/1761000000000_efgh5678.jpg'
    await poser('public.profiles_artisan', { user_id: compte, logo_url: 'https://exemple.test/storage/v1/object/public/profile-photos/logos/1764000000000_dddddddd.png', kbis_url: 'kbis/1761000000000_abcd1234.pdf', id_document_verso_url: verso })
    await poser('public.profiles_artisan', { user_id: await poser('auth.users', {}), id_document_verso_url: 'identity-verso/autre.jpg' })
    const { rows } = await db.query<Record<string, unknown>>(pour(REQUETE_2, { compte }))
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.source === 'fiche')).toMatchObject({ kbis_url: 'kbis/1761000000000_abcd1234.pdf', id_document_verso_url: verso, insurance_url: null })
    expect(String(rows.find((r) => r.source === 'compte')?.logo_url)).toMatch(/profile-photos\/clients\//)
  })

  it('requête 1, sur les 90 colonnes de la production : un salarié et sa société ; ce que désigne une fiche de la société (id_document_verso_url comprise) reste à elle', async () => {
    const societe = await poser('auth.users', {})
    const salarie = await poser('auth.users', {})
    const pieceSociete = `${salarie}/identity-verso/piece-du-titulaire.jpg`
    await poser('public.profiles_artisan', { user_id: societe, id_document_verso_url: pieceSociete, logo_url: `https://exemple.test/storage/v1/object/public/profile-photos/logos/${salarie}/logo.png` })
    for (const [seau, nom] of [
      ['artisan-documents', `${salarie}/wallet/attestation.pdf`], // les siens
      ['artisan-documents', `misc/${salarie}/document.pdf`],
      ['artisan-documents', pieceSociete], // désigné par la fiche de la société : reste à elle
      ['profile-photos', `logos/${salarie}/logo.png`], // logo de la société changé par le salarié : jamais relevé
      ['artisan-documents', `${societe}/kbis/piece-kbis.pdf`], // à la société
    ] as const) await poser('storage.objects', { bucket_id: seau, name: nom })
    const { rows } = await db.query<{ seau: string; chemin: string }>(pour(REQUETE_1, { compte: salarie, fiche: '', societe }))
    expect(rows.map((r) => `${r.seau}/${r.chemin}`).sort()).toEqual([
      `artisan-documents/${salarie}/wallet/attestation.pdf`, `artisan-documents/misc/${salarie}/document.pdf`,
    ].sort())
  })

  it('requête 1 : les documents d’obra pour l’équipe (migration 20261218) avec le compte de la société, jamais avec celui d’un salarié', async () => {
    const societe = await poser('auth.users', {})
    const salarie = await poser('auth.users', {})
    const autre = await poser('auth.users', {})
    // Un dossier au nom du salarié (ancienne société à lui, par exemple) : jamais relevé avec son compte de salarié.
    for (const nom of [societe, autre, salarie].map((dossier) => `${dossier}/${randomUUID()}_${randomUUID()}.pdf`)) {
      await poser('storage.objects', { bucket_id: 'documents-obra', name: nom })
    }
    const titulaire = await db.query<{ seau: string; chemin: string }>(pour(REQUETE_1, { compte: societe, fiche: '', societe: '' }))
    expect(titulaire.rows.map((r) => `${r.seau}/${r.chemin.split('/')[0]}`)).toEqual([`documents-obra/${societe}`])
    const employe = await db.query<{ seau: string; chemin: string }>(pour(REQUETE_1, { compte: salarie, fiche: '', societe }))
    expect(employe.rows).toEqual([])
  })

  // Constat du 19/12/2026 : la requête 1 oubliait les dossiers de la société dans les seaux documents-salaries et
  // contas-btp, que la route efface en production depuis le 04/12/2026 et le 06/12/2026 (#943, #944). Confrontée ici à
  // dossiersDuCompte, dossier par dossier : un seau que la route efface et que la requête 1 oublie fait échouer ce test.
  it('requête 1 : exactement les fichiers des dossiers que la route efface (dossiersDuCompte), dans chaque seau, pour un titulaire et pour un salarié, avec et sans fiche', async () => {
    const compte = randomUUID()
    const fiche = randomUUID()
    const societe = randomUUID()
    const sortes = [
      { sorte: 'titulaire avec fiche', fiche, societe: '' },
      { sorte: 'titulaire sans fiche', fiche: '', societe: '' },
      { sorte: 'salarié sans fiche', fiche: '', societe },
      { sorte: 'salarié avec sa fiche', fiche, societe },
    ]
    /** `seau/chemin` de deux fichiers sous chaque dossier que la route efface pour ce compte, le second dans un sous-dossier. */
    const fichiersDe = (userId: string, ficheId: string, sousCompteSociete: boolean) =>
      dossiersDuCompte({ userId, ficheId: ficheId || null, sousCompteSociete })
        .flatMap(({ seau, dossier }) => [`${seau}/${dossier}/fichier.pdf`, `${seau}/${dossier}/sous-dossier/fichier.pdf`])
    // Ceux de chaque sorte de ce compte, et ceux d'un autre compte et de sa fiche, qu'aucune ne relève.
    const poses = new Set([...sortes.flatMap((s) => fichiersDe(compte, s.fiche, s.societe !== '')), ...fichiersDe(randomUUID(), randomUUID(), false)])
    for (const objet of poses) {
      const [seau] = objet.split('/', 1)
      await poser('storage.objects', { bucket_id: seau, name: objet.slice(seau.length + 1) })
    }
    for (const s of sortes) {
      const { rows } = await db.query<{ seau: string; chemin: string }>(pour(REQUETE_1, { compte, fiche: s.fiche, societe: s.societe }))
      expect(rows.map((r) => `${r.seau}/${r.chemin}`).sort(), s.sorte).toEqual(fichiersDe(compte, s.fiche, s.societe !== '').sort())
    }
  })

  it('vérification d’un fichier à vérifier (alerte 8), sur les 90 colonnes de la production : un fichier que désigne id_document_verso_url est trouvé, un autre non', async () => {
    const verso = 'identity-verso/1761000000000_efgh5678.jpg'
    const fiche = await poser('public.profiles_artisan', { user_id: await poser('auth.users', {}), id_document_verso_url: `https://exemple.test/storage/v1/object/sign/artisan-documents/${verso}?token=jeton` })
    expect((await db.query(pour(VERIFICATION, { chemin: verso }))).rows).toEqual([{ source: 'fiche', ligne: fiche }])
    expect((await db.query(pour(VERIFICATION, { chemin: 'identity-verso/1761000000001_ijkl9012.jpg' }))).rows).toEqual([])
  })

  // Relecture adverse de la cinquième passe : aucune requête ne donnait les identifiants d'un compte depuis l'adresse
  // d'où vient une demande par e-mail.
  it('requête de départ : compte, fiche et rôle depuis l’adresse (casse ignorée) ; société pour un salarié seulement ; aucune ligne pour une adresse inconnue', async () => {
    const artisan = await poser('auth.users', { email: 'artisan@exemple.test', raw_app_meta_data: JSON.stringify({ role: 'artisan' }) })
    const fiche = await poser('public.profiles_artisan', { user_id: artisan })
    const gerant = await poser('auth.users', { email: 'gerant@exemple.test', raw_app_meta_data: JSON.stringify({ role: 'pro_societe' }) })
    const ficheSociete = await poser('public.profiles_artisan', { user_id: gerant })
    const salarie = await poser('auth.users', { email: 'salarie@exemple.test', raw_app_meta_data: JSON.stringify({ role: 'pro_societe', company_id: gerant }) })
    // Gérant dont company_id est son propre compte : pas un salarié (règle de la route).
    const titulaire = randomUUID()
    await poser('auth.users', { id: titulaire, email: 'titulaire@exemple.test', raw_app_meta_data: JSON.stringify({ role: 'pro_societe', company_id: titulaire }) })
    const particulier = await poser('auth.users', { email: 'particulier@exemple.test', raw_app_meta_data: null })
    const lire = async (adresse: string) => (await db.query(pour(REQUETE_DEPART, { adresse }))).rows
    expect(await lire('Artisan@Exemple.test')).toEqual([{ compte: artisan, fiche, role: 'artisan', societe: '' }])
    expect(await lire('gerant@exemple.test')).toEqual([{ compte: gerant, fiche: ficheSociete, role: 'pro_societe', societe: '' }])
    expect(await lire('salarie@exemple.test')).toEqual([{ compte: salarie, fiche: '', role: 'pro_societe', societe: gerant }])
    expect(await lire('titulaire@exemple.test')).toEqual([{ compte: titulaire, fiche: '', role: 'pro_societe', societe: '' }])
    expect(await lire('particulier@exemple.test')).toEqual([{ compte: particulier, fiche: '', role: '', societe: '' }])
    expect(await lire('inconnu@exemple.test')).toEqual([])
    // Ses identifiants servent tels quels aux requêtes suivantes (requête 1 du salarié : sa société).
    await expect(db.query(pour(REQUETE_1, { compte: salarie, fiche: '', societe: gerant }))).resolves.toBeDefined()
  })

  // 26/12/2026 : la fiche d'un lot est au syndic et reste ; l'accès du résident est refermé, comme dans la route.
  it('requête 3 ter : accès refermés par l’adresse (casse et espaces ignorés), propriétaire et locataire ; accès sans compte retrouvés, puis refermés par la fiche', async () => {
    const [parAdresse, sansCompte, parFiche] = blocsSqlDeLaSection('Requête 3 ter —', 'Requête 5 —')
    await db.exec(`CREATE TABLE public.syndic_coproprios (id uuid PRIMARY KEY, cabinet_id uuid, immeuble text, numero_porte text,
      email_proprietaire text, email_locataire text, acces_portail boolean NOT NULL DEFAULT false, acces_portail_locataire boolean NOT NULL DEFAULT false)`)
    try {
      await poser('auth.users', { email: 'present@exemple.test' })
      const lot = (email_proprietaire: string, email_locataire: string | null) =>
        poser('public.syndic_coproprios', { email_proprietaire, email_locataire, acces_portail: true, acces_portail_locataire: email_locataire !== null })
      const [sien, loue, voisin] = [await lot('Parti@exemple.test ', null), await lot('present@exemple.test', 'parti@exemple.test'), await lot(' Present@exemple.test', null)]
      const acces = async () => Object.fromEntries((await db.query<{ id: string; p: boolean; l: boolean }>(
        'SELECT id, acces_portail AS p, acces_portail_locataire AS l FROM public.syndic_coproprios')).rows.map(({ id, p, l }) => [id, [p, l]]))
      const lireSansCompte = async () => (await db.query<{ id: string; acces: string }>(sansCompte)).rows.map(({ id, acces: a }) => `${id} ${a}`).sort()

      expect(await lireSansCompte()).toEqual([`${sien} acces_portail`, `${loue} acces_portail_locataire`].sort())
      await db.exec(parFiche.replaceAll('<id>', loue))
      expect(await acces()).toEqual({ [sien]: [true, false], [loue]: [true, false], [voisin]: [true, false] })
      await db.exec(`UPDATE public.syndic_coproprios SET acces_portail_locataire = true WHERE id = '${loue}'`)
      await db.exec(pour(parAdresse, { adresse: 'PARTI@exemple.test' }))
      expect(await acces()).toEqual({ [sien]: [false, false], [loue]: [true, false], [voisin]: [true, false] })
      expect(await lireSansCompte()).toEqual([])
    } finally {
      await db.exec('DROP TABLE public.syndic_coproprios')
    }
  })

  it('chaque requête de la procédure qui nomme public.profiles_artisan s’exécute sur le schéma de la production (aucune colonne absente)', async () => {
    const blocs = [...PROCEDURE.matchAll(/```sql\n([\s\S]*?)```/g)].map(([, sql]) => sql).filter((sql) => /public\.profiles_artisan\b/.test(sql))
    expect(blocs.length).toBeGreaterThanOrEqual(10)
    for (const sql of blocs) {
      await viderTout()
      await expect(db.exec(pour(sql, { compte: randomUUID(), fiche: randomUUID(), societe: '', chemin: 'kbis/x.pdf' })), sql.slice(0, 80)).resolves.toBeDefined()
    }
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
      // sa fiche désigne encore, fichiers à la racine (première et troisième requêtes), autre seau, session d'un compte
      // présent.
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

  // Constat 3 du contrôle final de la quatrième passe : les pièces et dépôts posés à la racine des seaux de dépôt avant le
  // 28/10/2026 (kbis/…, identity/…) n'étaient relevés par aucune requête.
  it('relevé unique, troisième requête : une pièce posée à la racine que rien ne désigne, et rien d’autre', async () => {
    const compte = await poser('auth.users', { raw_user_meta_data: JSON.stringify({ profile_photo_url: 'https://exemple.test/storage/v1/object/public/profile-photos/clients/1761000000000_photo000.jpg' }) })
    const fiche = await poser('public.profiles_artisan', {
      user_id: compte, kbis_url: 'kbis/1761000000001_efgh5678.pdf',
      id_document_verso_url: 'https://exemple.test/storage/v1/object/sign/artisan-documents/identity-verso/1761000000000_ijkl9012.jpg?token=jeton',
    })
    await poser('public.booking_messages', { attachment_url: 'https://exemple.test/storage/v1/object/public/profile-photos/messages/1761000000000_photo001.jpg' })
    await poser('public.user_storage', { user_id: compte, key: 'fixit_reglages_x', value: JSON.stringify({ piece: 'misc/1761000000000_doc00000.pdf' }) })
    const objets: Array<[string, string]> = [
      // Relevée : rien ne la désigne.
      ['artisan-documents', 'kbis/1761000000000_abcd1234.pdf'],
      // Désignées par une fiche (kbis_url, id_document_verso_url), les métadonnées d'un compte, un message, une
      // sauvegarde : non relevées.
      ['artisan-documents', 'kbis/1761000000001_efgh5678.pdf'],
      ['artisan-documents', 'identity-verso/1761000000000_ijkl9012.jpg'],
      ['profile-photos', 'clients/1761000000000_photo000.jpg'],
      ['profile-photos', 'messages/1761000000000_photo001.jpg'],
      ['artisan-documents', 'misc/1761000000000_doc00000.pdf'],
      // Racine d'un cabinet de syndic, dossier d'un compte ou d'une fiche, sous-dossier, images de la première requête,
      // autres seaux : non relevés.
      ['artisan-documents', 'syndic-ged/pv-ag.pdf'],
      ['profile-photos', 'syndic-logos/logo.png'],
      ['artisan-photos', `${fiche}/chantier.jpg`],
      ['artisan-documents', `${randomUUID()}/piece.pdf`],
      ['artisan-documents', `kbis/${compte}/piece-kbis.pdf`],
      ['profile-photos', 'logos/1764000000000_dddddddd.png'],
      ['tracking', 'proprietaires/TRK-MIH2K3L4-AB12'],
      ['mission-reports', 'kbis/rapport.pdf'],
    ]
    for (const [seau, nom] of objets) await poser('storage.objects', { bucket_id: seau, name: nom })
    const { rows } = await db.query<{ seau: string; chemin: string }>(RELEVE_UNIQUE_RACINES)
    expect(rows.map((r) => `${r.seau}/${r.chemin}`)).toEqual(['artisan-documents/kbis/1761000000000_abcd1234.pdf'])
  })
})

// Documents tenus pour une société BTP, décision de Frédéric du 19/12/2026 (effacés avec le compte de la société ; au
// cas B, par la requête 5) : sur les migrations réelles, le document d'une fiche d'employé retient cette fiche (membre_id
// sans action). L'inventaire (requête 6) donne les fiches des employés (membres_btp.owner_id, en cascade) à effacer à la
// main : avant la requête 5, la base le refuse ; après elle, elles s'effacent. De même, un document pour l'équipe
// retient son chantier (chantier_id sans action), que la requête 5 efface après lui.
describe('procédure du support, exécutée (PGlite, migrations réelles) : documents tenus pour une société BTP, au cas B', () => {
  let db: PGlite

  beforeAll(async () => {
    db = await PGlite.create()
    await db.exec(ECHAFAUDAGE_SUPABASE_SQL)
    // Fiches des employés et chantiers réduits à leur clé vers le compte (migration 029 : en cascade), seaux de Storage.
    await db.exec(`
      CREATE TABLE public.membres_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE);
      CREATE TABLE public.chantiers_btp (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE);
      CREATE SCHEMA storage;
      CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    `)
    await db.exec(lireMigrationQr('20261204_documents_salaries_btp.sql'))
    await db.exec(lireMigrationQr('20261204c_btp_contas.sql'))
    await db.exec(lireMigrationQr('20261218_documents_obra_btp.sql'))
  }, 120_000)

  afterAll(async () => {
    await db.close()
  })

  /**
   * Une société, la fiche d'un employé, un document de cette fiche, un document de l'entreprise, une conta et sa photo,
   * un chantier et un document pour son équipe.
   */
  async function poserSociete(): Promise<string> {
    const [societe, fiche, conta, chantier] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
    await db.exec(`
      INSERT INTO auth.users (id) VALUES ('${societe}');
      INSERT INTO public.membres_btp (id, owner_id) VALUES ('${fiche}', '${societe}');
      INSERT INTO public.documents_salaries_btp (owner_id, membre_id, categorie, titre, chemin, nom_fichier, type_mime, taille, depose_par) VALUES
        ('${societe}', '${fiche}', 'contrat', 'Contrat', '${societe}/${fiche}/${randomUUID()}.pdf', 'contrat.pdf', 'application/pdf', 2048, '${societe}'),
        ('${societe}', NULL, 'reglement', 'Règlement', '${societe}/${randomUUID()}.pdf', 'reglement.pdf', 'application/pdf', 2048, '${societe}');
      INSERT INTO public.contas_btp (id, owner_id, auteur_id, membre_id, nom_employe, date_depense, categorie, valeur)
        VALUES ('${conta}', '${societe}', '${societe}', '${fiche}', 'Employé Exemple', '2026-12-03', 'repas', 12.40);
      INSERT INTO public.contas_btp_fichiers (conta_id, owner_id, chemin, nom_fichier, type_mime, taille)
        VALUES ('${conta}', '${societe}', '${societe}/${conta}_${randomUUID()}.jpg', 'talao.jpg', 'image/jpeg', 2048);
      INSERT INTO public.chantiers_btp (id, owner_id) VALUES ('${chantier}', '${societe}');
      INSERT INTO public.documents_obra_btp (owner_id, chantier_id, categorie, titre, chemin, nom_fichier, type_mime, taille, depose_par)
        VALUES ('${societe}', '${chantier}', 'materiais', 'Matériaux', '${societe}/${chantier}/${randomUUID()}.pdf', 'materiaux.pdf', 'application/pdf', 2048, '${societe}');
    `)
    return societe
  }
  const compter = async (table: string, societe: string) =>
    Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table} WHERE owner_id = $1`, [societe])).rows[0].n)

  it('requête 5 : les documents des salariés avant les fiches des employés, ceux pour l’équipe avant les chantiers (sans action), les justificatifs des notes de frais en cascade ; une autre société garde tout', async () => {
    const lignes = REQUETE_5.split('\n').filter((l) => /^delete from public\.(documents_salaries_btp|contas_btp|documents_obra_btp) /.test(l))
    expect(lignes).toHaveLength(3)
    // Dans la requête elle-même, aucune fiche d'employé n'est effacée avant les documents qui la désignent.
    const fiches = REQUETE_5.search(/delete from public\.membres_btp\b/)
    expect(fiches === -1 || fiches > REQUETE_5.indexOf('delete from public.documents_salaries_btp '), 'membres_btp effacé avant documents_salaries_btp').toBe(true)
    // Et aucun chantier avant les documents pour son équipe.
    const rangDe = (table: string) => REQUETE_5.indexOf(`delete from public.${table} `)
    expect(rangDe('documents_obra_btp')).toBeGreaterThan(-1)
    expect(rangDe('chantiers_btp')).toBeGreaterThan(rangDe('documents_obra_btp'))
    const societe = await poserSociete()
    const autre = await poserSociete()
    const effacerLesFiches = () => db.query('DELETE FROM public.membres_btp WHERE owner_id = $1', [societe])
    const effacerLesChantiers = () => db.query('DELETE FROM public.chantiers_btp WHERE owner_id = $1', [societe])
    await expect(effacerLesFiches()).rejects.toMatchObject({ code: '23503' })
    await expect(effacerLesChantiers()).rejects.toMatchObject({ code: '23503' })
    await db.exec(pour(lignes.join('\n'), { compte: societe }))
    for (const table of ['documents_salaries_btp', 'contas_btp', 'contas_btp_fichiers', 'documents_obra_btp']) {
      expect(await compter(table, societe), table).toBe(0)
    }
    await effacerLesFiches()
    await effacerLesChantiers()
    for (const table of ['membres_btp', 'chantiers_btp']) expect(await compter(table, societe), table).toBe(0)
    for (const [table, n] of [
      ['membres_btp', 1], ['documents_salaries_btp', 2], ['contas_btp', 1], ['contas_btp_fichiers', 1], ['chantiers_btp', 1], ['documents_obra_btp', 1],
    ] as const) {
      expect(await compter(table, autre), table).toBe(n)
    }
  })
})

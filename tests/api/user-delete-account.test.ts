// tests/api/user-delete-account.test.ts
//
// DELETE /api/user/delete-account (RGPD art. 17, libre-service : une session et confirmation: 'DELETE_MY_ACCOUNT').
// PR 2, lot 6 (SPEC § 2.10, RG-26) : le compte d'un gestionnaire AJ Signalement est géré par son employeur, le cabinet
// (responsable de traitement ; VitFix est sous-traitant, art. 28). Pour un compte gestionnaire_signalement, ou un compte
// relié à une fiche, la route REFUSE avant toute suppression : 403 demande_au_cabinet ; la fiche est seulement datée
// (effacement_demande_le), la demande journalisée (gestionnaire.effacement_demande, acteur : lui-même) et le super admin
// prévenu sans nom ni adresse. Aucun autre compte ne change de parcours, y compris avant les migrations 20261111 et
// 20261112 (table ou colonne absente : la suppression suit son cours, repli journalisé une fois).
// Lot RGPD du BTP pro (audit du 11/11/2026, constats base-de-donnees-2 et stockage-local-miroir-12, puis relecture
// adverse) :
// - un compte qui détient au moins un devis ou une facture (en base, quel que soit son statut, brouillon compris, ou
//   dans la sauvegarde du stockage du navigateur) est refusé AVANT toute suppression (409, message en français) : la
//   route n'efface jamais un document que la loi impose de conserver dix ans ; une table de documents absente ne
//   contient rien (rejoué avec le vrai client Supabase, qui perd le code d'erreur d'une requête de comptage) ;
// - le compte (auth) est supprimé EN PREMIER : si la base l'en empêche (référence restante), rien n'est effacé (500) ;
//   ensuite, les données sans lien de cascade sont effacées (réservations de la fiche avant ses services, la fiche en
//   dernier), dont l'équipe d'une société BTP ; une table absente n'est pas un échec ; un échec rend 207 et part au
//   journal d'erreur avec un objet Error (alerte Sentry) ;
// - un compte sans document reste supprimé.
// Fichiers du compte dans le stockage (27/11/2026, exigence de Google Play ; lib/suppression-compte-fichiers.ts) :
// - relevés AVANT toute écriture (base, compte), en lecture seule ; un relevé impossible refuse la suppression (503
//   fichiers_non_verifies) sans rien effacer ;
// - effacés APRÈS la suppression du compte et de ses tables, seau par seau, par lots : photo de profil, logo, pièces
//   d'inscription, Conformité, Références chantiers, photos de chantier, sessions de suivi GPS que désigne l'index du
//   compte quel que soit leur âge (celles des autres comptes ne sont jamais lues) ; un lot refusé rend 207 avec les
//   chemins restants au journal d'erreur, avec le compte et la fiche ; pagination des listages, plafond d'appels ;
// - jamais un fichier d'autrui : seulement sous les dossiers du compte ; un fichier hors de ses dossiers que désigne une
//   de ses colonnes est « à vérifier » (207, avec la colonne) s'il existe, au format du stockage, et qu'aucune autre
//   fiche ne le désigne, jamais effacé ; un nom refusé jamais effacé ; un sous-compte d'une société ne fait jamais
//   effacer ni signaler ce qui est à la société (règle n° 1 : artisan, société titulaire, salarié sans fiche,
//   sous-compte avec sa fiche, particulier) ;
// - les refus 400, 403 et 409 ne font aucun appel au stockage.
// Contrôle final du 27/11/2026 :
// - décision C16 appliquée par la route elle-même : syndic, collaborateur d'un syndic, super admin, administrateur en
//   « vue en tant que » → 403 suppression_en_ligne_fermee AVANT toute lecture ou écriture (limiteur, base, stockage,
//   auth), même avec la confirmation ; artisan, particulier, société BTP et salarié inchangés ;
// - contexte de l'alerte à plat (une liste de chaînes par catégorie : tests/api/user-delete-account-sentry.test.ts
//   prouve ce que Sentry en garde) ;
// - une session de suivi qui reste (non vérifiée, lot refusé) garde son entrée d'index : aucune ne reste sans trace.
// Relectures adverses du 28/11/2026 :
// - le support est prévenu de toute suppression incomplète par un e-mail envoyé AVANT la réponse (artisan, société,
//   salarié ; erreur inattendue après la suppression du compte comprise), jamais quand rien ne reste ni rien n'est
//   supprimé : l'alerte Sentry ne part pas du Worker ;
// - le rôle se lit dans app_metadata seulement, jamais dans user_metadata, que le navigateur modifie.
// Données fictives : @exemple.test.

import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest'
import { createClient } from '@supabase/supabase-js'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/aj-signalement-invitation')).clientInvitationQr }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/aj-signalement-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/aj-signalement-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/aj-signalement-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/aj-signalement-routes')).mockEmail())
vi.mock('@/lib/logger', async () => {
  const { simulQr } = await import('../helpers/aj-signalement-routes')
  return { logger: { ...simulQr.logger, withTenant: () => simulQr.logger } }
})

const { baseQr, simulerProductionAvant1111Qr, simulerProductionAvant1112Qr } = await import('../helpers/aj-signalement-base')
const { messagesEnvoyesQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/aj-signalement-routes')
const { authQr, clientInvitationQr, reinitialiserAuthQr } = await import('../helpers/aj-signalement-invitation')
const { appelsStockageQr, objetsQr, poserObjetQr, reinitialiserStockageQr, stockageQr } = await import('../helpers/stockage-simule')
const A = await import('../helpers/aj-signalement-acces')
const { DELETE } = await import('@/app/api/user/delete-account/route')
const { reinitialiserReplisQr } = await import('@/lib/aj-signalement/serveur')

const CLIENT = { id: '0c000000-0000-4000-8000-000000000001', email: 'client@exemple.test', app_metadata: { role: 'client' } }
const MESSAGE = 'Votre compte AJ Signalement est géré par votre employeur : adressez votre demande au cabinet.'

const supprimer = (corps: unknown = { confirmation: 'DELETE_MY_ACCOUNT' }) => DELETE(requeteQr('/api/user/delete-account', 'DELETE', corps))
const suppressions = () => baseQr.etat.ecritures.filter((e) => e.op === 'delete')
const appelsSuppressionCompte = () => authQr.appels.filter((a) => a.methode === 'deleteUser')
const avertissementsMigration = () => simulQr.logger.warn.mock.calls.filter((c) => /1[12]\/11\/2026/.test(String(c[0])))

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  reinitialiserAuthQr()
  baseQr.reinitialiser()
  reinitialiserStockageQr()
  vi.unstubAllEnvs()
  vi.stubEnv('ADMIN_EMAIL', 'admin@exemple.test')
  vi.stubEnv('ADMIN_EMAIL_2', '')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://vitfix.io')
  A.poserJeuAccesQr()
})

describe('compte d’un gestionnaire : refus avant toute suppression (403 demande_au_cabinet)', () => {
  beforeEach(() => A.connecterQr(A.COMPTE_G1))

  it('403, aucune suppression ni suppression du compte ; fiche seulement datée ; journal ; alerte au super admin sans nom ni adresse', async () => {
    const res = await supprimer()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'demande_au_cabinet', message: MESSAGE })
    expect(suppressions()).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
    expect(baseQr.table('audit_logs')).toEqual([])
    const fiche = A.ficheSimuleeQr(A.G1)
    expect(fiche).toMatchObject({ actif: true, nom: 'Marie Exemple', email: A.EMAIL_G1, user_id: A.U1, pseudonymise_le: null })
    expect(fiche.effacement_demande_le).toEqual(expect.any(String))
    expect(baseQr.ecrituresDe('signalements_qr_gestionnaires', 'update').map((e) => Object.keys(e.valeurs as object))).toEqual([['effacement_demande_le']])
    expect(baseQr.table('signalements_qr_journal')).toEqual([expect.objectContaining({
      action: 'gestionnaire.effacement_demande', cabinet_id: A.CAB, acteur_id: A.U1, acteur_profil: 'gestionnaire',
      acteur_gestionnaire_id: A.G1, gestionnaire_id: A.G1, champs: [],
    })])
    const alertes = messagesEnvoyesQr()
    expect(alertes.map((m) => m.to)).toEqual(['admin@exemple.test'])
    expect(alertes[0].html).toContain(`#gestionnaire/${A.G1}`)
    for (const donnee of ['Marie', A.EMAIL_G1, A.U1]) expect(JSON.stringify(alertes)).not.toContain(donnee)
    expect(texteJournalServeurQr()).not.toContain(A.EMAIL_G1)
    // Refus avant le relevé des fichiers : aucun appel au stockage.
    expect(stockageQr.appels).toEqual([])
  })

  it('demande répétée : toujours 403, la première date est gardée, aucune nouvelle alerte ni ligne de journal', async () => {
    await supprimer()
    const premiere = A.ficheSimuleeQr(A.G1).effacement_demande_le
    const res = await supprimer()
    expect(res.status).toBe(403)
    expect(A.ficheSimuleeQr(A.G1).effacement_demande_le).toBe(premiere)
    expect(messagesEnvoyesQr()).toHaveLength(1)
    expect(baseQr.table('signalements_qr_journal')).toHaveLength(1)
  })

  it('compte relié à une fiche SANS le rôle des gestionnaires : refusé de même', async () => {
    A.connecterQr({ id: A.U2, email: A.EMAIL_G2, app_metadata: { role: 'client' } })
    const res = await supprimer()
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('demande_au_cabinet')
    expect(suppressions()).toEqual([])
    expect(A.ficheSimuleeQr(A.G2).effacement_demande_le).toEqual(expect.any(String))
  })

  it('rôle des gestionnaires sans fiche reliée : refusé, rien d’écrit', async () => {
    A.ficheSimuleeQr(A.G1).user_id = null
    const res = await supprimer()
    expect(res.status).toBe(403)
    expect(baseQr.etat.ecritures).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
    expect(messagesEnvoyesQr()).toEqual([])
  })

  it('rôle des gestionnaires, migration 20261112 absente : refusé, rien d’écrit', async () => {
    simulerProductionAvant1112Qr()
    const res = await supprimer()
    expect(res.status).toBe(403)
    expect(baseQr.etat.ecritures).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
  })

  it('rôle des gestionnaires, lecture de la fiche en panne : refusé, rien d’écrit', async () => {
    baseQr.etat.erreursPonctuelles.signalements_qr_gestionnaires = { code: 'XX000', message: 'panne' }
    const res = await supprimer()
    expect(res.status).toBe(403)
    expect(baseQr.etat.ecritures).toEqual([])
  })

  it('corps invalide : 400, comme pour tout compte, rien d’écrit', async () => {
    const res = await supprimer({ confirmation: 'oui' })
    expect(res.status).toBe(400)
    expect(baseQr.etat.ecritures).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
    expect(stockageQr.appels).toEqual([])
  })
})

describe('autres comptes : parcours inchangé', () => {
  beforeEach(() => {
    A.connecterQr(CLIENT)
    authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: {} }]
  })

  it('compte client sans fiche : suppression complète (compte, puis ses tables), 200', async () => {
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect((await res.json()).success).toBe(true)
    expect(suppressions().length).toBeGreaterThan(5)
    expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [CLIENT.id] }])
    expect(baseQr.table('signalements_qr_journal')).toEqual([])
    expect(messagesEnvoyesQr()).toEqual([])
  })

  it.each([
    ['migration 20261112 absente (colonne user_id : 42703)', () => simulerProductionAvant1112Qr()],
    ['migrations 20261111 et 20261112 absentes (table : PGRST205)', () => { simulerProductionAvant1111Qr(); simulerProductionAvant1112Qr() }],
  ])('%s : suppression complète, repli journalisé une fois', async (_cas, simuler) => {
    simuler()
    for (let i = 0; i < 2; i += 1) {
      authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: {} }]
      const res = await supprimer()
      expect(res.status).toBe(200)
    }
    expect(appelsSuppressionCompte()).toHaveLength(2)
    expect(avertissementsMigration()).toHaveLength(1)
  })

  it('lecture de la fiche en panne : 500, rien n’est supprimé (on ne sait pas si le compte est relié)', async () => {
    baseQr.etat.erreursPonctuelles.signalements_qr_gestionnaires = { code: 'XX000', message: 'panne' }
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(suppressions()).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
  })
})

// ── Décision C16 appliquée par la route elle-même (contrôle final du 27/11/2026) ──
// Un syndic, le super admin ou un administrateur en « vue en tant que » qui appelle la route directement, avec la
// confirmation, ne supprime rien : même règle que la page « Mes données » (suppressionEnLigneOuverte), lue dans
// app_metadata (rôle, _original_role posé par /api/admin/impersonate).

const MESSAGE_FERMEE = 'La suppression en ligne n’est pas ouverte à ce compte et aucune donnée n’a été effacée : contactez le support pour supprimer votre compte.'

describe('décision C16 : syndic, super admin et « vue en tant que » refusés par la route, avant toute lecture ou écriture (403)', () => {
  const ID = '0e000000-0000-4000-8000-000000000001'
  const FICHE_C16 = '0e000000-0000-4000-8000-0000000000f1'
  const SOCIETE_C16 = '0e000000-0000-4000-8000-000000000002'
  const EMAIL = 'compte@exemple.test'
  const connecterC16 = (appMetadata: Record<string, unknown>) => {
    simulQr.user = { id: ID, email: EMAIL, app_metadata: appMetadata }
    authQr.comptes = [{ id: ID, email: EMAIL, app_metadata: { ...appMetadata }, user_metadata: {} }]
  }

  beforeEach(() => {
    // Une fiche, des fichiers et une session de suivi : rien ne doit en être lu ni effacé.
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE_C16, user_id: ID }]
    poserObjetQr('artisan-photos', `${FICHE_C16}/chantier.jpg`)
    poserObjetQr('artisan-documents', `${ID}/kbis/piece-kbis.pdf`)
    poserObjetQr('tracking', 'TRK-MIH2K3L4-AB12.json', { contenu: JSON.stringify({ artisan_user_id: ID }) })
    poserObjetQr('tracking', `proprietaires/${ID}/TRK-MIH2K3L4-AB12`, { contenu: '{}' })
  })

  it.each([
    ['syndic', { role: 'syndic' }],
    ['collaborateur d’un syndic', { role: 'syndic_admin' }],
    ['super admin', { role: 'super_admin' }],
    ['administrateur en « vue en tant que » artisan', { role: 'artisan', _admin_override: true, _original_role: 'super_admin' }],
    ['administrateur en « vue en tant que » société BTP', { role: 'pro_societe', _admin_override: true, _original_role: 'super_admin' }],
  ])('%s : 403 suppression_en_ligne_fermee, avec ou sans confirmation ; rien de lu ni d’écrit (limiteur, base, stockage, auth)', async (_cas, appMetadata) => {
    connecterC16(appMetadata)
    for (const corps of [{ confirmation: 'DELETE_MY_ACCOUNT' }, {}]) {
      const res = await supprimer(corps)
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: MESSAGE_FERMEE, code: 'suppression_en_ligne_fermee' })
    }
    expect(simulQr.limites).toEqual([])
    expect(baseQr.etat.lectures).toEqual([])
    expect(baseQr.etat.ecritures).toEqual([])
    expect(stockageQr.appels).toEqual([])
    expect(authQr.appels).toEqual([])
    expect(messagesEnvoyesQr()).toEqual([])
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
    expect(objetsQr('tracking')).toHaveLength(2)
  })

  // Relecture adverse du 28/11/2026 : le rôle et le rôle d'origine se lisent dans app_metadata, que seul le serveur écrit,
  // jamais dans user_metadata, que le navigateur modifie (supabase.auth.updateUser).
  it.each([['syndic', 'artisan'], ['syndic', 'pro_societe'], ['super_admin', 'artisan']])(
    'app_metadata %s, user_metadata qui se dit %s : toujours refusé (403), rien de lu ni d’écrit',
    async (roleServeur, roleClient) => {
      connecterC16({ role: roleServeur })
      simulQr.user = { ...simulQr.user!, user_metadata: { role: roleClient } } as typeof simulQr.user
      const res = await supprimer()
      expect(res.status).toBe(403)
      expect((await res.json()).code).toBe('suppression_en_ligne_fermee')
      expect(baseQr.etat.lectures).toEqual([])
      expect(authQr.appels).toEqual([])
    },
  )

  it.each(['artisan', 'pro_societe'])(
    '%s dont user_metadata porte un rôle syndic et un _original_role : la suppression suit son cours (200), user_metadata n’y entre pas',
    async (role) => {
      connecterC16({ role })
      simulQr.user = { ...simulQr.user!, user_metadata: { role: 'syndic', _original_role: 'super_admin' } } as typeof simulQr.user
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [ID] }])
    },
  )

  it.each([
    ['artisan', { role: 'artisan' }, true],
    ['particulier (client), sans fiche', { role: 'client' }, false],
    ['particulier sans rôle, sans fiche', {}, false],
    ['société BTP', { role: 'pro_societe' }, true],
    ['salarié d’une société (sa propre fiche)', { role: 'pro_societe', company_id: SOCIETE_C16, pro_team_role: 'OUVRIER' }, true],
  ])('%s : parcours inchangé, le compte et ses fichiers sont supprimés (200)', async (_cas, appMetadata, avecFiche) => {
    if (!avecFiche) baseQr.etat.tables.profiles_artisan = []
    connecterC16(appMetadata)
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [ID] }])
    // Ses dossiers : son compte (pièces) et, avec une fiche, les photos de chantier de celle-ci ; ses sessions par l'index.
    expect(objetsQr('artisan-documents')).toEqual([])
    expect(objetsQr('artisan-photos')).toEqual(avecFiche ? [] : [`${FICHE_C16}/chantier.jpg`])
    expect(objetsQr('tracking')).toEqual([])
  })
})

// ── Lot RGPD du BTP pro : aucun devis ni aucune facture effacé, jamais un compte à moitié vidé ──

const MESSAGE_DOCUMENTS = 'Votre compte détient des documents comptables (devis ou factures) que la loi impose de conserver : contactez le support pour supprimer votre compte.'
const MESSAGE_IMPOSSIBLE = 'La suppression de votre compte n’a pas pu aboutir et aucune donnée n’a été effacée : contactez le support.'

const SOCIETE = { id: '0d000000-0000-4000-8000-000000000001', email: 'societe@exemple.test', app_metadata: { role: 'pro_societe' } }
const FICHE = '0d000000-0000-4000-8000-0000000000f1'
const SOUS_COMPTE = '0d000000-0000-4000-8000-000000000002'
const AUTRE_SOCIETE = '0d000000-0000-4000-8000-000000000009'
const ARTISAN = { id: '0a000000-0000-4000-8000-000000000001', email: 'artisan@exemple.test', app_metadata: { role: 'artisan' } }
const FICHE_ARTISAN = '0a000000-0000-4000-8000-0000000000f1'
const TABLES_DE_DOCUMENTS = ['devis', 'factures', 'factures_recues', 'pt_fiscal_documents']

/** Compte connecté, présent dans l'auth simulée, avec sa fiche (profiles_artisan). */
function connecterAvecFiche(compte: { id: string; email: string; app_metadata: Record<string, unknown> }, fiche: string): void {
  simulQr.user = compte
  authQr.comptes = [{ id: compte.id, email: compte.email, app_metadata: { ...compte.app_metadata }, user_metadata: {} }]
  baseQr.etat.tables.profiles_artisan = [{ id: fiche, user_id: compte.id, company_name: 'Société Exemple' }]
}

/**
 * Tables servies par le vrai client Supabase (postgrest-js) devant une base qui répond comme PostgREST à une table
 * absente : 404, code PGRST205 dans le corps. Une requête de comptage (HEAD) n'a pas de corps : la bibliothèque la rend
 * alors sans erreur ni nombre (statut 204), ce que la base simulée ne reproduit pas. Les autres tables restent simulées.
 * Rend les méthodes HTTP reçues par cette base, dans l'ordre.
 */
function servirParLeVraiClient(tablesAbsentes: readonly string[]): string[] {
  const methodes: string[] = []
  const vraiClient = createClient('https://base.exemple.test', 'cle-exemple', {
    accessToken: async () => 'jeton-exemple',
    global: {
      fetch: async (_adresse, init) => {
        methodes.push(init?.method ?? 'GET')
        if (init?.method === 'HEAD') return new Response(null, { status: 404 })
        return Response.json({ code: 'PGRST205', details: null, hint: null, message: 'Could not find the table in the schema cache' }, { status: 404 })
      },
    },
  })
  const baseSimulee = clientInvitationQr.from
  const espion = vi.spyOn(clientInvitationQr, 'from').mockImplementation((table: string) => (tablesAbsentes.includes(table)
    ? vraiClient.from(table) as unknown as ReturnType<typeof baseSimulee>
    : baseSimulee(table)))
  onTestFinished(() => espion.mockRestore())
  return methodes
}

describe('lot RGPD du BTP pro : aucun devis ni aucune facture effacé, jamais un compte à moitié vidé', () => {
  beforeEach(() => {
    connecterAvecFiche(SOCIETE, FICHE)
    baseQr.etat.tables.pro_team_members = [
      { id: 'e0000000-0000-4000-8000-000000000001', company_id: SOCIETE.id, user_id: SOCIETE.id, email: 'societe@exemple.test', full_name: 'Gérant Exemple', role: 'GERANT' },
      { id: 'e0000000-0000-4000-8000-000000000002', company_id: SOCIETE.id, user_id: null, email: 'ouvrier@exemple.test', full_name: 'Ouvrier Exemple', role: 'OUVRIER' },
      { id: 'e0000000-0000-4000-8000-000000000003', company_id: AUTRE_SOCIETE, user_id: null, email: 'autre@exemple.test', full_name: 'Autre Exemple', role: 'OUVRIER' },
    ]
  })

  describe('compte qui détient des devis ou des factures : refus avant toute suppression (409)', () => {
    const t = () => baseQr.etat.tables

    it.each([
      ['une facture émise', () => { t().factures = [{ id: 'f1', artisan_user_id: SOCIETE.id, artisan_id: FICHE, numero: 'FACT-2026-0001', status: 'sent' }] }],
      ['un devis brouillon', () => { t().devis = [{ id: 'd1', artisan_user_id: SOCIETE.id, artisan_id: FICHE, numero: null, status: 'draft' }] }],
      ['une facture annulée et masquée', () => { t().factures = [{ id: 'f2', artisan_user_id: SOCIETE.id, artisan_id: FICHE, numero: 'FACT-2026-0002', status: 'cancelled', deleted_at: '2026-11-01T10:00:00Z' }] }],
      ['un devis d’un sous-compte de la société (rattaché à sa fiche)', () => { t().devis = [{ id: 'd2', artisan_user_id: SOUS_COMPTE, artisan_id: FICHE, numero: 'DEV-2026-0001', status: 'sent' }] }],
      ['une facture reçue', () => { t().factures_recues = [{ id: 'r1', artisan_user_id: SOCIETE.id, numero: 'F-FOURNISSEUR-1' }] }],
      ['un document fiscal portugais', () => { t().pt_fiscal_documents = [{ id: 'p1', artisan_id: SOCIETE.id }] }],
      ['des documents dans la sauvegarde du stockage du navigateur', () => {
        t().user_storage = [{ user_id: SOCIETE.id, key: `fixit_documents_${FICHE}`, value: [{ id: 'doc-1', docNumber: 'FACT-2026-0003' }] }]
      }],
      ['des brouillons dans la sauvegarde du stockage du navigateur', () => {
        t().user_storage = [{ user_id: SOCIETE.id, key: `fixit_drafts_${FICHE}`, value: [{ id: 'brouillon-1' }] }]
      }],
    ])('%s : 409, message clair, rien n’est écrit ni le compte supprimé', async (_cas, poser) => {
      poser()
      const res = await supprimer()
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: MESSAGE_DOCUMENTS, code: 'documents_a_conserver' })
      expect(baseQr.etat.ecritures).toEqual([])
      expect(appelsSuppressionCompte()).toEqual([])
      // Refus avant le relevé des fichiers : aucun appel au stockage.
      expect(stockageQr.appels).toEqual([])
    })

    it('compte artisan qui détient une facture : refusé de même (correctif commun à tous les rôles)', async () => {
      connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
      baseQr.etat.tables.factures = [{ id: 'f3', artisan_user_id: ARTISAN.id, artisan_id: FICHE_ARTISAN, numero: 'FACT-2026-0009', status: 'paid' }]
      const res = await supprimer()
      expect(res.status).toBe(409)
      expect(suppressions()).toEqual([])
      expect(appelsSuppressionCompte()).toEqual([])
      expect(baseQr.table('factures')).toHaveLength(1)
    })

    it('compte sans fiche société : ses documents sont comptés par son compte', async () => {
      baseQr.etat.tables.profiles_artisan = []
      baseQr.etat.tables.devis = [{ id: 'd3', artisan_user_id: SOCIETE.id, artisan_id: FICHE, numero: 'DEV-2026-0002', status: 'signed' }]
      const res = await supprimer()
      expect(res.status).toBe(409)
      expect(appelsSuppressionCompte()).toEqual([])
    })

    it.each(['devis', 'factures', 'factures_recues', 'pt_fiscal_documents', 'user_storage', 'profiles_artisan'])(
      'lecture de %s en panne : 500, rien n’est supprimé (on ne sait pas si le compte détient des documents)',
      async (table) => {
        baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: 'panne' }
        const res = await supprimer()
        expect(res.status).toBe(500)
        expect(suppressions()).toEqual([])
        expect(appelsSuppressionCompte()).toEqual([])
      },
    )

    it('sauvegarde du stockage du navigateur : listes de documents vides et autres clés → le compte est supprimé (200)', async () => {
      baseQr.etat.tables.user_storage = [
        { user_id: SOCIETE.id, key: `fixit_documents_${FICHE}`, value: [] },
        { user_id: SOCIETE.id, key: `fixit_drafts_${FICHE}`, value: [] },
        { user_id: SOCIETE.id, key: `fixit_chantiers_${SOCIETE.id}`, value: [{ id: 'ch1' }] },
        { user_id: AUTRE_SOCIETE, key: `fixit_documents_${FICHE}`, value: [{ id: 'doc-autre' }] },
      ]
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [SOCIETE.id] }])
    })

    it('table de documents absente de la base (migration non appliquée), lue par le vrai client : rien à conserver, le compte est supprimé', async () => {
      const methodes = servirParLeVraiClient(['factures_recues', 'pt_fiscal_documents'])
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(appelsSuppressionCompte()).toHaveLength(1)
      expect(methodes).toHaveLength(2)
    })
  })

  describe('suppression sans état intermédiaire : le compte d’abord, puis ses données', () => {
    it('compte sans document : compte supprimé AVANT toute autre suppression, puis sa fiche et l’équipe de la société (200)', async () => {
      let suppressionsAvantLeCompte = -1
      authQr.avant.deleteUser = () => { suppressionsAvantLeCompte = suppressions().length }
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect((await res.json()).success).toBe(true)
      expect(suppressionsAvantLeCompte).toBe(0)
      expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [SOCIETE.id] }])
      expect(baseQr.table('profiles_artisan')).toEqual([])
      expect(baseQr.table('pro_team_members').map((m) => m.company_id)).toEqual([AUTRE_SOCIETE])
      expect(suppressions().filter((e) => TABLES_DE_DOCUMENTS.includes(e.table))).toEqual([])
    })

    it('fiche : ses réservations sont effacées avant ses services, la fiche en dernier (une réservation pointe son service)', async () => {
      const res = await supprimer()
      expect(res.status).toBe(200)
      const ordre = suppressions().map((e) => `${e.table} ${e.filtres.join(' ')}`)
      const reservations = ordre.indexOf(`bookings artisan_id=eq.${FICHE}`)
      const prestations = ordre.indexOf(`services artisan_id=eq.${FICHE}`)
      expect(reservations).toBeGreaterThan(-1)
      expect(reservations).toBeLessThan(prestations)
      expect(prestations).toBeLessThan(ordre.indexOf(`profiles_artisan id=eq.${FICHE}`))
    })

    it('suppression du compte refusée par la base (référence restante) : 500, message clair, rien n’est effacé', async () => {
      authQr.echecs.deleteUser = 'Database error deleting user'
      baseQr.etat.tables.charges_fixes = [{ id: 'cf1', owner_id: SOCIETE.id, label: 'Assurance', montant: 100, frequence: 'mensuel', categorie: 'rc_pro' }]
      const res = await supprimer()
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: MESSAGE_IMPOSSIBLE, code: 'suppression_impossible' })
      expect(suppressions()).toEqual([])
      expect(baseQr.table('charges_fixes')).toHaveLength(1)
      expect(baseQr.table('profiles_artisan')).toHaveLength(1)
      expect(baseQr.table('pro_team_members')).toHaveLength(3)
      expect(texteJournalServeurQr()).not.toContain(SOCIETE.email)
    })

    it('une table restante en échec après la suppression du compte : 207, le reste est effacé, alerte avec un objet Error (Sentry)', async () => {
      authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles.services = { code: 'XX000', message: 'panne' } }
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(appelsSuppressionCompte()).toHaveLength(1)
      expect(baseQr.table('pro_team_members').map((m) => m.company_id)).toEqual([AUTRE_SOCIETE])
      // lib/logger.ts n'alerte Sentry que s'il reçoit un objet Error : noms des tables au contexte, aucune donnée personnelle.
      expect(simulQr.logger.error).toHaveBeenCalledWith(
        'Compte supprimé, données restantes non effacées', { userId: SOCIETE.id.substring(0, 8), compte: SOCIETE.id, fiche: FICHE, tables: ['services'] }, expect.any(Error))
      expect((simulQr.logger.error.mock.calls[0][2] as Error).message).toBe('Suppression de compte RGPD incomplète')
      expect(texteJournalServeurQr()).not.toContain(SOCIETE.email)
    })

    it('table restante absente de la base (migration non appliquée) : rien à y effacer, suppression complète (200), aucune alerte', async () => {
      baseQr.etat.tablesAbsentes = ['availability_services', 'tracking_sessions']
      baseQr.etat.codeTableAbsente = 'PGRST205'
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect((await res.json()).success).toBe(true)
      expect(baseQr.etat.tablesAbsentesLues).toEqual(['availability_services', 'tracking_sessions'])
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })
  })
})

// ── Fichiers du compte dans le stockage (27/11/2026) ──
// lib/suppression-compte-fichiers.ts : relevé AVANT toute écriture, effacement APRÈS la suppression du compte et de ses
// tables. Seaux de dépôt de /api/upload (artisan-documents, profile-photos, artisan-photos) et suivi GPS (tracking), par
// l'index du compte (proprietaires/{compte}/{jeton}, écrit par /api/tracking/update). Relectures adverses du 27/11/2026 :
// jamais une session d'un autre compte lue, aucune limite d'âge pour les siennes ; un fichier hors de ses dossiers que
// désigne une colonne est « à vérifier », avec sa colonne, seulement s'il existe, au format du stockage, non protégé et
// qu'aucune autre fiche ne le désigne ; l'alerte donne au support le compte, la fiche et chaque reste par son chemin.

const MESSAGE_FICHIERS = 'Vos fichiers n’ont pas pu être vérifiés et aucune donnée n’a été effacée : réessayez dans quelques minutes ou contactez le support.'
const AD = 'artisan-documents'
const PP = 'profile-photos'
const AP = 'artisan-photos'
const SUIVI = 'tracking'
const PROJET = 'https://projet-exemple.supabase.co'
const urlPublique = (seau: string, chemin: string) => `${PROJET}/storage/v1/object/public/${seau}/${chemin}`
const urlSignee = (seau: string, chemin: string) => `${PROJET}/storage/v1/object/sign/${seau}/${chemin}?token=jeton-exemple`
const AUTRE_ARTISAN = '0b000000-0000-4000-8000-000000000001'
const FICHE_AUTRE = '0b000000-0000-4000-8000-0000000000f1'
const FICHE_SOUS_COMPTE = '0d000000-0000-4000-8000-0000000000f2'
const SALARIE = {
  id: SOUS_COMPTE,
  email: 'salarie@exemple.test',
  app_metadata: { role: 'pro_societe', company_id: SOCIETE.id, pro_team_role: 'OUVRIER' } as Record<string, unknown>,
}
/** Logo d'un autre artisan, au nom d'avant le rangement par fiche (save-logo du 23/10 au 27/11/2026). */
const LOGO_ANCIEN = 'logos/1764000000000_dddddddd.png'

type ParSeau = Record<string, string[]>

/** Pose les objets, seau par seau. */
function poser(objets: ParSeau): void {
  for (const [seau, chemins] of Object.entries(objets)) for (const chemin of chemins) poserObjetQr(seau, chemin)
}
/** Objets attendus dans un seau : l'union de plusieurs listes, triée comme objetsQr. */
const attendus = (seau: string, ...listes: ParSeau[]) => listes.flatMap((l) => l[seau] ?? []).sort((a, b) => a.localeCompare(b))
/** Dossiers listés, en « seau/dossier ». */
const dossiersListes = () => appelsStockageQr('list').map((a) => `${a.seau}/${a.chemin}`)
const effacements = () => appelsStockageQr('remove')
/** Contexte de l'alerte « données restantes » (journal d'erreur, Sentry). */
const contexteAlerte = () => simulQr.logger.error.mock.calls
  .find((c) => c[0] === 'Compte supprimé, données restantes non effacées')?.[1] as Record<string, unknown> | undefined
/** Restes de fichiers du contexte de l'alerte : ses clés « fichiers… », à plat (journal de restesFichiers). */
const restesAlerte = () => Object.fromEntries(Object.entries(contexteAlerte() ?? {}).filter(([cle]) => cle.startsWith('fichiers')))
const connecterSalarie = (userMetadata: Record<string, unknown> = {}) => {
  simulQr.user = { ...SALARIE, user_metadata: userMetadata } as typeof simulQr.user
  authQr.comptes = [{ id: SALARIE.id, email: SALARIE.email, app_metadata: { ...SALARIE.app_metadata }, user_metadata: { ...userMetadata } }]
}
/** Fichiers à vérifier attendus dans l'alerte, « seau/chemin (colonnes) », triés par chemin. */
const aVerifierAttendus = (...fichiers: Array<[string, string[]]>) => fichiers
  .map(([chemin, colonnes]) => `${chemin} (${colonnes.join(', ')})`)
  .sort((a, b) => a.localeCompare(b))

/** Fichiers de l'artisan (ARTISAN, FICHE_ARTISAN) sous ses dossiers, et fichiers voisins qui ne sont pas à lui. */
function fichiersArtisan(): { siens: ParSeau; autres: ParSeau } {
  const U = ARTISAN.id
  const F = FICHE_ARTISAN
  const siens: ParSeau = {
    // Photo de profil et logo (/api/save-logo), et le logo qu'il a remplacé.
    [PP]: [`profiles/${F}/1764200000000_aaaaaaaa.jpg`, `logos/${F}/1764200000000_bbbbbbbb.png`, `logos/${F}/1764100000000_cccccccc.png`],
    [AD]: [
      `${U}/kbis/piece-kbis.pdf`, `${U}/identity/piece-identite.jpg`, `${U}/insurance/attestation.pdf`, // inscription
      `wallet/${F}/rc_pro/attestation.pdf`, `wallet/${U}/decennale/attestation.pdf`, // Conformité (fiche ou compte)
      `portfolio/${F}/realisation.jpg`, // Références chantiers
      `misc/${U}/document.pdf`, // /api/upload, racine sans propriétaire
    ],
    [AP]: [`${F}/chantier-1.jpg`, `${F}/chantier-2.jpg`],
  }
  const autres: ParSeau = {
    [PP]: [`logos/${FICHE_AUTRE}/1764200000000_eeeeeeee.png`, LOGO_ANCIEN],
    [AD]: [`${AUTRE_ARTISAN}/kbis/piece-kbis.pdf`, `wallet/${FICHE_AUTRE}/rc_pro/attestation.pdf`, `syndic-ged/${U}/document.pdf`],
    [AP]: [`${FICHE_AUTRE}/chantier.jpg`],
  }
  poser(siens)
  poser(autres)
  return { siens, autres }
}

const ilYA = (heures: number) => new Date(Date.now() - heures * 3_600_000).toISOString()
const sessionSuivi = (proprietaire?: string) => JSON.stringify({
  token: 'TRK', lat: 48.85, lng: 2.35, status: 'en_route', artisan_nom: 'Artisan Exemple', mission_adresse: '1 rue de l’Exemple',
  ...(proprietaire ? { artisan_user_id: proprietaire } : {}),
})
/** Session {jeton}.json et, si `index` est donné, l'entrée de ce compte dans l'index (écrite par /api/tracking/update). */
function poserSession(jeton: string, proprietaire: string | undefined, options: { index?: string | null; heures?: number } = {}): void {
  poserObjetQr(SUIVI, `${jeton}.json`, { contenu: sessionSuivi(proprietaire), updated_at: ilYA(options.heures ?? 0.1) })
  const index = options.index === undefined ? proprietaire : options.index
  if (index) poserObjetQr(SUIVI, `proprietaires/${index}/${jeton}`, { contenu: '{}' })
}

describe('fichiers du compte dans le stockage : relevés avant toute écriture, effacés après le compte', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
  })

  describe('artisan', () => {
    it('photo de profil, logo (et celui remplacé), pièces d’inscription, Conformité, Références, photos de chantier : effacés APRÈS le compte et ses tables (200)', async () => {
      Object.assign(baseQr.etat.tables.profiles_artisan[0], {
        profile_photo_url: urlPublique(PP, `profiles/${FICHE_ARTISAN}/1764200000000_aaaaaaaa.jpg`),
        kbis_url: `${ARTISAN.id}/kbis/piece-kbis.pdf`,
      })
      const { autres } = fichiersArtisan()
      let appelsAvantLeCompte = -1
      authQr.avant.deleteUser = () => { appelsAvantLeCompte = stockageQr.appels.length }

      const res = await supprimer()

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ success: true, deleted_files: 12 })
      for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, autres))
      // Relevé : avant la première écriture en base (journal d'audit compris) et avant la suppression du compte.
      expect(appelsAvantLeCompte).toBeGreaterThan(0)
      expect(stockageQr.appels.slice(0, appelsAvantLeCompte).every((a) => a.op === 'list' && a.ecrituresBase === 0)).toBe(true)
      // Effacement : après la suppression du compte et de TOUTES ses tables (plus aucune écriture en base ensuite).
      expect(effacements().length).toBeGreaterThan(0)
      expect(stockageQr.appels.slice(appelsAvantLeCompte).every((a) => a.op === 'remove')).toBe(true)
      expect(effacements().every((a) => a.ecrituresBase === baseQr.etat.ecritures.length)).toBe(true)
      // Seau par seau, jamais deux fois le même chemin.
      expect(effacements().map((a) => a.seau)).toEqual([...new Set(effacements().map((a) => a.seau))])
      const effaces = effacements().flatMap((a) => (a.chemins ?? []).map((c) => `${a.seau}/${c}`))
      expect(new Set(effaces).size).toBe(effaces.length)
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })

    it('suppression du compte refusée par la base : 500, aucun fichier effacé', async () => {
      const { siens, autres } = fichiersArtisan()
      authQr.echecs.deleteUser = 'Database error deleting user'
      const res = await supprimer()
      expect(res.status).toBe(500)
      expect(effacements()).toEqual([])
      for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
    })

    it.each([
      ['listage d’un dossier en erreur', () => { stockageQr.echecs.push({ op: 'list', seau: AP, prefixe: FICHE_ARTISAN }) }],
      ['listage qui lève (panne réseau)', () => { stockageQr.echecs.push({ op: 'list', seau: AD, prefixe: `wallet/${FICHE_ARTISAN}`, lever: true }) }],
      ['sous-dossier en erreur', () => { stockageQr.echecs.push({ op: 'list', seau: AD, prefixe: `${ARTISAN.id}/kbis` }) }],
      ['index du suivi GPS illisible', () => { stockageQr.echecs.push({ op: 'list', seau: SUIVI }) }],
      ['session de suivi du compte illisible', () => {
        poserSession('TRK-MIH2K3L4-AB12', ARTISAN.id)
        stockageQr.echecs.push({ op: 'download', seau: SUIVI })
      }],
    ])('relevé impossible (%s) : 503 fichiers_non_verifies, rien n’est effacé, ni compte, ni ligne, ni fichier', async (_cas, panne) => {
      const { siens, autres } = fichiersArtisan()
      panne()
      const res = await supprimer()
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: MESSAGE_FICHIERS, code: 'fichiers_non_verifies' })
      expect(baseQr.etat.ecritures).toEqual([])
      expect(appelsSuppressionCompte()).toEqual([])
      expect(effacements()).toEqual([])
      for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
      expect(simulQr.logger.warn).toHaveBeenCalledWith('Fichiers du compte non relevés : suppression refusée, rien n’est effacé',
        expect.objectContaining({ seau: expect.any(String), operation: expect.any(String) }))
      // Ni chemin ni identifiant complet au journal.
      expect(texteJournalServeurQr()).not.toContain(FICHE_ARTISAN)
      expect(texteJournalServeurQr()).not.toContain(ARTISAN.id)
    })

    it('un lot refusé par le stockage : 207, les autres seaux sont effacés, alerte (Sentry) avec le compte, la fiche et les chemins restants', async () => {
      const { siens, autres } = fichiersArtisan()
      stockageQr.echecs.push({ op: 'remove', seau: AP })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(await res.json()).toMatchObject({ success: false, deleted_files: 10, fichiers_restants: 2 })
      expect(objetsQr(AP)).toEqual(attendus(AP, siens, autres))
      for (const seau of [PP, AD]) expect(objetsQr(seau), seau).toEqual(attendus(seau, autres))
      expect(simulQr.logger.error).toHaveBeenCalledWith('Compte supprimé, données restantes non effacées', {
        userId: ARTISAN.id.substring(0, 8),
        compte: ARTISAN.id,
        fiche: FICHE_ARTISAN,
        tables: [],
        fichiersRestants: 2,
        fichiersEnEchec: siens[AP].map((c) => `${AP}/${c}`),
      }, expect.any(Error))
      expect((simulQr.logger.error.mock.calls[0][2] as Error).message).toBe('Suppression de compte RGPD incomplète')
      expect(texteJournalServeurQr()).not.toContain(ARTISAN.email)
    })

    it('pagination : 250 photos de chantier listées page par page (0, 100, 200), effacées par lots de 100 au plus', async () => {
      const photos = Array.from({ length: 250 }, (_, i) => `${FICHE_ARTISAN}/photo-${String(i).padStart(3, '0')}.jpg`)
      poser({ [AP]: photos })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect((await res.json()).deleted_files).toBe(250)
      expect(objetsQr(AP)).toEqual([])
      const pages = appelsStockageQr('list').filter((a) => a.seau === AP && a.chemin === FICHE_ARTISAN).map((a) => a.options?.offset)
      expect(pages).toEqual([0, 100, 200])
      expect(effacements().filter((a) => a.seau === AP).map((a) => a.chemins?.length)).toEqual([100, 100, 50])
    })

    it('plafond d’appels atteint : ce qui a été relevé est effacé, le reste est signalé (207, journal), jamais plus de 300 appels', async () => {
      const photos = Array.from({ length: 300 }, (_, i) => `${FICHE_ARTISAN}/chantier-${String(i).padStart(3, '0')}/photo.jpg`)
      poser({ [AP]: photos })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(stockageQr.appels.length).toBeLessThanOrEqual(300)
      expect(appelsStockageQr('list').length).toBeLessThanOrEqual(250)
      const restantes = objetsQr(AP)
      expect(restantes.length).toBeGreaterThan(0)
      expect(restantes.length).toBeLessThan(photos.length)
      const corps = await res.json()
      expect(corps.deleted_files).toBe(photos.length - restantes.length)
      // Chaque fichier resté est sous un dossier que l'alerte donne comme non parcouru ; chacun de ces dossiers compte.
      const nonParcourus = contexteAlerte()?.fichiersDossiersNonParcourus as string[]
      for (const chemin of restantes) expect(nonParcourus.some((d) => `${AP}/${chemin}`.startsWith(d)), chemin).toBe(true)
      expect(corps.fichiers_restants).toBe(nonParcourus.length)
    })

    it('colonnes qui désignent le fichier d’une autre fiche (son ancien logo, une pièce de son dossier) : ni effacé, ni signalé (200)', async () => {
      const pieceAutre = `${AUTRE_ARTISAN}/identity/piece-identite.jpg`
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, LOGO_ANCIEN), id_document_url: pieceAutre })
      baseQr.etat.tables.profiles_artisan.push({ id: FICHE_AUTRE, user_id: AUTRE_ARTISAN, logo_url: urlPublique(PP, LOGO_ANCIEN), id_document_url: pieceAutre })
      poser({ [PP]: [LOGO_ANCIEN], [AD]: [pieceAutre] })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(PP)).toEqual([LOGO_ANCIEN])
      expect(objetsQr(AD)).toEqual([pieceAutre])
      expect(effacements()).toEqual([])
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })

    it('colonne qui désigne un fichier rangé sous le dossier d’un autre compte, que nulle autre fiche ne désigne : à vérifier, jamais effacé (207)', async () => {
      const pieceAutre = `${AUTRE_ARTISAN}/identity/piece-identite.jpg`
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { id_document_url: pieceAutre })
      poser({ [AD]: [pieceAutre] })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(objetsQr(AD)).toEqual([pieceAutre])
      expect(effacements()).toEqual([])
      expect(restesAlerte()).toEqual({ fichiersRestants: 1, fichiersAVerifier: aVerifierAttendus([`${AD}/${pieceAutre}`, ['id_document_url']]) })
    })

    it('valeur d’une colonne qui n’est pas un nom du stockage (adresse e-mail) : jamais signalée ni écrite au journal (200)', async () => {
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { id_document_url: 'jean.dupont@exemple.test' })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(simulQr.logger.error).not.toHaveBeenCalled()
      expect(texteJournalServeurQr()).not.toContain('jean.dupont')
    })

    it('nom d’objet refusé par le contrôle des chemins (remontée « .. ») : jamais effacé, compté au journal par son dossier parent, sans son nom (207)', async () => {
      const traversee = `${FICHE_ARTISAN}/../${FICHE_AUTRE}/photo.jpg`
      poser({ [AP]: [traversee, `${FICHE_ARTISAN}/chantier.jpg`, `${FICHE_AUTRE}/photo.jpg`] })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(objetsQr(AP)).toEqual([traversee, `${FICHE_AUTRE}/photo.jpg`].sort((a, b) => a.localeCompare(b)))
      expect(effacements().flatMap((a) => a.chemins ?? [])).toEqual([`${FICHE_ARTISAN}/chantier.jpg`])
      expect(restesAlerte()).toEqual({ fichiersRestants: 1, fichiersNomsRefusesNombre: 1, fichiersNomsRefusesDossiers: [`${AP}/${FICHE_ARTISAN}/`] })
      expect(texteJournalServeurQr()).not.toContain('/../')
    })

    it('fichiers anciens rangés hors des dossiers du compte (logo, pièces recto et verso, assurance) : jamais effacés, à vérifier avec leur colonne (207)', async () => {
      const logo = 'logos/1764000000001_ffffffff.png'
      const piece = 'identity/1761000000000_abcd1234.jpg'
      const verso = 'identity-verso/1761000000000_efgh5678.jpg'
      const assurance = 'insurance/1761000000000_ijkl9012.pdf'
      Object.assign(baseQr.etat.tables.profiles_artisan[0], {
        logo_url: urlPublique(PP, logo), id_document_url: urlSignee(AD, piece), id_document_verso_url: urlSignee(AD, verso), insurance_url: assurance,
      })
      poser({ [PP]: [logo], [AD]: [piece, verso, assurance] })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect((await res.json()).fichiers_restants).toBe(4)
      expect(objetsQr(PP)).toEqual([logo])
      expect(objetsQr(AD)).toEqual([assurance, piece, verso].sort((a, b) => a.localeCompare(b)))
      expect(effacements()).toEqual([])
      expect(contexteAlerte()).toMatchObject({ compte: ARTISAN.id, fiche: FICHE_ARTISAN })
      expect(restesAlerte()).toEqual({
        fichiersRestants: 4,
        fichiersAVerifier: aVerifierAttendus(
          [`${PP}/${logo}`, ['logo_url']], [`${AD}/${piece}`, ['id_document_url']], [`${AD}/${verso}`, ['id_document_verso_url']],
          [`${AD}/${assurance}`, ['insurance_url']],
        ),
      })
    })

    it('colonne qui désigne un fichier absent du stockage : rien à vérifier (200)', async () => {
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, 'logos/1764000000002_absent00.png') })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })

    it('seau jamais créé (ancienne réponse « Bucket not found ») : rien à y effacer, 200 sans alerte', async () => {
      poser({ [AD]: [`${ARTISAN.id}/kbis/piece-kbis.pdf`] })
      stockageQr.seauxIntrouvables = [SUIVI, AP]
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(AD)).toEqual([])
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })

    it('suivi GPS : ses sessions partent avec leur entrée d’index, quel que soit leur âge ; aucune session d’un autre compte n’est lue', async () => {
      const sienne = 'TRK-MIH2K3L4-AB12'
      const ancienne = 'TRK-MH000001-GH78' // 30 jours
      const autreCompte = 'TRK-MIH2K3L5-CD34'
      const sansProprietaire = 'TRK-MIH2K3L6-EF56'
      const avantIndex = 'TRK-MH000002-JK90' // écrite avant l'index : rien ne la rattache au compte
      const reprise = 'TRK-MIH2K3L7-MN12' // son entrée, mais la session est à un autre compte
      poserSession(sienne, ARTISAN.id)
      poserSession(ancienne, ARTISAN.id, { heures: 30 * 24 })
      poserSession(autreCompte, AUTRE_ARTISAN)
      poserSession(sansProprietaire, undefined)
      poserSession(avantIndex, ARTISAN.id, { index: null, heures: 300 * 24 })
      poserSession(reprise, AUTRE_ARTISAN, { index: ARTISAN.id })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(SUIVI)).toEqual([
        `${autreCompte}.json`, `${avantIndex}.json`, `proprietaires/${AUTRE_ARTISAN}/${autreCompte}`, `${reprise}.json`, `${sansProprietaire}.json`,
      ].sort((a, b) => a.localeCompare(b)))
      // Seules les sessions que désigne son index sont lues ; la racine du seau n'est jamais listée.
      expect(appelsStockageQr('download').map((a) => a.chemin).sort((a, b) => (a ?? '').localeCompare(b ?? '')))
        .toEqual([ancienne, reprise, sienne].map((j) => `${j}.json`).sort((a, b) => a.localeCompare(b)))
      expect(dossiersListes().filter((d) => d.startsWith(`${SUIVI}/`))).toEqual([`${SUIVI}/proprietaires/${ARTISAN.id}`])
      // Leur contenu (position, adresse) ne va jamais au journal.
      expect(texteJournalServeurQr()).not.toContain('1 rue')
      expect(texteJournalServeurQr()).not.toContain('Artisan Exemple')
    })

    it('suivi GPS saturé par les sessions d’un autre compte : aucune n’est lue, tous les fichiers du compte partent (200)', async () => {
      const { autres } = fichiersArtisan()
      for (let i = 0; i < 300; i += 1) poserSession(`TRK-${String(i).padStart(8, '0')}-AB12`, AUTRE_ARTISAN)
      const res = await supprimer()
      expect(res.status).toBe(200)
      for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, autres))
      expect(appelsStockageQr('download')).toEqual([])
      expect(dossiersListes().filter((d) => d.startsWith(`${SUIVI}/`))).toEqual([`${SUIVI}/proprietaires/${ARTISAN.id}`])
      expect(objetsQr(SUIVI)).toHaveLength(600)
    })

    // Contrôle final du 27/11/2026 : avec 330 sessions, 126 restaient, 100 nommées dans l'alerte, et leurs entrées d'index
    // partaient toutes : 26 sessions ne gardaient plus aucune trace du compte.
    it.each([260, 330])('%i sessions du compte, au-delà du plafond : 207, chaque session restée garde son entrée d’index et figure dans l’alerte', async (nombre) => {
      for (let i = 0; i < nombre; i += 1) poserSession(`TRK-${String(i).padStart(8, '0')}-AB12`, ARTISAN.id)
      const res = await supprimer()
      expect(res.status).toBe(207)
      const restees = objetsQr(SUIVI).filter((c) => c.endsWith('.json'))
      expect(restees.length).toBeGreaterThan(0)
      expect(restees.length).toBeLessThan(nombre)
      // Aucune session sans trace : chacune garde son entrée d'index, et rien d'autre ne reste dans le seau.
      const entrees = restees.map((c) => `proprietaires/${ARTISAN.id}/${c.slice(0, -'.json'.length)}`)
      expect(objetsQr(SUIVI)).toEqual([...restees, ...entrees].sort((a, b) => a.localeCompare(b)))
      // Chaque objet resté compte : une session et son entrée, deux.
      expect((await res.json()).fichiers_restants).toBe(objetsQr(SUIVI).length)
      expect(contexteAlerte()).toMatchObject({ compte: ARTISAN.id, fiche: FICHE_ARTISAN })
      const listees = restees.map((c) => `${SUIVI}/${c}`)
      const attendues = listees.length > 100 ? [...listees.slice(0, 100), `… et ${listees.length - 100} de plus, non listés`] : listees
      expect(restesAlerte()).toEqual({ fichiersRestants: objetsQr(SUIVI).length, fichiersSessionsSuiviNonVerifiees: attendues })
      expect(stockageQr.appels.length).toBeLessThanOrEqual(300)
    })

    it('lot de sessions refusé par le stockage : la session et son entrée d’index restent, toutes deux nommées dans l’alerte (207)', async () => {
      const sienne = 'TRK-MIH2K3L4-AB12'
      poserSession(sienne, ARTISAN.id)
      stockageQr.echecs.push({ op: 'remove', seau: SUIVI, prefixe: 'TRK-' })
      const res = await supprimer()
      expect(res.status).toBe(207)
      const restes = [`${sienne}.json`, `proprietaires/${ARTISAN.id}/${sienne}`].sort((a, b) => a.localeCompare(b))
      expect(objetsQr(SUIVI)).toEqual(restes)
      expect(restesAlerte()).toEqual({ fichiersRestants: 2, fichiersEnEchec: restes.map((c) => `${SUIVI}/${c}`) })
    })
  })

  describe('société BTP et comptes invités (règle n° 1) : un sous-compte ne fait jamais effacer ce qui est à la société', () => {
    it('société titulaire : photos de ses chantiers (salariés compris), logo et pièces partent ; les dossiers des salariés restent', async () => {
      connecterAvecFiche(SOCIETE, FICHE)
      const societe: ParSeau = {
        [AP]: [`${FICHE}/photo-du-gerant.jpg`, `${FICHE}/photo-d-un-salarie.jpg`],
        [PP]: [`logos/${FICHE}/1764200000000_aaaaaaaa.png`],
        [AD]: [`${SOCIETE.id}/kbis/piece-kbis.pdf`, `wallet/${FICHE}/rc_pro/attestation.pdf`],
      }
      const salarie: ParSeau = {
        [AD]: [`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`, `misc/${SOUS_COMPTE}/document.pdf`],
        [PP]: [`logos/${SOUS_COMPTE}/logo.png`],
      }
      poser(societe)
      poser(salarie)
      const res = await supprimer()
      expect(res.status).toBe(200)
      for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, salarie))
    })

    it('société titulaire dont la fiche désigne un logo déposé par un salarié (/api/upload, sous son compte) : à vérifier, jamais effacé (207)', async () => {
      connecterAvecFiche(SOCIETE, FICHE)
      const logo = `logos/${SOUS_COMPTE}/logo-societe.png`
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, logo) })
      poser({ [PP]: [logo] })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(objetsQr(PP)).toEqual([logo])
      expect(restesAlerte()).toEqual({ fichiersRestants: 1, fichiersAVerifier: aVerifierAttendus([`${PP}/${logo}`, ['logo_url']]) })
    })

    describe('salarié invité sans fiche', () => {
      beforeEach(() => {
        connecterSalarie()
        baseQr.etat.tables.profiles_artisan = [{
          id: FICHE, user_id: SOCIETE.id, company_name: 'Société Exemple',
          // Logo de la société changé par le salarié (/api/upload) : rangé sous SON compte, désigné par la fiche.
          logo_url: urlPublique(PP, `logos/${SOUS_COMPTE}/logo-societe.png`),
          profile_photo_url: urlPublique(PP, `profiles/${FICHE}/1764200000000_ffffffff.jpg`),
          // Référence de la société déposée par le salarié, sous son dossier portfolio (colonne absente en production).
          portfolio_photos: [{ url: urlSignee(AD, `portfolio/${SOUS_COMPTE}/reference-societe.jpg`) }],
        }]
      })

      it('ses dossiers (Conformité, Références, dépôts) partent ; photos de chantier, logo, référence et pièces de la société restent', async () => {
        const societe: ParSeau = {
          [AP]: [`${FICHE}/chantier-pris-par-le-salarie.jpg`],
          [PP]: [`logos/${SOUS_COMPTE}/logo-societe.png`, `logos/${FICHE}/1764200000000_ffffffff.png`, `profiles/${FICHE}/1764200000000_ffffffff.jpg`],
          [AD]: [`${SOCIETE.id}/kbis/piece-kbis.pdf`, `wallet/${FICHE}/rc_pro/attestation.pdf`, `portfolio/${SOUS_COMPTE}/reference-societe.jpg`],
        }
        const siens: ParSeau = {
          [AD]: [`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`, `portfolio/${SOUS_COMPTE}/realisation.jpg`, `misc/${SOUS_COMPTE}/document.pdf`, `${SOUS_COMPTE}/depot.pdf`],
        }
        poser(societe)
        poser(siens)
        const res = await supprimer()
        expect(res.status).toBe(200)
        expect((await res.json()).deleted_files).toBe(4)
        for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, societe))
        // Les dossiers de la société, et ses propres dépôts de logo et de photo, ne sont jamais parcourus.
        const listes = dossiersListes()
        for (const dossier of [`${AP}/${FICHE}`, `${PP}/logos/${FICHE}`, `${PP}/logos/${SOUS_COMPTE}`, `${PP}/profiles/${SOUS_COMPTE}`, `${AD}/${SOCIETE.id}`, `${AD}/wallet/${FICHE}`]) {
          expect(listes, dossier).not.toContain(dossier)
        }
        expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [SOUS_COMPTE] }])
      })

      it('lot refusé par le stockage : 207, l’alerte donne aussi le compte de la société, dont les fiches désignent ce qui reste à elle', async () => {
        poser({ [AD]: [`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`] })
        stockageQr.echecs.push({ op: 'remove', seau: AD })
        const res = await supprimer()
        expect(res.status).toBe(207)
        expect(contexteAlerte()).toMatchObject({ compte: SOUS_COMPTE, fiche: null, societe: SOCIETE.id })
        expect(restesAlerte()).toEqual({ fichiersRestants: 1, fichiersEnEchec: [`${AD}/wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`] })
      })

      it('schéma de production (sans portfolio_photos) : ses photos des Références chantiers, que la société ne voit pas, partent', async () => {
        delete baseQr.etat.tables.profiles_artisan[0].portfolio_photos
        poser({ [AD]: [`portfolio/${SOUS_COMPTE}/reference-chantier.jpg`] })
        const res = await supprimer()
        expect(res.status).toBe(200)
        expect((await res.json()).deleted_files).toBe(1)
        expect(objetsQr(AD)).toEqual([])
      })

      it('sa photo de profil (user_metadata) désigne l’ancien logo de la société : ni effacé, ni signalé (200)', async () => {
        connecterSalarie({ profile_photo_url: urlPublique(PP, LOGO_ANCIEN) })
        Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, LOGO_ANCIEN) })
        poser({ [PP]: [LOGO_ANCIEN] })
        const res = await supprimer()
        expect(res.status).toBe(200)
        expect(objetsQr(PP)).toEqual([LOGO_ANCIEN])
        expect(simulQr.logger.error).not.toHaveBeenCalled()
      })

      it('fiche de la société illisible : 503 fichiers_non_verifies, rien n’est effacé', async () => {
        poser({ [AD]: [`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`] })
        const from = clientInvitationQr.from
        let lectures = 0
        // Deuxième lecture des fiches : celles de la société (la première est la sienne).
        const espion = vi.spyOn(clientInvitationQr, 'from').mockImplementation((table: string) => {
          if (table === 'profiles_artisan') {
            lectures += 1
            if (lectures === 2) baseQr.etat.erreursPonctuelles.profiles_artisan = { code: 'XX000', message: 'panne' }
          }
          return from(table)
        })
        onTestFinished(() => espion.mockRestore())
        const res = await supprimer()
        expect(res.status).toBe(503)
        expect((await res.json()).code).toBe('fichiers_non_verifies')
        expect(lectures).toBe(2)
        expect(baseQr.etat.ecritures).toEqual([])
        expect(appelsSuppressionCompte()).toEqual([])
        expect(stockageQr.appels).toEqual([])
        expect(objetsQr(AD)).toEqual([`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`])
      })
    })

    it('sous-compte qui a sa propre fiche : les fichiers de SA fiche partent, ceux de la société restent', async () => {
      connecterSalarie()
      baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE.id }, { id: FICHE_SOUS_COMPTE, user_id: SOUS_COMPTE }]
      const siens: ParSeau = { [AP]: [`${FICHE_SOUS_COMPTE}/chantier.jpg`], [PP]: [`logos/${FICHE_SOUS_COMPTE}/1764200000000_aaaaaaaa.png`] }
      const societe: ParSeau = { [AP]: [`${FICHE}/chantier.jpg`], [PP]: [`logos/${FICHE}/1764200000000_bbbbbbbb.png`] }
      poser(siens)
      poser(societe)
      const res = await supprimer()
      expect(res.status).toBe(200)
      for (const seau of [PP, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, societe))
    })

    it('sous-compte qui a sa propre fiche : le logo qu’il y a déposé par /api/upload (sous son compte) part (200)', async () => {
      connecterSalarie()
      const logo = `logos/${SOUS_COMPTE}/mon-logo.png`
      baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE.id }, { id: FICHE_SOUS_COMPTE, user_id: SOUS_COMPTE, logo_url: urlPublique(PP, logo) }]
      poser({ [PP]: [logo] })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(PP)).toEqual([])
      expect(dossiersListes()).toContain(`${PP}/logos/${SOUS_COMPTE}`)
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })
  })

  describe('particulier', () => {
    const connecterClient = (userMetadata: Record<string, unknown> = {}) => {
      A.connecterQr(CLIENT)
      simulQr.user = { ...CLIENT, user_metadata: userMetadata } as typeof simulQr.user
      authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: { ...userMetadata } }]
      baseQr.etat.tables.profiles_artisan = []
    }

    it('sa photo de profil (clients/{compte}/) part ; aucun dossier de fiche n’est parcouru (200)', async () => {
      connecterClient()
      poser({ [PP]: [`clients/${CLIENT.id}/photo.jpg`, `clients/${AUTRE_ARTISAN}/photo.jpg`] })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(PP)).toEqual([`clients/${AUTRE_ARTISAN}/photo.jpg`])
      expect(dossiersListes().every((d) => d.includes(CLIENT.id))).toBe(true)
    })

    it('ancienne photo de profil (user_metadata, hors de son dossier) : à vérifier avec sa colonne, jamais effacée (207)', async () => {
      const photo = 'clients/1771000000000_abc123.jpg'
      connecterClient({ profile_photo_url: urlPublique(PP, photo) })
      poser({ [PP]: [photo] })
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(objetsQr(PP)).toEqual([photo])
      expect(restesAlerte()).toEqual({
        fichiersRestants: 1, fichiersAVerifier: aVerifierAttendus([`${PP}/${photo}`, ['user_metadata.profile_photo_url']]),
      })
    })

    it('sa photo de profil (user_metadata) désigne le logo d’un artisan : ni effacé, ni signalé (200)', async () => {
      connecterClient({ profile_photo_url: urlPublique(PP, LOGO_ANCIEN) })
      baseQr.etat.tables.profiles_artisan = [{ id: FICHE_AUTRE, user_id: AUTRE_ARTISAN, logo_url: urlPublique(PP, LOGO_ANCIEN) }]
      poser({ [PP]: [LOGO_ANCIEN] })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(PP)).toEqual([LOGO_ANCIEN])
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })
  })
})

// ── Signalement au support d'une suppression incomplète (relectures adverses du 28/11/2026) ──
// La page publique promet que l'équipe efface à la main, dans les 30 jours, ce que la route n'a pas pu effacer. L'alerte
// Sentry ne part pas du Worker (node:https d'unenv : tests/lib/suppression-compte-signalement.test.ts) : la route envoie
// un e-mail au support (lib/suppression-compte-signalement.ts), AVANT sa réponse, pour tout compte (règle n° 1 : artisan,
// société BTP, salarié), et aussi après une erreur inattendue survenue une fois le compte supprimé ; jamais quand rien ne
// reste, ni quand rien n'a été supprimé.

describe('signalement au support : un e-mail, envoyé avant la réponse, dès que des données restent d’un compte supprimé', () => {
  type MessageTexte = { to: string | string[]; subject: string; html: string; text?: string }
  const signalements = () => simulQr.emailsSimples as MessageTexte[]
  const texteSignale = () => signalements()[0]?.text ?? ''
  /** Prochain envoi lent (20 ms) : rend un drapeau levé à la fin de l'envoi, pour vérifier que la route l'attend. */
  async function envoiLent(): Promise<{ fini: boolean }> {
    const { sendEmail } = await import('@/lib/email')
    const etat = { fini: false }
    vi.mocked(sendEmail).mockImplementationOnce(async (message) => {
      await new Promise((resoudre) => { setTimeout(resoudre, 20) })
      simulQr.emailsSimples.push(message as MessageTexte)
      etat.fini = true
      return { success: true, id: 'mail-lent' }
    })
    return etat
  }

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
  })

  it('artisan, lot refusé par le stockage (207) : e-mail au support, attendu avant la réponse, avec le compte, la fiche, l’échéance et chaque chemin resté ; ni adresse ni nom', async () => {
    const { siens } = fichiersArtisan()
    stockageQr.echecs.push({ op: 'remove', seau: AP })
    const envoi = await envoiLent()
    const { dateJour, echeanceEffacement } = await import('@/lib/suppression-compte-signalement')
    const echeance = dateJour(echeanceEffacement(new Date()))

    const res = await supprimer()

    expect(res.status).toBe(207)
    expect(envoi.fini).toBe(true)
    expect(signalements()).toHaveLength(1)
    expect(signalements()[0].to).toBe('contact@vitfix.io')
    expect(signalements()[0].subject).toBe(`[RGPD] Suppression de compte incomplète : à effacer au plus tard le ${echeance}`)
    const texte = texteSignale()
    for (const attendu of [`Compte : ${ARTISAN.id}`, `Fiche : ${FICHE_ARTISAN}`, 'Fichiers restés dans le stockage : 2', ...siens[AP].map((c) => `- ${AP}/${c}`)]) {
      expect(texte, attendu).toContain(attendu)
    }
    expect(texte).toContain(`au plus tard le ${echeance}`)
    expect(texte).toContain('docs/conformite/sentry-alerts.md')
    for (const donnee of [ARTISAN.email, 'Société Exemple']) expect(JSON.stringify(signalements()), donnee).not.toContain(donnee)
    // Version HTML : le même texte, échappé.
    expect(signalements()[0].html).toContain(`Compte : ${ARTISAN.id}`)
  })

  it('salarié d’une société sans fiche (règle n° 1), lot refusé : l’e-mail donne aussi le compte de la société', async () => {
    connecterSalarie()
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE.id, company_name: 'Société Exemple' }]
    poser({ [AD]: [`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`] })
    stockageQr.echecs.push({ op: 'remove', seau: AD })
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(signalements()).toHaveLength(1)
    for (const attendu of [`Compte : ${SOUS_COMPTE}`, 'Fiche : aucune', `Société du salarié (compte du gérant) : ${SOCIETE.id}`, `- ${AD}/wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`]) {
      expect(texteSignale(), attendu).toContain(attendu)
    }
    expect(texteSignale()).not.toContain(SALARIE.email)
  })

  it('société BTP titulaire, table restée en échec (207) : l’e-mail donne la table à vider', async () => {
    connecterAvecFiche(SOCIETE, FICHE)
    authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles.services = { code: 'XX000', message: 'panne' } }
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(signalements()).toHaveLength(1)
    expect(texteSignale()).toContain('Tables à vider pour ce compte : services')
    expect(texteSignale()).not.toContain('Société du salarié')
  })

  it('fichier à vérifier (207) : l’e-mail le donne avec sa colonne, sous la consigne de ne pas l’effacer sans vérification', async () => {
    const logo = 'logos/1764000000001_ffffffff.png'
    Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, logo) })
    poser({ [PP]: [logo] })
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(texteSignale()).toContain('ne jamais les effacer sans la vérification de la procédure :')
    expect(texteSignale()).toContain(`- ${PP}/${logo} (logo_url)`)
  })

  it('suppression complète (200) ou suppression du compte refusée par la base (500) : aucun e-mail au support', async () => {
    fichiersArtisan()
    expect((await supprimer()).status).toBe(200)
    expect(signalements()).toEqual([])
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    authQr.echecs.deleteUser = 'Database error deleting user'
    expect((await supprimer()).status).toBe(500)
    expect(signalements()).toEqual([])
  })

  it('envoi refusé par le service d’e-mail : la réponse reste 207, l’envoi manqué est journalisé avec le compte', async () => {
    const { sendEmail } = await import('@/lib/email')
    vi.mocked(sendEmail).mockResolvedValueOnce({ success: false, error: 'service indisponible' })
    poser({ [AD]: [`wallet/${FICHE_ARTISAN}/rc_pro/attestation.pdf`] })
    stockageQr.echecs.push({ op: 'remove', seau: AD })
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(simulQr.logger.error).toHaveBeenCalledWith(
      'Signalement au support non envoyé : suppression incomplète à reprendre depuis ce journal',
      { userId: ARTISAN.id.substring(0, 8), compte: ARTISAN.id },
      expect.any(Error),
    )
  })

  it('erreur inattendue après la suppression du compte : 500, et l’e-mail au support le dit (ce qui reste n’est pas connu)', async () => {
    simulQr.logger.info.mockImplementation((message: unknown) => {
      if (message === 'Account deletion completed') throw new Error('panne inattendue')
    })
    onTestFinished(() => { simulQr.logger.info.mockReset() })
    fichiersArtisan()
    const envoi = await envoiLent()
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(appelsSuppressionCompte()).toHaveLength(1)
    expect(envoi.fini).toBe(true)
    expect(texteSignale()).toContain(`Compte : ${ARTISAN.id}`)
    expect(texteSignale()).toContain('Erreur inattendue après la suppression du compte')
  })

  it('erreur levée avant que la suppression du compte n’ait répondu : 500, aucun e-mail (rien n’est dit supprimé)', async () => {
    fichiersArtisan()
    authQr.avant.deleteUser = () => { throw new Error('panne inattendue') }
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(effacements()).toEqual([])
    expect(signalements()).toEqual([])
  })
})

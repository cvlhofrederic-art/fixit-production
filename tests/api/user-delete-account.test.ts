// tests/api/user-delete-account.test.ts
//
// DELETE /api/user/delete-account (RGPD art. 17, libre-service : une session et confirmation: 'DELETE_MY_ACCOUNT').
// PR 2, lot 6 (SPEC § 2.10, RG-26) : le compte d'un gestionnaire Vitfix Signal est géré par son employeur, le cabinet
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
// Relevé de la production du 28/11/2026 (quatrième passe ; tests/helpers/cles-suppression-compte.ts) :
// - la fiche d'un particulier (profiles_client : id = le compte, user_id vide en production) est effacée par son
//   identifiant, après ses réservations et ses avis, qui la désignent sans action (particulier et artisan) ;
// - avant la fiche artisan ou société : ses avis reçus, déclarations sociales et journal du parrainage effacés, ses
//   filleuls détachés (ils gardent compte et fiche) ; une table ou une colonne absente ignorée, une erreur rend 207 ;
// - la fin de la suppression (phases 3 et 4, e-mail au support) tourne dans une promesse confiée à after() (ctx.waitUntil
//   du Worker) dès la suppression du compte, et attendue par la réponse ; after() qui lève ne change pas la réponse ;
// - une suppression du compte sans réponse (erreur sans statut, exception) est vérifiée en relisant le compte : disparu,
//   la suppression continue ; présent, rien n'est effacé ; relecture impossible, 500 suppression_non_confirmee et
//   e-mail au support. Un refus avec un statut reste un 500 suppression_impossible, sans relecture.
// Relevé de la production du 28/11/2026 (suite) et contrôle final de la quatrième passe :
// - la fiche est dépubliée (active à false) en tête de la phase 3, avant toute autre écriture : une fois la migration
//   20261128b appliquée, la suppression du compte la laisse, user_id vide ; un échec rend 207 (support prévenu) ; aucune
//   fiche d'un autre, ni celle de la société d'un salarié, n'est touchée ;
// - le lien des crédits d'un filleul vers les parrainages de la fiche (credits_log.referral_id, sans action) est retiré
//   avant la fiche, qui efface ces parrainages en cascade ;
// - le recoupement des fichiers à vérifier, joué sur le schéma de la production simulé (une colonne hors des 90 y fait
//   échouer la requête, 42703) : un fichier qu'une autre fiche désigne par id_document_verso_url ou logo_url est retiré.
// Cinquième passe, décision de Frédéric du 28/11/2026 (journal anti-fraude du parrainage : effacer) :
// - le parrainage par lequel la fiche s'est inscrite reste au parrain, sans rien qui la désigne : traces de son
//   inscription vidées, journal effacé, fiche retirée de la description du crédit du parrain, avant la fiche ; un échec
//   garde la fiche (dépubliée) et rend 207, pour que le support retrouve le parrainage par elle.
// Données fictives : @exemple.test.

import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest'
import { AuthRetryableFetchError, createClient } from '@supabase/supabase-js'

/** after() de next/server simulé : garde la tâche confiée (ctx.waitUntil du Worker), ou lève comme hors d'une requête. */
const afterSimule = vi.hoisted(() => ({
  taches: [] as unknown[],
  lever: false,
  /** Rappel joué à chaque appel d'after(), avant qu'il ne garde la tâche ou ne lève. */
  aLAppel: null as null | (() => void),
}))
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>()
  return {
    ...actual,
    after: (tache: unknown) => {
      afterSimule.aLAppel?.()
      if (afterSimule.lever) throw new Error('`after` was called outside a request scope.')
      afterSimule.taches.push(tache)
    },
  }
})
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-invitation')).clientInvitationQr }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => {
  const { simulQr } = await import('../helpers/vitfixsignal-routes')
  return { logger: { ...simulQr.logger, withTenant: () => simulQr.logger } }
})

const { baseQr, simulerProductionAvant1111Qr, simulerProductionAvant1112Qr } = await import('../helpers/vitfixsignal-base')
const { messagesEnvoyesQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const { authQr, clientInvitationQr, reinitialiserAuthQr } = await import('../helpers/vitfixsignal-invitation')
const { appelsStockageQr, objetsQr, poserObjetQr, reinitialiserStockageQr, stockageQr } = await import('../helpers/stockage-simule')
const A = await import('../helpers/vitfixsignal-acces')
const { COLONNES_PROFILES_ARTISAN_PRODUCTION } = await import('../helpers/colonnes-profiles-artisan')
const { DELETE } = await import('@/app/api/user/delete-account/route')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')

const CLIENT = { id: '0c000000-0000-4000-8000-000000000001', email: 'client@exemple.test', app_metadata: { role: 'client' } }
const MESSAGE = 'Votre compte Vitfix Signal est géré par votre employeur : adressez votre demande au cabinet.'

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
  afterSimule.taches = []
  afterSimule.lever = false
  afterSimule.aLAppel = null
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
  const JETON_C16 = `TRK-${'0'.repeat(29)}C16` // format émis : « TRK- » puis 32 caractères hexadécimaux
  const connecterC16 = (appMetadata: Record<string, unknown>) => {
    simulQr.user = { id: ID, email: EMAIL, app_metadata: appMetadata }
    authQr.comptes = [{ id: ID, email: EMAIL, app_metadata: { ...appMetadata }, user_metadata: {} }]
  }

  beforeEach(() => {
    // Une fiche, des fichiers et une session de suivi : rien ne doit en être lu ni effacé.
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE_C16, user_id: ID }]
    poserObjetQr('artisan-photos', `${FICHE_C16}/chantier.jpg`)
    poserObjetQr('artisan-documents', `${ID}/kbis/piece-kbis.pdf`)
    poserObjetQr('tracking', `${JETON_C16}.json`, { contenu: JSON.stringify({ artisan_user_id: ID }) })
    poserObjetQr('tracking', `proprietaires/${ID}/${JETON_C16}`, { contenu: '{}' })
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

/**
 * La n-ième requête sur la table, à compter de l'appel, rend une erreur (les autres passent) : pour mettre en échec une
 * écriture précise de la phase 3 quand la même table est écrite plusieurs fois (la fiche : dépublication, filleuls,
 * effacement).
 */
function echecALaRequete(table: string, rang: number): void {
  const from = clientInvitationQr.from
  let appels = 0
  const espion = vi.spyOn(clientInvitationQr, 'from').mockImplementation((nom: string) => {
    if (nom === table) {
      appels += 1
      if (appels === rang) baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: 'panne' }
    }
    return from(nom)
  })
  onTestFinished(() => espion.mockRestore())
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
      baseQr.etat.tablesAbsentes = ['availability', 'tracking_sessions']
      baseQr.etat.codeTableAbsente = 'PGRST205'
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect((await res.json()).success).toBe(true)
      expect(baseQr.etat.tablesAbsentesLues).toEqual(['availability', 'tracking_sessions'])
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
/** Jeton de suivi au format émis (lib/security/tracking-token.ts) : « TRK- » puis 32 caractères hexadécimaux. */
const jetonSuivi = (n: number) => `TRK-${String(n).padStart(32, '0')}`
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
        poserSession(jetonSuivi(1), ARTISAN.id)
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

    // Constat 2 du contrôle final de la quatrième passe : le recoupement filtrait sur id_document_url, absente de la
    // production ; PostgREST refusait chaque filtre (42703) et le fichier d'un autre restait « à vérifier » (207). Joué sur
    // le schéma de la production simulé : une colonne hors des 90 y fait échouer la requête, comme PostgREST.
    it('schéma de la production : colonnes qui désignent le fichier d’une autre fiche (son ancien logo, la pièce d’identité de son dossier, par id_document_verso_url) : ni effacé, ni signalé (200)', async () => {
      baseQr.etat.colonnesConnues.profiles_artisan = COLONNES_PROFILES_ARTISAN_PRODUCTION
      const pieceAutre = `${AUTRE_ARTISAN}/identity-verso/piece-identite-verso.jpg`
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, LOGO_ANCIEN), id_document_verso_url: pieceAutre })
      baseQr.etat.tables.profiles_artisan.push({ id: FICHE_AUTRE, user_id: AUTRE_ARTISAN, logo_url: urlPublique(PP, LOGO_ANCIEN), id_document_verso_url: pieceAutre })
      poser({ [PP]: [LOGO_ANCIEN], [AD]: [pieceAutre] })
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(objetsQr(PP)).toEqual([LOGO_ANCIEN])
      expect(objetsQr(AD)).toEqual([pieceAutre])
      expect(effacements()).toEqual([])
      expect(simulQr.logger.error).not.toHaveBeenCalled()
      // Le recoupement a bien interrogé la base, une fois par fichier, et chaque requête a abouti.
      expect(baseQr.etat.lectures.filter((l) => l.table === 'profiles_artisan' && l.colonnes === 'id')).toHaveLength(2)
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
      const sienne = jetonSuivi(1)
      const ancienne = jetonSuivi(2) // 30 jours
      const autreCompte = jetonSuivi(3)
      const sansProprietaire = jetonSuivi(4)
      const avantIndex = jetonSuivi(5) // écrite avant l'index : rien ne la rattache au compte
      const reprise = jetonSuivi(6) // son entrée, mais la session est à un autre compte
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
      for (let i = 0; i < 300; i += 1) poserSession(jetonSuivi(i), AUTRE_ARTISAN)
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
      for (let i = 0; i < nombre; i += 1) poserSession(jetonSuivi(i), ARTISAN.id)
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
      const sienne = jetonSuivi(1)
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

type MessageTexte = { to: string | string[]; subject: string; html: string; text?: string }
/** E-mails envoyés au support (sendEmail simulé), et le texte du premier. */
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

describe('signalement au support : un e-mail, envoyé avant la réponse, dès que des données restent d’un compte supprimé', () => {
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

  it('syndic_signalement_messages au schéma de la production (aucun identifiant de compte) : suppression complète (200), ni alerte ni e-mail', async () => {
    // Colonnes de la production (migrations 001 et 039) : ses messages partent en cascade avec leur signalement. Un filtre
    // sur une colonne absente (syndic_id, jusqu'au 28/11/2026) rendait 42703, donc une fausse alerte (207) à chaque
    // suppression.
    baseQr.etat.colonnesConnues.syndic_signalement_messages = ['id', 'signalement_id', 'auteur', 'role', 'texte', 'created_at', 'deleted_at', 'deleted_by']
    fichiersArtisan()
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect((await res.json()).success).toBe(true)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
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

// ── Copropriétaire ou locataire : la fiche de son lot est au syndic et reste, son accès est refermé (26/12/2026) ──
// Sans cela, l'écran du syndic annonçait « Accès activé » pour un compte disparu, sans moyen de l'inviter de nouveau.

describe('résident : son compte part, la fiche de son lot reste au syndic, accès refermé', () => {
  const EMAIL = 'resident@exemple.test'
  const lot = (id: string, champs: Record<string, unknown>) => ({
    id, cabinet_id: 'cabinet-exemple', immeuble: 'Résidence Exemple', nom_proprietaire: 'Exemple', email_proprietaire: null,
    email_locataire: null, acces_portail: false, acces_portail_locataire: false, ...champs,
  })
  const connecterResident = (role: string) => {
    const compte = { id: '0c000000-0000-4000-8000-000000000003', email: EMAIL, app_metadata: { role } }
    A.connecterQr(compte)
    authQr.comptes = [{ ...compte, user_metadata: {} }]
  }
  /** Accès ouverts, par lot : propriétaire, puis locataire. */
  const acces = () => Object.fromEntries(baseQr.table('syndic_coproprios').map((l) => [l.id, [l.acces_portail, l.acces_portail_locataire]]))

  beforeEach(() => {
    baseQr.etat.tables.profiles_artisan = []
    baseQr.etat.tables.syndic_coproprios = [
      lot('deux-occupants', { email_proprietaire: EMAIL, acces_portail: true, email_locataire: EMAIL, acces_portail_locataire: true }),
      lot('autre-lot', { cabinet_id: 'autre-cabinet', email_proprietaire: 'Resident@Exemple.test', acces_portail: true }),
      lot('voisin', { email_proprietaire: 'voisin@exemple.test', acces_portail: true, acces_portail_locataire: true }),
    ]
  })

  // Un copropriétaire invité aussi comme locataire d'un autre lot garde son rôle : ses deux accès sont ouverts.
  it.each(['coproprio', 'locataire'])('%s : tout accès de son adresse est refermé, propriétaire et locataire ; les fiches restent entières (200)', async (role) => {
    connecterResident(role)
    const avant = structuredClone(baseQr.table('syndic_coproprios'))
    expect((await supprimer()).status).toBe(200)
    expect(acces()).toEqual({ 'deux-occupants': [false, false], 'autre-lot': [false, false], voisin: [true, true] })
    const sansAcces = (l: Record<string, unknown>) => ({ ...l, acces_portail: null, acces_portail_locataire: null })
    expect(baseQr.table('syndic_coproprios').map(sansAcces)).toEqual(avant.map(sansAcces))
  })

  it('autre rôle à la même adresse, ou suppression refusée par la base : aucune fiche n’est touchée', async () => {
    connecterResident('client')
    expect((await supprimer()).status).toBe(200)
    connecterResident('coproprio')
    authQr.echecs.deleteUser = 'Database error deleting user'
    expect((await supprimer()).status).toBe(500)
    expect(baseQr.ecrituresDe('syndic_coproprios', 'update')).toEqual([])
  })

  it.each([['lecture', 1], ['écriture', 2]])('%s des lots du propriétaire en panne : son accès de locataire est refermé quand même ; 207, le support est prévenu', async (_cas, rang) => {
    connecterResident('coproprio')
    echecALaRequete('syndic_coproprios', rang)
    expect((await supprimer()).status).toBe(207)
    expect(acces()).toMatchObject({ 'deux-occupants': [true, false], 'autre-lot': [true, false] })
    expect(contexteAlerte()).toMatchObject({ tables: ['syndic_coproprios.acces_portail'] })
  })

  it('exception inattendue : 207 aussi, et la suite de la suppression n’est pas interrompue', async () => {
    connecterResident('coproprio')
    const lire = baseQr.client.from
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table, rappel) => {
      if (table === 'syndic_coproprios') throw new Error('panne inattendue')
      return lire(table, rappel)
    })
    onTestFinished(() => { espion.mockRestore() })
    expect((await supprimer()).status).toBe(207)
    expect(contexteAlerte()).toMatchObject({ tables: ['syndic_coproprios.acces_portail'] })
    expect(baseQr.ecrituresDe('syndic_emails_analysed', 'delete')).toHaveLength(1)
  })
})

// ── Relevé de la production du 28/11/2026 : fiche de particulier, tables qui retiennent la fiche ──
// tests/helpers/cles-suppression-compte.ts : profiles_client a id = le compte et user_id vide (5 fiches sur 5) ;
// bookings.client_id et reviews.client_id la désignent sans action ; reviews, declarations_sociales et referral_risk_log
// désignent la fiche artisan sans action, comme profiles_artisan.referral_parrain_id (le parrain d'un filleul).

const ordreDesEcritures = () => baseQr.etat.ecritures.map((e) => `${e.op} ${e.table} ${e.filtres.join(' ')}`)

describe('fiche de particulier (profiles_client) : effacée par son identifiant, comme en production', () => {
  /** Fiche de particulier à la forme de la production : id = le compte, user_id vide (créée par /api/bookings). */
  const ficheParticulier = (compte: string) => ({ id: compte, user_id: null, first_name: 'Prénom', last_name: 'Exemple', phone: '0000000000', address: '1 rue de l’Exemple' })
  const AUTRE_CLIENT = '0c000000-0000-4000-8000-000000000002'

  /** Fiches de particulier du compte et d'un autre, avec une réservation et un avis de chacun. */
  function poserParticuliers(compte: string): void {
    const t = baseQr.etat.tables
    t.profiles_client = [ficheParticulier(compte), ficheParticulier(AUTRE_CLIENT)]
    t.bookings = [
      { id: 'b1', client_id: compte, artisan_id: '0b000000-0000-4000-8000-0000000000f1', status: 'completed' },
      { id: 'b2', client_id: AUTRE_CLIENT, artisan_id: '0b000000-0000-4000-8000-0000000000f1', status: 'completed' },
    ]
    t.reviews = [
      { id: 'r1', client_id: compte, artisan_id: '0b000000-0000-4000-8000-0000000000f1', rating: 5 },
      { id: 'r2', client_id: AUTRE_CLIENT, artisan_id: '0b000000-0000-4000-8000-0000000000f1', rating: 4 },
    ]
  }

  /** Ses réservations et ses avis sont effacés AVANT sa fiche, qu'ils désignent sans action à la suppression. */
  function attendreFicheParticulierEffacee(compte: string): void {
    expect(baseQr.table('profiles_client').map((l) => l.id)).toEqual([AUTRE_CLIENT])
    expect(baseQr.table('bookings').map((l) => l.id)).toEqual(['b2'])
    expect(baseQr.table('reviews').map((l) => l.id)).toEqual(['r2'])
    const ordre = ordreDesEcritures()
    const fiche = ordre.indexOf(`delete profiles_client id=eq.${compte}`)
    expect(fiche).toBeGreaterThan(-1)
    expect(ordre.indexOf(`delete bookings client_id=eq.${compte}`)).toBeLessThan(fiche)
    expect(ordre.indexOf(`delete reviews client_id=eq.${compte}`)).toBeGreaterThan(-1)
    expect(ordre.indexOf(`delete reviews client_id=eq.${compte}`)).toBeLessThan(fiche)
    // L'effacement par user_id (forme des migrations) reste.
    expect(ordre).toContain(`delete profiles_client user_id=eq.${compte}`)
  }

  it('particulier : sa fiche (id = le compte, user_id vide), ses réservations et ses avis sont effacés ; ceux d’un autre client restent (200)', async () => {
    A.connecterQr(CLIENT)
    authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: {} }]
    baseQr.etat.tables.profiles_artisan = []
    poserParticuliers(CLIENT.id)
    const res = await supprimer()
    expect(res.status).toBe(200)
    attendreFicheParticulierEffacee(CLIENT.id)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it('artisan qui a réservé comme client : sa fiche de particulier part avec sa fiche artisan (200)', async () => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    poserParticuliers(ARTISAN.id)
    const res = await supprimer()
    expect(res.status).toBe(200)
    attendreFicheParticulierEffacee(ARTISAN.id)
    expect(baseQr.table('profiles_artisan')).toEqual([])
  })

  it('effacement de la fiche de particulier en échec : 207, la table est signalée au support', async () => {
    A.connecterQr(CLIENT)
    authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: {} }]
    baseQr.etat.tables.profiles_artisan = []
    poserParticuliers(CLIENT.id)
    authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles.profiles_client = { code: '23503', message: 'violation de clé étrangère' } }
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(contexteAlerte()).toMatchObject({ compte: CLIENT.id, tables: ['profiles_client'] })
    expect((simulQr.emailsSimples[0] as { text?: string }).text).toContain('Tables à vider pour ce compte : profiles_client')
  })
})

describe('tables qui retiennent la fiche : effacées, ou détachées, avant elle (artisan et société BTP)', () => {
  const FILLEUL = '0b000000-0000-4000-8000-0000000000f2'
  const AUTRE_PARRAIN = '0b000000-0000-4000-8000-0000000000f3'

  /** Lignes de la fiche, et d'une autre fiche, dans chaque table qui la désigne ; un filleul et la fiche d'un autre parrainage. */
  function poserLiens(fiche: string): void {
    const t = baseQr.etat.tables
    t.reviews = [{ id: 'av1', artisan_id: fiche, rating: 5 }, { id: 'av2', artisan_id: FICHE_AUTRE, rating: 3 }]
    t.booking_reviews = [{ id: 'ab1', artisan_id: fiche, client_id: CLIENT.id, rating: 4 }, { id: 'ab2', artisan_id: FICHE_AUTRE, client_id: CLIENT.id, rating: 2 }]
    t.declarations_sociales = [{ id: 'ds1', artisan_id: fiche, ca_periode: 1000 }, { id: 'ds2', artisan_id: FICHE_AUTRE, ca_periode: 2000 }]
    t.referral_risk_log = [{ id: 'rl1', artisan_id: fiche, type_evenement: 'meme_ip' }, { id: 'rl2', artisan_id: FICHE_AUTRE, type_evenement: 'meme_ip' }]
    t.profiles_artisan.push(
      { id: FILLEUL, user_id: AUTRE_ARTISAN, company_name: 'Filleul Exemple', referral_parrain_id: fiche },
      { id: AUTRE_PARRAIN, user_id: '0b000000-0000-4000-8000-000000000002', company_name: 'Autre Exemple', referral_parrain_id: FICHE_AUTRE },
    )
  }

  it.each([
    ['artisan', ARTISAN, FICHE_ARTISAN],
    ['société BTP', SOCIETE, FICHE],
  ] as const)('%s : avis reçus, déclarations sociales et journal du parrainage effacés, filleuls détachés (ils gardent compte et fiche), puis la fiche (200)', async (_cas, compte, fiche) => {
    connecterAvecFiche(compte, fiche)
    poserLiens(fiche)
    const res = await supprimer()
    expect(res.status).toBe(200)
    for (const table of ['reviews', 'booking_reviews', 'declarations_sociales', 'referral_risk_log']) {
      expect(baseQr.table(table).map((l) => l.artisan_id), table).toEqual([FICHE_AUTRE])
    }
    // Le filleul garde sa fiche (et son compte), sans parrain ; l'autre parrainage n'est pas touché.
    expect(baseQr.table('profiles_artisan')).toEqual([
      expect.objectContaining({ id: FILLEUL, user_id: AUTRE_ARTISAN, referral_parrain_id: null }),
      expect.objectContaining({ id: AUTRE_PARRAIN, referral_parrain_id: FICHE_AUTRE }),
    ])
    // Chacune AVANT l'effacement de la fiche, que la base refuserait sinon (clés sans action à la suppression).
    const ordre = ordreDesEcritures()
    const effacementFiche = ordre.indexOf(`delete profiles_artisan id=eq.${fiche}`)
    expect(effacementFiche).toBeGreaterThan(-1)
    for (const ecriture of [
      `delete reviews artisan_id=eq.${fiche}`, `delete booking_reviews artisan_id=eq.${fiche}`, `delete declarations_sociales artisan_id=eq.${fiche}`,
      `delete referral_risk_log artisan_id=eq.${fiche}`, `update profiles_artisan referral_parrain_id=eq.${fiche}`,
    ]) {
      const rang = ordre.indexOf(ecriture)
      expect(rang, ecriture).toBeGreaterThan(-1)
      expect(rang, ecriture).toBeLessThan(effacementFiche)
    }
    // Les avis reçus, avant les réservations de la fiche (une réservation peut porter un avis).
    expect(ordre.indexOf(`delete booking_reviews artisan_id=eq.${fiche}`)).toBeLessThan(ordre.indexOf(`delete bookings artisan_id=eq.${fiche}`))
    // La fiche dépubliée d'abord, puis ses filleuls détachés.
    expect(baseQr.ecrituresDe('profiles_artisan', 'update')).toEqual([
      expect.objectContaining({ valeurs: { active: false }, filtres: [`id=eq.${fiche}`] }),
      expect.objectContaining({ valeurs: { referral_parrain_id: null }, filtres: [`referral_parrain_id=eq.${fiche}`] }),
    ])
  })

  it.each([
    ['declarations_sociales', 'declarations_sociales'],
    ['reviews', 'reviews'],
    // Première écriture sur la fiche après la suppression du compte : sa dépublication.
    ['profiles_artisan', 'profiles_artisan.active'],
  ])('écriture de %s en échec après la suppression du compte : 207, signalée au support', async (table, signalee) => {
    connecterAvecFiche(SOCIETE, FICHE)
    poserLiens(FICHE)
    authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: 'panne' } }
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect((contexteAlerte()?.tables as string[])[0]).toBe(signalee)
    expect((simulQr.emailsSimples[0] as { text?: string }).text).toContain(`Tables à vider pour ce compte : ${signalee}`)
  })

  it('détachement des filleuls en échec (après la dépublication) : 207, profiles_artisan.referral_parrain_id signalée au support', async () => {
    connecterAvecFiche(SOCIETE, FICHE)
    poserLiens(FICHE)
    // Deuxième requête sur la fiche après la suppression du compte : le détachement des filleuls.
    authQr.avant.deleteUser = () => echecALaRequete('profiles_artisan', 2)
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(contexteAlerte()?.tables).toEqual(['profiles_artisan.referral_parrain_id'])
    expect(baseQr.table('profiles_artisan').find((l) => l.id === FILLEUL)?.referral_parrain_id).toBe(FICHE)
  })

  it('table ou colonne absente (migration non appliquée) : rien à y effacer ni à détacher, suppression complète (200), aucune alerte', async () => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    poserLiens(FICHE_ARTISAN)
    baseQr.etat.codeTableAbsente = 'PGRST205'
    baseQr.etat.tablesAbsentes = ['declarations_sociales', 'referral_risk_log', 'booking_reviews']
    // Colonne absente : reviews.artisan_id (42703 au filtre) et profiles_artisan.referral_parrain_id (PGRST204 à la mise à jour).
    baseQr.etat.colonnesAbsentes.profiles_artisan = ['referral_parrain_id']
    authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles.reviews = { code: '42703', message: 'column reviews.artisan_id does not exist' } }
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.etat.tablesAbsentesLues).toEqual(['booking_reviews', 'declarations_sociales', 'referral_risk_log'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    expect(signalements()).toEqual([])
  })

  // Relevé du 28/11/2026 : credits_log.referral_id est sans action. La fiche efface ses parrainages en cascade
  // (referrals.parrain_id) ; le crédit qu'un filleul a reçu de l'un d'eux les retiendrait, et la fiche avec eux.
  describe('crédits d’un filleul nés d’un parrainage de la fiche', () => {
    function poserParrainages(fiche: string): void {
      const t = baseQr.etat.tables
      t.referrals = [
        { id: 'p1', parrain_id: fiche, filleul_id: FILLEUL, status: 'valide' },
        { id: 'p2', parrain_id: fiche, filleul_id: null, status: 'en_attente' },
        { id: 'p3', parrain_id: FICHE_AUTRE, filleul_id: AUTRE_PARRAIN, status: 'valide' },
      ]
      t.credits_log = [
        { id: 'c1', artisan_id: FILLEUL, type: 'parrainage_filleul', mois_credits: 1, referral_id: 'p1' },
        { id: 'c2', artisan_id: fiche, type: 'parrainage_parrain', mois_credits: 1, referral_id: 'p1' },
        { id: 'c3', artisan_id: AUTRE_PARRAIN, type: 'parrainage_filleul', mois_credits: 1, referral_id: 'p3' },
      ]
    }

    it('leur lien vers le parrainage est retiré avant la fiche ; ceux d’un autre parrainage ne bougent pas (200)', async () => {
      connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
      poserLiens(FICHE_ARTISAN)
      poserParrainages(FICHE_ARTISAN)
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(baseQr.table('credits_log').map((l) => [l.id, l.referral_id])).toEqual([['c1', null], ['c2', null], ['c3', 'p3']])
      const ordre = ordreDesEcritures()
      const detachement = ordre.indexOf('update credits_log referral_id=in.(p1,p2)')
      expect(detachement).toBeGreaterThan(-1)
      expect(detachement).toBeLessThan(ordre.indexOf(`delete profiles_artisan id=eq.${FICHE_ARTISAN}`))
      expect(baseQr.ecrituresDe('credits_log')).toEqual([expect.objectContaining({ op: 'update', valeurs: { referral_id: null } })])
      // Seuls les parrainages de la fiche sont lus : ceux où elle est filleule (son journal, le crédit de son parrain),
      // puis ceux qu'elle a faits.
      expect(baseQr.etat.lectures.filter((l) => l.table === 'referrals')).toEqual([
        { table: 'referrals', colonnes: 'id', filtres: [`filleul_id=eq.${FICHE_ARTISAN}`] },
        { table: 'referrals', colonnes: 'id', filtres: [`filleul_id=eq.${FICHE_ARTISAN}`] },
        { table: 'referrals', colonnes: 'id', filtres: [`parrain_id=eq.${FICHE_ARTISAN}`] },
      ])
    })

    // La lecture des parrainages faits par la fiche est la quatrième requête sur referrals de la phase 3 (après les deux
    // lectures et la mise à jour du parrainage par lequel elle s'est inscrite) ; la mise à jour des crédits, la première
    // sur credits_log (la fiche n'est filleule d'aucun parrainage ici : rien à réécrire dans le crédit d'un parrain).
    it.each([
      ['lecture des parrainages', 'referrals', 4],
      ['mise à jour des crédits', 'credits_log', 1],
    ])('%s en échec : 207, credits_log.referral_id signalée au support', async (_cas, table, rang) => {
      connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
      poserParrainages(FICHE_ARTISAN)
      authQr.avant.deleteUser = () => echecALaRequete(table, rang)
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(contexteAlerte()?.tables).toEqual(['credits_log.referral_id'])
      expect(texteSignale()).toContain('Tables à vider pour ce compte : credits_log.referral_id')
    })

    it('aucun parrainage, ou table absente : rien à détacher, aucune écriture sur les crédits (200)', async () => {
      connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
      expect((await supprimer()).status).toBe(200)
      expect(baseQr.ecrituresDe('credits_log')).toEqual([])
      connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
      baseQr.etat.codeTableAbsente = 'PGRST205'
      baseQr.etat.tablesAbsentes = ['referrals']
      expect((await supprimer()).status).toBe(200)
      // Chaque requête sur referrals (lectures et mise à jour) a trouvé la table absente.
      expect(baseQr.etat.tablesAbsentesLues.length).toBeGreaterThanOrEqual(1)
      expect(new Set(baseQr.etat.tablesAbsentesLues)).toEqual(new Set(['referrals']))
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })
  })

  // Décision de Frédéric du 28/11/2026 (journal anti-fraude du parrainage : effacer). Le parrainage par lequel la fiche
  // s'est inscrite (referrals.filleul_id, en set null) appartient au parrain et lui reste ; ce qu'il a noté de
  // l'inscription de la fiche (adresses IP, dates du clic et de l'inscription, identifiants de paiement), son journal
  // anti-fraude (écrit au nom du parrain : clic avec adresse IP et navigateur) et la fiche nommée dans le crédit du
  // parrain sont effacés, avant la fiche : ensuite, plus rien ne relierait ces lignes à elle.
  describe('parrainage par lequel la fiche s’est inscrite : effacé de ce qui la concerne, avant elle', () => {
    const PARRAIN = '0b000000-0000-4000-8000-0000000000f4'
    const TRACES = {
      ip_clic: '192.0.2.1', ip_inscription: '192.0.2.2', date_clic: '2026-11-01T10:00:00Z', date_inscription: '2026-11-01T10:05:00Z',
      stripe_customer_id_filleul: 'cus_exemple', stripe_payment_method_filleul: 'pm_exemple',
    }
    const VIDES = Object.fromEntries(Object.keys(TRACES).map((c) => [c, null]))

    /** Le parrainage reçu par la fiche, et un autre du même parrain (vers une autre fiche), avec leur journal et leurs crédits. */
    function poserParrainageRecu(fiche: string): void {
      const t = baseQr.etat.tables
      t.referrals = [
        { id: 'q1', parrain_id: PARRAIN, filleul_id: fiche, statut: 'recompense_distribuee', mois_offerts_parrain: 1, risk_score: 0, ...TRACES },
        { id: 'q2', parrain_id: PARRAIN, filleul_id: FICHE_AUTRE, statut: 'inscrit', mois_offerts_parrain: 1, risk_score: 0, ...TRACES },
      ]
      t.referral_risk_log = [
        { id: 'j1', referral_id: 'q1', artisan_id: PARRAIN, type_evenement: 'clic', ip: '192.0.2.1', detail: '{"user_agent":"Navigateur exemple"}' },
        { id: 'j2', referral_id: 'q1', artisan_id: PARRAIN, type_evenement: 'recompense_distribuee', ip: null },
        { id: 'j3', referral_id: 'q2', artisan_id: PARRAIN, type_evenement: 'clic', ip: '192.0.2.9' },
      ]
      t.credits_log = [
        { id: 'k1', artisan_id: PARRAIN, type: 'parrainage_parrain', mois_credits: 1, referral_id: 'q1', description: `Parrainage validé — filleul ${fiche}` },
        { id: 'k3', artisan_id: PARRAIN, type: 'parrainage_parrain', mois_credits: 1, referral_id: 'q2', description: `Parrainage validé — filleul ${FICHE_AUTRE}` },
      ]
      t.profiles_artisan.push({ id: PARRAIN, user_id: '0b000000-0000-4000-8000-000000000004', company_name: 'Parrain Exemple' })
    }

    it.each([
      ['artisan', ARTISAN, FICHE_ARTISAN],
      ['société BTP', SOCIETE, FICHE],
    ] as const)('%s : traces de son inscription vidées, journal effacé, crédit du parrain sans sa fiche ; le parrainage reste au parrain, l’autre ne bouge pas (200)', async (_cas, compte, fiche) => {
      connecterAvecFiche(compte, fiche)
      poserParrainageRecu(fiche)
      const res = await supprimer()
      expect(res.status).toBe(200)
      expect(baseQr.table('referrals')).toEqual([
        expect.objectContaining({ id: 'q1', parrain_id: PARRAIN, statut: 'recompense_distribuee', mois_offerts_parrain: 1, ...VIDES }),
        expect.objectContaining({ id: 'q2', ...TRACES }),
      ])
      expect(baseQr.table('referral_risk_log').map((l) => l.id)).toEqual(['j3'])
      expect(baseQr.table('credits_log').map((l) => [l.id, l.description])).toEqual([
        ['k1', 'Parrainage validé'], ['k3', `Parrainage validé — filleul ${FICHE_AUTRE}`],
      ])
      // Chacune AVANT l'effacement de la fiche (après lui, filleul_id est vide en production : set null).
      const ordre = ordreDesEcritures()
      const effacementFiche = ordre.indexOf(`delete profiles_artisan id=eq.${fiche}`)
      expect(effacementFiche).toBeGreaterThan(-1)
      for (const ecriture of ['delete referral_risk_log referral_id=in.(q1)', `update referrals filleul_id=eq.${fiche}`, 'update credits_log referral_id=in.(q1)']) {
        const rang = ordre.indexOf(ecriture)
        expect(rang, ecriture).toBeGreaterThan(-1)
        expect(rang, ecriture).toBeLessThan(effacementFiche)
      }
      expect(baseQr.ecrituresDe('referrals')).toEqual([expect.objectContaining({ op: 'update', valeurs: VIDES, filtres: [`filleul_id=eq.${fiche}`] })])
      expect(simulQr.logger.error).not.toHaveBeenCalled()
    })

    // Une écriture en échec : la fiche est gardée, dépubliée ; l'effacer viderait filleul_id (set null), et plus rien ne
    // relierait le parrainage à elle. Le support reprend la requête 3 avec la fiche de l'e-mail.
    it.each([
      ['journal du parrainage', 'referral_risk_log', 2, 'referral_risk_log.referral_id'],
      ['traces de son inscription', 'referrals', 2, 'referrals.filleul_id'],
      ['crédit du parrain', 'credits_log', 1, 'credits_log.description'],
    ])('%s en échec : 207, la fiche est gardée (dépubliée), %s signalée au support', async (_cas, table, rang, signalee) => {
      connecterAvecFiche(SOCIETE, FICHE)
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { active: true })
      poserParrainageRecu(FICHE)
      authQr.avant.deleteUser = () => echecALaRequete(table, rang)
      const res = await supprimer()
      expect(res.status).toBe(207)
      expect(contexteAlerte()?.tables).toEqual([signalee])
      expect(texteSignale()).toContain(`Tables à vider pour ce compte : ${signalee}`)
      expect(baseQr.table('profiles_artisan').find((l) => l.id === FICHE)).toEqual(expect.objectContaining({ active: false }))
      expect(ordreDesEcritures()).not.toContain(`delete profiles_artisan id=eq.${FICHE}`)
    })
  })
})

// ── Point 6 de la quatrième passe : la fiche dépubliée en tête de la phase 3 ──
// Une fois la migration 20261128b appliquée, la suppression du compte laisse la fiche, user_id vide ; une fiche active
// sans compte s'affiche dans la recherche comme une fiche d'annuaire, avec son téléphone. La route la dépublie (active à
// false) aussitôt le compte supprimé, avant toute autre écriture : une phase 3 interrompue ne la laisse pas publique. Les
// pages publiques ne lisent qu'une fiche active (recherche, fiche, sitemap, artisans à proximité, simulateur).
describe('fiche dépubliée en tête de la phase 3 (active à false), avant toute autre écriture', () => {
  it('artisan : la première écriture après la suppression du compte dépublie sa fiche, puis la fiche est effacée (200)', async () => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    Object.assign(baseQr.etat.tables.profiles_artisan[0], { active: true, phone: '0000000000' })
    let ecrituresAvantLeCompte = -1
    authQr.avant.deleteUser = () => { ecrituresAvantLeCompte = baseQr.etat.ecritures.length }
    const res = await supprimer()
    expect(res.status).toBe(200)
    // La seule écriture avant la suppression du compte : le journal d'audit. Juste après : la dépublication.
    expect(baseQr.etat.ecritures.slice(0, ecrituresAvantLeCompte).map((e) => `${e.op} ${e.table}`)).toEqual(['insert audit_logs'])
    expect(baseQr.etat.ecritures[ecrituresAvantLeCompte]).toEqual({ table: 'profiles_artisan', op: 'update', valeurs: { active: false }, filtres: [`id=eq.${FICHE_ARTISAN}`] })
    expect(baseQr.table('profiles_artisan')).toEqual([])
  })

  it('phase 3 arrêtée avant d’effacer la fiche (effacement refusé) : 207, la fiche reste dépubliée, le support est prévenu', async () => {
    connecterAvecFiche(SOCIETE, FICHE)
    Object.assign(baseQr.etat.tables.profiles_artisan[0], { active: true, phone: '0000000000' })
    // Troisième requête sur la fiche après la suppression du compte : son effacement (après la dépublication et les filleuls).
    authQr.avant.deleteUser = () => echecALaRequete('profiles_artisan', 3)
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(baseQr.table('profiles_artisan')).toEqual([expect.objectContaining({ id: FICHE, active: false })])
    expect(contexteAlerte()).toMatchObject({ compte: SOCIETE.id, fiche: FICHE, tables: ['profiles_artisan'] })
    expect(signalements()).toHaveLength(1)
  })

  it('dépublication en échec : 207, profiles_artisan.active signalée au support ; la suite de la phase 3 a lieu', async () => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles.profiles_artisan = { code: 'XX000', message: 'panne' } }
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(contexteAlerte()?.tables).toEqual(['profiles_artisan.active'])
    expect(texteSignale()).toContain('Tables à vider pour ce compte : profiles_artisan.active')
    expect(baseQr.table('profiles_artisan')).toEqual([])
  })

  it.each([
    ['particulier, sans fiche', () => {
      A.connecterQr(CLIENT)
      authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: {} }]
      baseQr.etat.tables.profiles_artisan = [{ id: FICHE_AUTRE, user_id: AUTRE_ARTISAN, active: true }]
    }],
    ['salarié d’une société, sans fiche à lui (règle n° 1)', () => {
      connecterSalarie()
      baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE.id, active: true }]
    }],
  ])('%s : aucune fiche dépubliée, celle d’un autre ou de la société reste publique (200)', async (_cas, preparer) => {
    preparer()
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.ecrituresDe('profiles_artisan')).toEqual([])
    expect(baseQr.table('profiles_artisan')).toEqual([expect.objectContaining({ active: true })])
  })
})

describe('fin de la suppression confiée à after() (ctx.waitUntil du Worker) et attendue par la réponse', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
  })

  it('artisan : la promesse est confiée à after() juste après la suppression du compte, avant la phase 3 ; la réponse est celle de cette promesse (200)', async () => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    fichiersArtisan()
    const alAppel: Array<{ comptesSupprimes: number; suppressions: number; effacements: number }> = []
    afterSimule.aLAppel = () => alAppel.push({ comptesSupprimes: appelsSuppressionCompte().length, suppressions: suppressions().length, effacements: effacements().length })
    const res = await supprimer()
    expect(res.status).toBe(200)
    // Confiée une fois, compte déjà supprimé, aucune ligne ni aucun fichier encore effacé : avant d'être attendue.
    expect(alAppel).toEqual([{ comptesSupprimes: 1, suppressions: 0, effacements: 0 }])
    expect(afterSimule.taches).toHaveLength(1)
    const [tache] = afterSimule.taches as Array<Promise<{ statut: number; corps: Record<string, unknown> }>>
    expect(typeof tache.then).toBe('function')
    const fin = await tache
    expect(fin.statut).toBe(200)
    expect(await res.json()).toEqual(fin.corps)
    // Début de la phase 3 au journal, avec les identifiants complets (une coupure s'y voit).
    expect(simulQr.logger.info).toHaveBeenCalledWith('Compte supprimé : effacement de ses données et de ses fichiers commencé', {
      userId: ARTISAN.id.substring(0, 8), compte: ARTISAN.id, fiche: FICHE_ARTISAN,
    })
  })

  it('salarié d’une société, lot refusé (207) : la même promesse porte l’e-mail au support, envoyé avant la réponse', async () => {
    connecterSalarie()
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE.id }]
    poser({ [AD]: [`wallet/${SOUS_COMPTE}/carte_btp/carte.pdf`] })
    stockageQr.echecs.push({ op: 'remove', seau: AD })
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(afterSimule.taches).toHaveLength(1)
    expect(await (afterSimule.taches[0] as Promise<{ statut: number }>)).toMatchObject({ statut: 207 })
    expect(signalements()).toHaveLength(1)
    expect(simulQr.logger.info).toHaveBeenCalledWith('Compte supprimé : effacement de ses données et de ses fichiers commencé', {
      userId: SOUS_COMPTE.substring(0, 8), compte: SOUS_COMPTE, fiche: null, societe: SOCIETE.id,
    })
  })

  it.each([200, 207])('after() qui lève (hors d’une requête de Next) : la réponse reste %i, la suppression va à son terme', async (statut) => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    fichiersArtisan()
    // 207 : un lot refusé par le stockage, que la route signale au support.
    if (statut === 207) stockageQr.echecs.push({ op: 'remove', seau: AP })
    afterSimule.lever = true
    const res = await supprimer()
    expect(res.status).toBe(statut)
    expect(baseQr.table('profiles_artisan')).toEqual([])
    expect(signalements()).toHaveLength(statut === 207 ? 1 : 0)
    expect(simulQr.logger.warn).toHaveBeenCalledWith('after() indisponible : la fin de la suppression tourne dans la requête seule', {
      message: '`after` was called outside a request scope.',
    })
  })
})

describe('suppression du compte sans réponse : le compte est relu avant de conclure', () => {
  const MESSAGE_NON_CONFIRMEE = 'Nous n’avons pas pu confirmer la suppression de votre compte : elle a peut-être abouti. Contactez le support, qui vérifie et termine la suppression si besoin.'
  const appelsRelecture = () => authQr.appels.filter((a) => a.methode === 'getUserById')

  /**
   * deleteUser coupé : la base exécute (ou non) la suppression, mais sa réponse n'arrive pas : erreur sans statut HTTP
   * (AuthRetryableFetchError, statut 0, comme une coupure réseau dans @supabase/auth-js) ou exception.
   */
  function couperSuppression(executee: boolean, forme: 'sans-statut' | 'exception'): void {
    const espion = vi.spyOn(clientInvitationQr.auth.admin, 'deleteUser').mockImplementation(async (id: string) => {
      authQr.appels.push({ methode: 'deleteUser', args: [id] })
      if (executee) authQr.comptes = authQr.comptes.filter((c) => c.id !== id)
      if (forme === 'exception') throw new TypeError('fetch failed')
      return { data: null, error: new AuthRetryableFetchError('fetch failed', 0) }
    })
    onTestFinished(() => espion.mockRestore())
  }

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
  })

  it.each(['sans-statut', 'exception'] as const)('%s, compte disparu à la relecture : la suppression se poursuit, fiche et fichiers effacés (200)', async (forme) => {
    const { autres } = fichiersArtisan()
    couperSuppression(true, forme)
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(appelsRelecture()).toEqual([{ methode: 'getUserById', args: [ARTISAN.id] }])
    expect(baseQr.table('profiles_artisan')).toEqual([])
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, autres))
    expect(simulQr.logger.info).toHaveBeenCalledWith('Compte supprimé : effacement de ses données et de ses fichiers commencé', {
      userId: ARTISAN.id.substring(0, 8), compte: ARTISAN.id, fiche: FICHE_ARTISAN, suppressionRelue: true,
    })
  })

  it('sans statut, compte disparu, lot refusé : 207 et e-mail au support, comme une suppression qui a répondu', async () => {
    fichiersArtisan()
    stockageQr.echecs.push({ op: 'remove', seau: AP })
    couperSuppression(true, 'sans-statut')
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(signalements()).toHaveLength(1)
    expect(texteSignale()).toContain('le compte est supprimé')
  })

  it('sans statut, compte présent à la relecture : 500 suppression_impossible, rien n’est effacé, aucun e-mail', async () => {
    const { siens, autres } = fichiersArtisan()
    couperSuppression(false, 'sans-statut')
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: MESSAGE_IMPOSSIBLE, code: 'suppression_impossible' })
    expect(appelsRelecture()).toHaveLength(1)
    expect(suppressions()).toEqual([])
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
    expect(signalements()).toEqual([])
  })

  it('exception, compte présent à la relecture : 500 (erreur inattendue), rien n’est effacé, aucun e-mail', async () => {
    fichiersArtisan()
    couperSuppression(false, 'exception')
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Erreur serveur' })
    expect(appelsRelecture()).toHaveLength(1)
    expect(suppressions()).toEqual([])
    expect(effacements()).toEqual([])
    expect(signalements()).toEqual([])
  })

  it.each([
    ['sans statut, relecture refusée', 'sans-statut', () => { authQr.echecs.getUserById = 'fetch failed' }],
    ['exception, relecture qui lève', 'exception', () => {
      const espion = vi.spyOn(clientInvitationQr.auth.admin, 'getUserById').mockRejectedValue(new TypeError('fetch failed'))
      onTestFinished(() => espion.mockRestore())
    }],
  ] as const)('%s : 500 suppression_non_confirmee, e-mail au support, rien d’autre effacé, message qui ne dit pas « aucune donnée n’a été effacée »', async (_cas, forme, relecture) => {
    const { siens, autres } = fichiersArtisan()
    couperSuppression(true, forme)
    relecture()
    const envoi = await envoiLent()
    const res = await supprimer()
    expect(res.status).toBe(500)
    const corps = await res.json()
    expect(corps).toEqual({ error: MESSAGE_NON_CONFIRMEE, code: 'suppression_non_confirmee' })
    expect(corps.error).not.toMatch(/aucune donnée/)
    // Le support est prévenu avant la réponse (le compte a pu être supprimé), par une promesse confiée à after().
    expect(envoi.fini).toBe(true)
    expect(afterSimule.taches).toHaveLength(1)
    expect(signalements()).toHaveLength(1)
    for (const attendu of [`Compte : ${ARTISAN.id}`, `Fiche : ${FICHE_ARTISAN}`, 'Suppression de compte RGPD non confirmée', 'vérifier d’abord si le compte existe encore']) {
      expect(texteSignale(), attendu).toContain(attendu)
    }
    expect(texteSignale()).not.toContain('le compte est supprimé')
    // Ni la phase 3 ni la phase 4 : la fiche et les fichiers restent.
    expect(suppressions()).toEqual([])
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
    expect(simulQr.logger.error).toHaveBeenCalledWith('Suppression du compte non confirmée : ni sa réponse ni sa relecture ne sont arrivées',
      { userId: ARTISAN.id.substring(0, 8), compte: ARTISAN.id, fiche: FICHE_ARTISAN }, expect.any(Error))
  })

  it('refus de la base (erreur avec un statut) : 500 suppression_impossible, sans relecture du compte', async () => {
    authQr.echecs.deleteUser = 'Database error deleting user'
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect((await res.json()).code).toBe('suppression_impossible')
    expect(appelsRelecture()).toEqual([])
    expect(signalements()).toEqual([])
  })

  // Relecture adverse du 28/11/2026 (reprise de la quatrième passe) : @supabase/auth-js rend une réponse 502, 503 ou 504
  // de la passerelle en AuthRetryableFetchError AVEC son statut (lib/fetch.js, NETWORK_ERROR_CODES) ; elle ne dit pas si
  // la base a exécuté la suppression. Elle est relue comme une coupure, jamais tenue pour un refus.
  /** deleteUser répond par la passerelle en échec ; `executee` : la base a supprimé le compte quand même. */
  function passerelleEnEchec(statut: number, executee: boolean, classe: 'retryable' | 'objet'): void {
    const espion = vi.spyOn(clientInvitationQr.auth.admin, 'deleteUser').mockImplementation(async (id: string) => {
      authQr.appels.push({ methode: 'deleteUser', args: [id] })
      if (executee) authQr.comptes = authQr.comptes.filter((c) => c.id !== id)
      const error = classe === 'retryable' ? new AuthRetryableFetchError('Bad Gateway', statut) : { name: 'AuthApiError', message: 'Service Unavailable', status: statut }
      return { data: null, error } as unknown as Awaited<ReturnType<typeof clientInvitationQr.auth.admin.deleteUser>>
    })
    onTestFinished(() => espion.mockRestore())
  }

  it.each([
    [502, 'retryable'], [503, 'retryable'], [504, 'retryable'], [504, 'objet'],
  ] as const)('passerelle en échec (%i, %s), compte disparu à la relecture : la suppression se poursuit, fiche et fichiers effacés (200)', async (statut, classe) => {
    const { autres } = fichiersArtisan()
    passerelleEnEchec(statut, true, classe)
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(appelsRelecture()).toEqual([{ methode: 'getUserById', args: [ARTISAN.id] }])
    expect(baseQr.table('profiles_artisan')).toEqual([])
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, autres))
  })

  it.each([
    [504, 'retryable'], [503, 'objet'],
  ] as const)('passerelle en échec (%i, %s), compte présent à la relecture : 500 suppression_impossible, rien n’est effacé, aucun e-mail', async (statut, classe) => {
    const { siens, autres } = fichiersArtisan()
    passerelleEnEchec(statut, false, classe)
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: MESSAGE_IMPOSSIBLE, code: 'suppression_impossible' })
    expect(appelsRelecture()).toHaveLength(1)
    expect(suppressions()).toEqual([])
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
    expect(signalements()).toEqual([])
  })

  // Relecture adverse du 28/11/2026 (reprise) : seule la réponse « compte introuvable » de l'auth (404, code
  // user_not_found que GoTrue renvoie, ou son message) vaut compte disparu. Un autre 404 (route inconnue de la passerelle)
  // ou une relecture qui rend un autre compte laisse le doute : rien n'est effacé, le support est prévenu.
  function relireAvec(reponse: { data: { user: { id: string } | null }; error: { status: number; message: string; code?: string } | null }): void {
    const espion = vi.spyOn(clientInvitationQr.auth.admin, 'getUserById').mockImplementation(async (id: string) => {
      authQr.appels.push({ methode: 'getUserById', args: [id] })
      return reponse as unknown as Awaited<ReturnType<typeof clientInvitationQr.auth.admin.getUserById>>
    })
    onTestFinished(() => espion.mockRestore())
  }

  it.each([
    ['404 d’une autre origine', { data: { user: null }, error: { status: 404, message: 'no Route matched with those values' } }],
    ['relecture qui rend un autre compte', { data: { user: { id: AUTRE_ARTISAN } }, error: null }],
  ] as const)('%s : 500 suppression_non_confirmee, rien d’autre effacé, e-mail au support', async (_cas, reponse) => {
    const { siens, autres } = fichiersArtisan()
    couperSuppression(true, 'sans-statut')
    relireAvec(reponse)
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: MESSAGE_NON_CONFIRMEE, code: 'suppression_non_confirmee' })
    expect(appelsRelecture()).toHaveLength(1)
    expect(suppressions()).toEqual([])
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
    expect(signalements()).toHaveLength(1)
  })

  // Relecture adverse du 28/11/2026, cinquième passe : une suppression non confirmée laissait la fiche active, téléphone
  // compris, jusqu'à l'intervention du support ; l'e-mail ne le disait pas. La route la dépublie dès la demande, AVANT
  // l'e-mail, qui le dit ; un échec de la dépublication y est dit, avec la requête qui la dépublie.
  it('relecture impossible, compte présent : la fiche est dépubliée dès la demande, avant l’e-mail, qui le dit ; rien n’est effacé', async () => {
    const { siens, autres } = fichiersArtisan()
    Object.assign(baseQr.etat.tables.profiles_artisan[0], { active: true, phone: '0000000000' })
    couperSuppression(false, 'sans-statut')
    authQr.echecs.getUserById = 'fetch failed'
    const { sendEmail } = await import('@/lib/email')
    const auMomentDeLEnvoi: unknown[] = []
    vi.mocked(sendEmail).mockImplementationOnce(async (message) => {
      auMomentDeLEnvoi.push(baseQr.table('profiles_artisan')[0]?.active)
      simulQr.emailsSimples.push(message as MessageTexte)
      return { success: true, id: 'mail-exemple' }
    })
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect((await res.json()).code).toBe('suppression_non_confirmee')
    expect(auMomentDeLEnvoi).toEqual([false])
    expect(baseQr.ecrituresDe('profiles_artisan')).toEqual([
      expect.objectContaining({ op: 'update', valeurs: { active: false }, filtres: [`id=eq.${FICHE_ARTISAN}`] }),
    ])
    expect(baseQr.table('profiles_artisan')).toEqual([expect.objectContaining({ id: FICHE_ARTISAN, active: false, phone: '0000000000' })])
    expect(suppressions()).toEqual([])
    for (const seau of [PP, AD, AP]) expect(objetsQr(seau), seau).toEqual(attendus(seau, siens, autres))
    expect(texteSignale()).toContain('Fiche dépubliée dès la demande (active à false)')
    expect(texteSignale()).not.toContain('Fiche encore publique')
  })

  it('relecture impossible, dépublication en échec : la fiche reste, l’e-mail dit qu’elle est encore publique et comment la dépublier', async () => {
    fichiersArtisan()
    Object.assign(baseQr.etat.tables.profiles_artisan[0], { active: true })
    couperSuppression(false, 'sans-statut')
    // La relecture lève ; la requête suivante sur la fiche (sa dépublication) échoue.
    const espion = vi.spyOn(clientInvitationQr.auth.admin, 'getUserById').mockImplementation(async (id: string) => {
      authQr.appels.push({ methode: 'getUserById', args: [id] })
      baseQr.etat.erreursPonctuelles.profiles_artisan = { code: 'XX000', message: 'panne' }
      throw new TypeError('fetch failed')
    })
    onTestFinished(() => espion.mockRestore())
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect((await res.json()).code).toBe('suppression_non_confirmee')
    expect(baseQr.table('profiles_artisan')).toEqual([expect.objectContaining({ id: FICHE_ARTISAN, active: true })])
    expect(signalements()).toHaveLength(1)
    expect(texteSignale().split('\n')).toContain(`Fiche encore publique : sa dépublication (active à false) a échoué ; si le compte existe encore, elle reste visible dans la recherche. La dépublier sans attendre (éditeur SQL, écriture) : update public.profiles_artisan set active = false where id = '${FICHE_ARTISAN}';`)
  })

  // Contrôle final du 28/11/2026 : la route attendait la dépublication AVANT de lancer l'e-mail et de le confier à after().
  // Sur un Worker, une appli fermée pendant cette écriture annulait tout ce qui n'était pas confié à waitUntil : l'e-mail
  // était perdu. La dépublication et l'e-mail tournent maintenant dans une seule promesse, confiée à after() dès son
  // lancement.
  it('relecture impossible : la tâche est confiée à after() avant que la dépublication ne réponde ; l’e-mail part une fois qu’elle a répondu', async () => {
    fichiersArtisan()
    Object.assign(baseQr.etat.tables.profiles_artisan[0], { active: true })
    couperSuppression(false, 'sans-statut')
    authQr.echecs.getUserById = 'fetch failed'
    // Après la tentative de suppression du compte, la dépublication de la fiche reste sans réponse jusqu'à liberer().
    let retenue = false
    let liberer: () => void = () => {}
    const from = clientInvitationQr.from
    const espion = vi.spyOn(clientInvitationQr, 'from').mockImplementation((nom: string) => {
      if (nom !== 'profiles_artisan' || appelsSuppressionCompte().length === 0) return from(nom)
      const vraie = from(nom) as unknown as { update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => PromiseLike<unknown> } }
      return {
        update: (valeurs: Record<string, unknown>) => ({
          eq: (colonne: string, valeur: string) => new Promise((resoudre) => {
            retenue = true
            liberer = () => { resoudre(vraie.update(valeurs).eq(colonne, valeur)) }
          }),
        }),
      } as never
    })
    onTestFinished(() => espion.mockRestore())
    const reponse = supprimer()
    await vi.waitFor(() => { expect(retenue).toBe(true) })
    // Dépublication en attente : la tâche est déjà confiée à after(), l'e-mail n'est pas encore parti.
    expect(afterSimule.taches).toHaveLength(1)
    expect(signalements()).toEqual([])
    liberer()
    const res = await reponse
    expect(res.status).toBe(500)
    expect((await res.json()).code).toBe('suppression_non_confirmee')
    expect(signalements()).toHaveLength(1)
    expect(texteSignale()).toContain('Fiche dépubliée dès la demande (active à false)')
    expect(baseQr.table('profiles_artisan')).toEqual([expect.objectContaining({ id: FICHE_ARTISAN, active: false })])
  })

  it('relecture « compte introuvable » par son code (user_not_found), quel que soit son message : la suppression se poursuit (200)', async () => {
    fichiersArtisan()
    couperSuppression(true, 'sans-statut')
    relireAvec({ data: { user: null }, error: { status: 404, code: 'user_not_found', message: 'Not Found' } })
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.table('profiles_artisan')).toEqual([])
  })

  // Relecture adverse du 28/11/2026 (reprise) : l'e-mail d'une suppression non confirmée ne portait pas le relevé des
  // fichiers. Si le compte est en fait supprimé, ses métadonnées (et, par cascade, sa fiche) ont disparu avec lui : un
  // fichier rangé hors de ses dossiers, que seules elles désignaient, n'était plus retrouvable par la procédure.
  it.each([
    ['particulier, ancienne photo de profil désignée par user_metadata', 'particulier'],
    ['artisan, ancien logo désigné par sa fiche', 'artisan'],
  ] as const)('%s : l’e-mail donne le fichier à vérifier, et toutes les tables de la requête 3 à vider', async (_cas, cote) => {
    const photo = 'clients/1771000000000_abc123.jpg'
    const logo = 'logos/1764000000001_ffffffff.png'
    if (cote === 'particulier') {
      const userMetadata = { profile_photo_url: urlPublique(PP, photo) }
      simulQr.user = { ...CLIENT, user_metadata: userMetadata } as typeof simulQr.user
      authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: { ...userMetadata } }]
      baseQr.etat.tables.profiles_artisan = []
      poser({ [PP]: [photo] })
    } else {
      Object.assign(baseQr.etat.tables.profiles_artisan[0], { logo_url: urlPublique(PP, logo) })
      poser({ [PP]: [logo] })
    }
    couperSuppression(true, 'sans-statut')
    authQr.echecs.getUserById = 'fetch failed'
    const res = await supprimer()
    expect(res.status).toBe(500)
    expect((await res.json()).code).toBe('suppression_non_confirmee')
    // La base a bien supprimé le compte : plus aucune métadonnée ne désigne le fichier.
    expect(authQr.comptes).toEqual([])
    const attendu = cote === 'particulier' ? `- ${PP}/${photo} (user_metadata.profile_photo_url)` : `- ${PP}/${logo} (logo_url)`
    expect(texteSignale().split('\n')).toContain(attendu)
    expect(texteSignale()).toContain('Tables à vider pour ce compte : toutes celles de la requête 3, si le compte n’existe plus')
    expect(texteSignale()).not.toContain('Tables à vider pour ce compte : aucune')
    // Rien n'a été effacé du stockage.
    expect(effacements()).toEqual([])
  })
})

// ── Relevé de la production du 28/11/2026 : disponibilités et notifications (relecture adverse, reprise) ──
// availability.artisan_id désigne la fiche (en cascade), artisan_notifications.artisan_id le compte (en cascade) ; la
// route effaçait availability_services, que le code n'écrit jamais (clé du stockage du navigateur), et les notifications
// par la fiche. En ligne, les cascades les rattrapaient ; au cas B de la procédure, où ni le compte ni la fiche ne sont
// supprimés, la requête 3 (identique à la phase 3) les laissait.
describe('disponibilités par la fiche, notifications par le compte (artisan et société BTP)', () => {
  it.each([
    ['artisan', ARTISAN, FICHE_ARTISAN],
    ['société BTP', SOCIETE, FICHE],
  ] as const)('%s : ses disponibilités et ses notifications sont effacées, celles des autres restent (200)', async (_cas, compte, fiche) => {
    connecterAvecFiche(compte, fiche)
    const t = baseQr.etat.tables
    t.availability = [{ id: 'dispo1', artisan_id: fiche, day_of_week: 1 }, { id: 'dispo2', artisan_id: FICHE_AUTRE, day_of_week: 1 }]
    t.artisan_notifications = [{ id: 'n1', artisan_id: compte.id, type: 'new_booking' }, { id: 'n2', artisan_id: AUTRE_ARTISAN, type: 'new_booking' }]
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.table('availability').map((l) => l.id)).toEqual(['dispo2'])
    expect(baseQr.table('artisan_notifications').map((l) => l.id)).toEqual(['n2'])
    const ordre = ordreDesEcritures()
    expect(ordre).toContain(`delete availability artisan_id=eq.${fiche}`)
    expect(ordre).toContain(`delete artisan_notifications artisan_id=eq.${compte.id}`)
    expect(ordre.filter((e) => e.includes('availability_services') || e === `delete artisan_notifications artisan_id=eq.${fiche}`)).toEqual([])
  })
})

// ── Relecture adverse de la cinquième passe (28/11/2026) : favoris, séries fiscales du compte, journal de l'équipe ──
// - client_favorites (écrits par /api/favorites avec client_id = le compte) n'étaient ni effacés ni exportés : ils
//   survivaient au compte (la fonction 057 les effaçait) ;
// - pt_fiscal_series : /api/portugal-fiscal/series les crée avec artisan_id = le COMPTE, la route ne les effaçait que par
//   la fiche ;
// - pro_team_audit_log (migration 048, company_id sans clé) garde l'adresse e-mail et le rôle de chaque invité d'une
//   société : la page dit effacée la liste de son équipe. Le journal d'une société où un salarié a agi reste à elle.
describe('favoris, séries fiscales du compte et journal de l’équipe d’une société : effacés avec le compte', () => {
  const AUTRE_CLIENT = '0c000000-0000-4000-8000-000000000002'

  it('particulier : ses favoris sont effacés, ceux d’un autre client restent (200)', async () => {
    A.connecterQr(CLIENT)
    authQr.comptes = [{ id: CLIENT.id, email: CLIENT.email, app_metadata: { role: 'client' }, user_metadata: {} }]
    baseQr.etat.tables.profiles_artisan = []
    baseQr.etat.tables.client_favorites = [
      { id: 'fav1', client_id: CLIENT.id, artisan_id: FICHE_AUTRE }, { id: 'fav2', client_id: AUTRE_CLIENT, artisan_id: FICHE_AUTRE },
    ]
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.table('client_favorites').map((l) => l.id)).toEqual(['fav2'])
    expect(ordreDesEcritures()).toContain(`delete client_favorites client_id=eq.${CLIENT.id}`)
  })

  it('artisan : les séries fiscales portugaises de son compte et de sa fiche sont effacées, celles d’un autre restent (200)', async () => {
    connecterAvecFiche(ARTISAN, FICHE_ARTISAN)
    baseQr.etat.tables.pt_fiscal_series = [
      { id: 's1', artisan_id: ARTISAN.id, series_prefix: 'VTF', doc_type: 'FT' },
      { id: 's2', artisan_id: FICHE_ARTISAN, series_prefix: 'VTF', doc_type: 'OR' },
      { id: 's3', artisan_id: AUTRE_ARTISAN, series_prefix: 'VTF', doc_type: 'FT' },
    ]
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.table('pt_fiscal_series').map((l) => l.id)).toEqual(['s3'])
    const ordre = ordreDesEcritures()
    expect(ordre).toContain(`delete pt_fiscal_series artisan_id=eq.${ARTISAN.id}`)
    expect(ordre).toContain(`delete pt_fiscal_series artisan_id=eq.${FICHE_ARTISAN}`)
  })

  it('société BTP : le journal de son équipe (invitations, adresses e-mail) est effacé ; celui d’une autre société reste (200)', async () => {
    connecterAvecFiche(SOCIETE, FICHE)
    baseQr.etat.tables.pro_team_audit_log = [
      { id: 'j1', company_id: SOCIETE.id, actor_id: SOCIETE.id, action: 'invite', details: { email: 'invite@exemple.test', role: 'OUVRIER' } },
      { id: 'j2', company_id: SOCIETE.id, actor_id: SOUS_COMPTE, action: 'accept_invite', details: { role: 'OUVRIER' } },
      { id: 'j3', company_id: AUTRE_SOCIETE, actor_id: AUTRE_SOCIETE, action: 'invite', details: { email: 'autre@exemple.test', role: 'OUVRIER' } },
    ]
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.table('pro_team_audit_log').map((l) => l.id)).toEqual(['j3'])
    expect(ordreDesEcritures()).toContain(`delete pro_team_audit_log company_id=eq.${SOCIETE.id}`)
  })

  it('salarié d’une société (règle n° 1) : le journal de la société, où il a accepté son invitation, reste à elle (200)', async () => {
    connecterSalarie()
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE.id }]
    baseQr.etat.tables.pro_team_audit_log = [{ id: 'j2', company_id: SOCIETE.id, actor_id: SOUS_COMPTE, action: 'accept_invite', details: { role: 'OUVRIER' } }]
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect(baseQr.table('pro_team_audit_log').map((l) => l.id)).toEqual(['j2'])
  })

  it('tables absentes (migration non appliquée) : rien à y effacer, 200 sans alerte', async () => {
    connecterAvecFiche(SOCIETE, FICHE)
    baseQr.etat.codeTableAbsente = 'PGRST205'
    baseQr.etat.tablesAbsentes = ['client_favorites', 'pt_fiscal_series', 'pro_team_audit_log']
    const res = await supprimer()
    expect(res.status).toBe(200)
    expect([...new Set(baseQr.etat.tablesAbsentesLues)].sort()).toEqual(['client_favorites', 'pro_team_audit_log', 'pt_fiscal_series'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    expect(signalements()).toEqual([])
  })

  it.each(['client_favorites', 'pro_team_audit_log'])('effacement de %s en échec : 207, la table est signalée au support', async (table) => {
    connecterAvecFiche(SOCIETE, FICHE)
    authQr.avant.deleteUser = () => { baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: 'panne' } }
    const res = await supprimer()
    expect(res.status).toBe(207)
    expect(contexteAlerte()?.tables).toEqual([table])
    expect(texteSignale()).toContain(`Tables à vider pour ce compte : ${table}`)
  })
})

// tests/api/user-export-data.test.ts
//
// GET /api/user/export-data (RGPD art. 20, libre-service). PR 2, lot 6 (SPEC § 2.10) : pour un gestionnaire AJ
// Signalement (rôle gestionnaire_signalement, ou compte relié à une fiche), l'export ajoute une section aj_signalement :
// sa fiche (nom, e-mail, cabinet, dates), ses attributions (copropriété, origine, date) et les lignes du journal des
// 12 derniers mois où il est l'auteur ou le sujet — sans aucune donnée d'une autre personne (ni identifiant, ni nom,
// ni adresse d'un collègue ou du super admin : l'auteur d'une ligne est « vous », « collegue », « cabinet » ou
// « systeme »). L'export est journalisé (gestionnaire.exporte, acteur : lui-même). Aucun autre compte ne change, et la
// section est simplement omise tant que les migrations 20261111 / 20261112 manquent (repli journalisé une fois).
// Bureaux (migration 20261119, décision du 20/11/2026) : sa fiche porte son bureau { id, nom }, comme l'export du super
// admin (clé absente sans bureau, et tant que la migration manque : export d'avant) ; lecture du bureau en panne : 503
// au message générique, jamais un export sans son bureau. Données fictives : @exemple.test, bureau « Nord ».

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/aj-signalement-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/aj-signalement-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/aj-signalement-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/aj-signalement-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/aj-signalement-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/aj-signalement-routes')).mockLogger())

const { baseQr, simulerProductionAvant1111Qr, simulerProductionAvant1112Qr } = await import('../helpers/aj-signalement-base')
const { ADMIN_QR, contexteQr, reinitialiserSimulQr, requeteQr, simulQr } = await import('../helpers/aj-signalement-routes')
const A = await import('../helpers/aj-signalement-acces')
const { GET } = await import('@/app/api/user/export-data/route')
const { POST: CREER } = await import('@/app/api/aj-signalement/coproprietes/route')
const { PATCH: MODIFIER } = await import('@/app/api/aj-signalement/coproprietes/[id]/route')
const { reinitialiserReplisQr } = await import('@/lib/aj-signalement/serveur')
const { ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR } = await import('@/lib/aj-signalement/types')
const { COLONNES_BUREAU_QR } = await import('@/lib/aj-signalement/serveur-bureaux')
const { MESSAGE_EXPORT_INDISPONIBLE_QR } = await import('@/lib/aj-signalement/serveur-compte')
const {
  EXCEPTION_LECTURE_QR, MESSAGE_EXCEPTION_LECTURE_QR, ligneBureauQr, refuserLecturesQr, simulerProductionAvantBureauxQr,
} = await import('../helpers/aj-signalement-bureaux')

const CLIENT = { id: '0c000000-0000-4000-8000-000000000001', email: 'client@exemple.test', app_metadata: { role: 'client' } }
/**
 * Clés de l'export tel qu'il est rendu à tout compte avant la PR 2, et les favoris (relecture adverse du 28/11/2026,
 * cinquième passe : client_favorites n'était pas exporté).
 */
const CLES_EXPORT = [
  'artisan_photos', 'artisan_profile', 'bookings_as_artisan', 'bookings_as_client', 'client_profile', 'devis', 'exported_at', 'factures',
  'favorites', 'messages', 'pt_fiscal_documents', 'pt_fiscal_series', 'rgpd_article', 'services', 'subscription', 'syndic', 'user',
]
/** Fiche de G1 dans la section aj_signalement (sans bureau). */
const FICHE_G1_EXPORTEE = {
  nom: 'Marie Exemple', email: A.EMAIL_G1, cabinet: 'Cabinet Exemple', actif: true, creeLe: '2026-11-05T08:00:00+00:00',
  adresseConfirmeeLe: '2026-11-05T09:00:00+00:00', accesOuvertLe: '2026-11-06T09:00:00+00:00', desactiveLe: null,
  connexionBloqueeLe: null, effacementDemandeLe: null,
}
const NORD = 'b0000000-0000-4000-8000-0000000000a1'
/** Panne de la base (autre chose que la migration absente). */
const PANNE_LECTURE = { code: 'XX000', message: 'panne de lecture simulée' }
const trie = (v: string[]) => [...v].sort((a, b) => a.localeCompare(b))
const ilYA = (jours: number) => new Date(Date.now() - jours * 24 * 3600 * 1000).toISOString()

const exporter = async () => {
  const res = await GET(requeteQr('/api/user/export-data'))
  return { status: res.status, corps: JSON.parse(await res.text()) as Record<string, unknown> }
}
const avertissementsMigration = () => simulQr.logger.warn.mock.calls.filter((c) => /1[12]\/11\/2026/.test(String(c[0])))

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  baseQr.reinitialiser()
  A.poserJeuAccesQr()
  baseQr.etat.tables.signalements_qr_journal = [
    // Lui, auteur : changement de statut d'un signalement de sa copropriété.
    { id: 1, cabinet_id: A.CAB, acteur_id: A.U1, acteur_profil: 'gestionnaire', acteur_gestionnaire_id: A.G1, action: 'signalement.statut', copropriete_id: A.C1, gestionnaire_id: null, signalement_id: A.S1, operation_id: null, champs: ['statut'], details: { de: 'en_attente', vers: 'en_cours' }, created_at: ilYA(3) },
    // Lui, sujet : attribution par le super admin.
    { id: 2, cabinet_id: A.CAB, acteur_id: ADMIN_QR.id, acteur_profil: 'super_admin', acteur_gestionnaire_id: null, action: 'attribution.ajoutee', copropriete_id: A.C1, gestionnaire_id: A.G1, signalement_id: null, operation_id: null, champs: [], details: {}, created_at: ilYA(5) },
    // Un collègue l'a cité (sujet) : l'auteur reste anonyme.
    { id: 3, cabinet_id: A.CAB, acteur_id: A.U2, acteur_profil: 'gestionnaire', acteur_gestionnaire_id: A.G2, action: 'attribution.retiree', copropriete_id: A.C2, gestionnaire_id: A.G1, signalement_id: null, operation_id: null, champs: [], details: {}, created_at: ilYA(4) },
    // Un collègue seul : jamais exporté.
    { id: 4, cabinet_id: A.CAB, acteur_id: A.U2, acteur_profil: 'gestionnaire', acteur_gestionnaire_id: A.G2, action: 'copropriete.modifiee', copropriete_id: A.C2, gestionnaire_id: A.G2, signalement_id: null, operation_id: null, champs: ['ville'], details: {}, created_at: ilYA(2) },
    // Plus de 12 mois : hors export.
    { id: 5, cabinet_id: A.CAB, acteur_id: A.U1, acteur_profil: 'gestionnaire', acteur_gestionnaire_id: A.G1, action: 'copropriete.modifiee', copropriete_id: A.C1, gestionnaire_id: null, signalement_id: null, operation_id: null, champs: ['nom'], details: {}, created_at: ilYA(400) },
  ]
})

describe('compte d’un gestionnaire : section aj_signalement', () => {
  beforeEach(() => A.connecterQr(A.COMPTE_G1))

  it('fiche, attributions et journal (12 mois, auteur ou sujet), sans donnée d’une autre personne', async () => {
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(trie(Object.keys(corps))).toEqual(trie([...CLES_EXPORT, 'aj_signalement']))
    const section = corps.aj_signalement as Record<string, unknown>
    expect(section.fiche).toEqual(FICHE_G1_EXPORTEE)
    expect(section.attributions).toEqual([{ copropriete: 'Résidence Une', origine: 'super_admin', depuis: '2026-11-05T09:00:00+00:00' }])
    const lignes = section.journal as Array<Record<string, unknown>>
    expect(lignes.map((l) => [l.action, l.auteur, l.copropriete])).toEqual([
      ['attribution.ajoutee', 'cabinet', 'Résidence Une'],
      ['attribution.retiree', 'collegue', 'Résidence Deux'],
      ['signalement.statut', 'vous', 'Résidence Une'],
    ])
    expect(lignes[2]).toEqual({ date: expect.any(String), action: 'signalement.statut', auteur: 'vous', copropriete: 'Résidence Une', champs: ['statut'] })
    const texte = JSON.stringify(section)
    for (const autre of [A.U2, A.G2, A.EMAIL_G2, 'Paul', ADMIN_QR.id, A.G1, A.U1, A.CAB]) expect(texte).not.toContain(autre)
  })

  it('l’export est journalisé (gestionnaire.exporte, acteur : lui-même)', async () => {
    await exporter()
    expect(baseQr.table('signalements_qr_journal').filter((l) => l.action === 'gestionnaire.exporte')).toEqual([expect.objectContaining({
      cabinet_id: A.CAB, acteur_id: A.U1, acteur_profil: 'gestionnaire', acteur_gestionnaire_id: A.G1, gestionnaire_id: A.G1,
    })])
  })

  it('compte relié à une fiche sans le rôle : section aussi', async () => {
    A.connecterQr({ id: A.U2, email: A.EMAIL_G2, app_metadata: { role: 'client' } })
    const { corps } = await exporter()
    expect((corps.aj_signalement as { fiche: { nom: string } }).fiche.nom).toBe('Paul Collègue')
  })

  it.each([
    ['migration 20261112 absente', () => simulerProductionAvant1112Qr()],
    ['migrations 20261111 et 20261112 absentes', () => { simulerProductionAvant1111Qr(); simulerProductionAvant1112Qr() }],
  ])('%s : 200, section omise, repli journalisé une fois', async (_cas, simuler) => {
    simuler()
    for (let i = 0; i < 2; i += 1) {
      const { status, corps } = await exporter()
      expect(status).toBe(200)
      expect(trie(Object.keys(corps))).toEqual(CLES_EXPORT)
    }
    expect(avertissementsMigration()).toHaveLength(1)
    expect(baseQr.etat.ecritures.filter((e) => e.table.startsWith('signalements_qr'))).toEqual([])
  })

  it('ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR attributions (borne de la PR 1) : toutes nommées, noms lus par lots filtrés (lireParValeursQr)', async () => {
    const t = baseQr.etat.tables
    const ids = Array.from({ length: ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR }, (_v, i) => `c1000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    t.signalements_qr_attributions = t.signalements_qr_attributions.filter((a) => a.gestionnaire_id !== A.G1)
    for (const [i, id] of ids.entries()) {
      t.signalements_qr_coproprietes.push(A.ligneCoproQr(id, 7, `Lot ${i}`))
      t.signalements_qr_attributions.push({ copropriete_id: id, gestionnaire_id: A.G1, origine: 'import', created_at: '2026-11-05T09:00:00+00:00' })
    }
    baseQr.etat.maxLignes = 1000   // max-rows de PostgREST : une réponse plus longue serait tronquée en silence
    const { corps } = await exporter()
    const attributions = (corps.aj_signalement as { attributions: Array<{ copropriete: string | null }> }).attributions
    expect(attributions).toHaveLength(ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR)
    expect(attributions.filter((a) => a.copropriete === null)).toEqual([])
    const lectures = baseQr.etat.lectures.filter((l) => l.table === 'signalements_qr_coproprietes')
    expect(lectures.length).toBeGreaterThan(1)
    for (const l of lectures) {
      const filtre = l.filtres.find((f) => f.startsWith('id=in.('))
      expect(filtre).toBeDefined()
      expect(filtre?.slice('id=in.('.length, -1).split(',').length).toBeLessThanOrEqual(200)
    }
  })

  it('lecture en panne : 200, section omise (journal serveur), rien d’autre ne change', async () => {
    baseQr.etat.erreursPonctuelles.signalements_qr_gestionnaires = { code: 'XX000', message: 'panne' }
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(trie(Object.keys(corps))).toEqual(CLES_EXPORT)
    expect(simulQr.logger.warn).toHaveBeenCalled()
  })
})

describe('bureau de sa fiche (migration 20261119, décision du 20/11/2026)', () => {
  beforeEach(() => {
    A.connecterQr(A.COMPTE_G1)
    baseQr.etat.tables.signalements_qr_bureaux = [ligneBureauQr(NORD, A.CAB, 'Nord')]
  })
  const rattacherG1 = () => Object.assign(baseQr.table('signalements_qr_gestionnaires').find((g) => g.id === A.G1) ?? {}, { bureau_id: NORD })
  const ficheExportee = (corps: Record<string, unknown>) => (corps.aj_signalement as { fiche: Record<string, unknown> }).fiche
  const exportsJournalises = () => baseQr.table('signalements_qr_journal').filter((l) => l.action === 'gestionnaire.exporte')

  it('fiche rattachée : son bureau (identifiant et nom) dans sa fiche, comme l’export du super admin ; rien d’autre ne change', async () => {
    rattacherG1()
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(ficheExportee(corps)).toEqual({ ...FICHE_G1_EXPORTEE, bureau: { id: NORD, nom: 'Nord' } })
    expect(exportsJournalises()).toHaveLength(1)
  })

  it('fiche sans bureau : clé absente (export d’avant)', async () => {
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(ficheExportee(corps)).toEqual(FICHE_G1_EXPORTEE)
  })

  it('migration absente : 200, export d’avant (section servie sans clé de bureau, export journalisé), repli journalisé une fois', async () => {
    simulerProductionAvantBureauxQr()
    for (let i = 0; i < 2; i += 1) {
      const { status, corps } = await exporter()
      expect(status).toBe(200)
      expect(trie(Object.keys(corps))).toEqual(trie([...CLES_EXPORT, 'aj_signalement']))
      expect(ficheExportee(corps)).toEqual(FICHE_G1_EXPORTEE)
    }
    expect(simulQr.logger.warn.mock.calls.filter((c) => /19\/11\/2026/.test(String(c[0])))).toHaveLength(1)
    expect(exportsJournalises()).toHaveLength(2)
  })

  it.each([
    ['bureaux illisibles, fiche rattachée', true, () => refuserLecturesQr('signalements_qr_bureaux', COLONNES_BUREAU_QR, PANNE_LECTURE)],
    ['rattachement de la fiche illisible, fiche sans bureau', false, () => refuserLecturesQr('signalements_qr_gestionnaires', 'id, bureau_id', PANNE_LECTURE)],
  ])('lecture du bureau en panne (%s) : 503 au message générique, aucun export servi ni journalisé', async (_cas, rattachee, panne) => {
    if (rattachee) rattacherG1()
    const restaurer = panne()
    let res: Response
    try {
      res = await GET(requeteQr('/api/user/export-data'))
    } finally {
      restaurer()
    }
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: MESSAGE_EXPORT_INDISPONIBLE_QR })
    expect(MESSAGE_EXPORT_INDISPONIBLE_QR).not.toMatch(/bureau/i)
    expect(res.headers.get('content-disposition')).toBeNull()
    // Ni journal d'AJ Signalement (gestionnaire.exporte) ni audit_logs (EXPORT_DATA) : rien n'a été exporté.
    expect(baseQr.etat.ecritures).toEqual([])
    // Journal serveur : le code seul, jamais le nom d'un bureau ni le message de la base.
    expect(simulQr.logger.error).toHaveBeenCalledWith(expect.stringContaining('bureau'), { code: 'XX000' })
    const journalServeur = JSON.stringify([...simulQr.logger.error.mock.calls, ...simulQr.logger.warn.mock.calls])
    expect(journalServeur).not.toContain('Nord')
    expect(journalServeur).not.toContain(PANNE_LECTURE.message)
  })

  it('lecture du bureau qui lève (client ou réseau en panne) : 503 aussi, jamais l’export d’avant ; rien d’écrit', async () => {
    rattacherG1()
    const restaurer = refuserLecturesQr('signalements_qr_gestionnaires', 'id, bureau_id', EXCEPTION_LECTURE_QR)
    let res: Response
    try {
      res = await GET(requeteQr('/api/user/export-data'))
    } finally {
      restaurer()
    }
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: MESSAGE_EXPORT_INDISPONIBLE_QR })
    expect(res.headers.get('content-disposition')).toBeNull()
    expect(baseQr.etat.ecritures).toEqual([])
    // Journal serveur : le nom de l'exception seul, jamais son message.
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('bureau'), { exception: 'Error' })
    expect(JSON.stringify([...simulQr.logger.error.mock.calls, ...simulQr.logger.warn.mock.calls])).not.toContain(MESSAGE_EXCEPTION_LECTURE_QR)
  })
})

describe('doublon refusé hors de sa portée : ni nom ni identifiant de la copropriété existante (SPEC § 2.5, relecture 1)', () => {
  // C2 (« Résidence Deux ») est attribuée à G2 seul : hors de la portée de G1, dans le même cabinet. Sa référence et son
  // immatriculation (publique) servent de critères « certains ».
  beforeEach(() => {
    A.connecterQr(A.COMPTE_G1)
    A.simulerCreationCoproprietesQr()
    baseQr.etat.tables.signalements_qr_journal = []
    const c2 = baseQr.table('signalements_qr_coproprietes').find((c) => c.id === A.C2)!
    c2.reference_cabinet = 'REF-002'
    c2.immatriculation = 'AB1234567'
    baseQr.table('signalements_qr_coproprietes').find((c) => c.id === A.C_TOUS)!.reference_cabinet = 'REF-003'
  })
  const creer = (referenceCabinet: string) => CREER(requeteQr('/api/aj-signalement/coproprietes', 'POST', {
    operationId: 'f0000000-0000-4000-8000-0000000000aa', nom: 'Sonde', adresse: '1 rue Sonde', codePostal: '13009', ville: 'Marseille', referenceCabinet,
  }))
  const section = async () => (await exporter()).corps.aj_signalement as { journal: Array<{ action: string; copropriete: string | null }> }

  it('création refusée (référence du cabinet) : la ligne doublon.refuse est exportée sans copropriété', async () => {
    const res = await creer('REF-002')
    expect(res.status).toBe(409)
    expect(baseQr.table('signalements_qr_journal')).toContainEqual(expect.objectContaining({ action: 'doublon.refuse', copropriete_id: A.C2 }))
    const exportee = await section()
    expect(exportee.journal).toContainEqual(expect.objectContaining({ action: 'doublon.refuse', auteur: 'vous', copropriete: null }))
    const texte = JSON.stringify(exportee)
    expect(texte).not.toContain('Résidence Deux')
    expect(texte).not.toContain(A.C2)
  })

  it('modification de SA copropriété refusée (immatriculation) : même chose', async () => {
    const res = await MODIFIER(requeteQr(`/api/aj-signalement/coproprietes/${A.C1}`, 'PATCH', { immatriculation: 'AB1234567' }), contexteQr(A.C1))
    expect(res.status).toBe(409)
    const exportee = await section()
    expect(exportee.journal).toContainEqual(expect.objectContaining({ action: 'doublon.refuse', copropriete: null }))
    expect(JSON.stringify(exportee)).not.toContain('Résidence Deux')
  })

  it('doublon dans sa portée (déjà nommé par la réponse 409) : la copropriété reste nommée', async () => {
    const res = await creer('REF-003')
    expect(res.status).toBe(409)
    expect((await res.json()).doublon.copropriete).toMatchObject({ id: A.C_TOUS, nom: 'Résidence Test' })
    expect((await section()).journal).toContainEqual(expect.objectContaining({ action: 'doublon.refuse', copropriete: 'Résidence Test' }))
  })

  it('ligne doublon.refuse sans portée connue (details absents) : sans copropriété, par prudence', async () => {
    baseQr.etat.tables.signalements_qr_journal = [
      { id: 9, cabinet_id: A.CAB, acteur_id: A.U1, acteur_profil: 'gestionnaire', acteur_gestionnaire_id: A.G1, action: 'doublon.refuse', copropriete_id: A.C2, gestionnaire_id: null, signalement_id: null, operation_id: null, champs: [], details: null, created_at: ilYA(1) },
    ]
    expect((await section()).journal).toEqual([expect.objectContaining({ action: 'doublon.refuse', copropriete: null })])
  })
})

describe('autres comptes : export inchangé', () => {
  it('compte client : aucune section aj_signalement, aucune ligne de journal AJ', async () => {
    A.connecterQr(CLIENT)
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(trie(Object.keys(corps))).toEqual(CLES_EXPORT)
    expect(baseQr.table('signalements_qr_journal').filter((l) => l.action === 'gestionnaire.exporte')).toEqual([])
  })
})

// Défaut relevé à la quatrième passe (relevé de la production du 28/11/2026) : en production, la fiche d'un particulier
// a pour id le compte et un user_id vide (/api/bookings la crée ainsi) ; l'export la lisait par user_id et rendait
// client_profile vide. Elle est lue par son id, user_id en repli (forme des migrations).
describe('fiche de particulier (profiles_client) dans l’export', () => {
  const ficheDe = (id: string, userId: string | null) => ({ id, user_id: userId, first_name: 'Prénom', last_name: 'Exemple', phone: '0000000000', address: '1 rue de l’Exemple' })
  const AUTRE = '0c000000-0000-4000-8000-000000000002'

  it('fiche à la forme de la production (id = le compte, user_id vide) : exportée, et rien de celle d’un autre', async () => {
    A.connecterQr(CLIENT)
    baseQr.etat.tables.profiles_client = [ficheDe(AUTRE, null), ficheDe(CLIENT.id, null)]
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(corps.client_profile).toEqual(ficheDe(CLIENT.id, null))
    expect(JSON.stringify(corps)).not.toContain(AUTRE)
  })

  it('fiche reliée par user_id seulement (forme des migrations) : exportée en repli', async () => {
    A.connecterQr(CLIENT)
    const fiche = ficheDe('0c000000-0000-4000-8000-0000000000c1', CLIENT.id)
    baseQr.etat.tables.profiles_client = [fiche, ficheDe(AUTRE, AUTRE)]
    const { corps } = await exporter()
    expect(corps.client_profile).toEqual(fiche)
  })

  it('aucune fiche : client_profile vide', async () => {
    A.connecterQr(CLIENT)
    baseQr.etat.tables.profiles_client = [ficheDe(AUTRE, AUTRE)]
    const { corps } = await exporter()
    expect(corps.client_profile).toBeNull()
  })
})

// Relecture adverse du 28/11/2026, cinquième passe : les favoris d'un particulier (client_favorites, client_id = le compte)
// n'étaient pas exportés ; les séries et documents fiscaux portugais n'étaient lus que par la fiche, alors que
// /api/portugal-fiscal/series crée les séries avec artisan_id = le compte.
describe('favoris et documents fiscaux portugais dans l’export', () => {
  const ARTISAN = { id: '0a000000-0000-4000-8000-000000000001', email: 'artisan@exemple.test', app_metadata: { role: 'artisan' } }
  const FICHE = '0a000000-0000-4000-8000-0000000000f1'
  const AUTRE = '0b000000-0000-4000-8000-000000000001'

  it('particulier : ses favoris, et ceux d’aucun autre client', async () => {
    A.connecterQr(CLIENT)
    baseQr.etat.tables.client_favorites = [
      { id: 'fav1', client_id: CLIENT.id, artisan_id: FICHE }, { id: 'fav2', client_id: AUTRE, artisan_id: FICHE },
    ]
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect(corps.favorites).toEqual([{ id: 'fav1', client_id: CLIENT.id, artisan_id: FICHE }])
  })

  it('artisan : les séries et les documents fiscaux de son compte et de sa fiche, et ceux d’aucun autre', async () => {
    A.connecterQr(ARTISAN)
    baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: ARTISAN.id, company_name: 'Artisan Exemple' }]
    baseQr.etat.tables.pt_fiscal_series = [
      { id: 's1', artisan_id: ARTISAN.id, series_prefix: 'VTF' }, { id: 's2', artisan_id: FICHE, series_prefix: 'VTF' },
      { id: 's3', artisan_id: AUTRE, series_prefix: 'VTF' },
    ]
    baseQr.etat.tables.pt_fiscal_documents = [{ id: 'd1', artisan_id: ARTISAN.id, series_id: 's1' }, { id: 'd2', artisan_id: AUTRE, series_id: 's3' }]
    const { status, corps } = await exporter()
    expect(status).toBe(200)
    expect((corps.pt_fiscal_series as Array<{ id: string }>).map((s) => s.id).sort()).toEqual(['s1', 's2'])
    expect((corps.pt_fiscal_documents as Array<{ id: string }>).map((d) => d.id)).toEqual(['d1'])
  })

  it('compte sans fiche : ses séries par son compte', async () => {
    A.connecterQr(CLIENT)
    baseQr.etat.tables.pt_fiscal_series = [{ id: 's1', artisan_id: CLIENT.id, series_prefix: 'VTF' }, { id: 's3', artisan_id: AUTRE, series_prefix: 'VTF' }]
    const { corps } = await exporter()
    expect((corps.pt_fiscal_series as Array<{ id: string }>).map((s) => s.id)).toEqual(['s1'])
  })
})

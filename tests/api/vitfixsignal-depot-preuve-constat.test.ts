// tests/api/vitfixsignal-depot-preuve-constat.test.ts
//
// POST /api/vitfixsignal/signalements (dépôt public) : preuve de signalement du constat amiable dégât des eaux (plan
// Signal'Eau, tâche 2). Même montage que tests/api/vitfixsignal-depot-resend.test.ts (vrai lib/email.ts, seul le SDK
// resend simulé), sur une base migrée : copropriété rattachée à un cabinet, colonnes du réglage du constat présentes.
//   - plomberie ou dégât des eaux, dans un logement, page en français, constat actif → constatDde.preuve, vérifiable,
//     liée au signalement déposé et à sa copropriété ;
//   - parties communes, page en portugais, autre type, constat inactif ou copropriété sans cabinet → constatDde: null ;
//     le réglage du cabinet n'est lu que si la page, le lieu et le type s'y prêtent ;
//   - réglage illisible (migration 20261207d absente, autre erreur), clé des liens absente : le dépôt réussit quand
//     même (200, e-mails partis), constatDde: null, et le problème part au journal, sans donnée du déclarant.
// Données fictives (@exemple.test, @externe.test) ; clé de test.

import { describe, it, expect, vi, beforeEach } from 'vitest'

const resend = vi.hoisted(() => ({ lots: [] as unknown[][], simples: [] as unknown[] }))

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: unknown) => {
        resend.simples.push(message)
        return { data: { id: 'simple' }, error: null }
      },
    }
    batch = {
      send: async (lot: unknown[]) => {
        resend.lots.push(lot)
        return { data: { data: lot.map((_, i) => ({ id: `lot-${i}` })) }, error: null }
      },
    }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const { POST } = await import('@/app/api/vitfixsignal/signalements/route')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { MIGRATION_CONSTAT_DDE_QR, reinitialiserReplisConstatDdeQr } = await import('@/lib/vitfixsignal/constat-dde/serveur')
const { verifierPreuveConstatQr } = await import('@/lib/vitfixsignal/constat-dde/preuve')
const { ANCIENS_NOMS_VARIABLES_QR } = await import('@/lib/vitfixsignal/ancien-nom')

const CLE = 'cle-de-test-pour-la-preuve-du-constat-dde'
const JETON = '0123456789abcdef0123456789abcdef'
const JETON_SANS_CABINET = 'ffffffffffffffffffffffffffffffff'
const COPRO = 'c0000000-0000-4000-8000-000000000001'
const COPRO_SANS_CABINET = 'c0000000-0000-4000-8000-000000000002'
const CAB = 'ca000000-0000-4000-8000-000000000001'
const PLOMBERIE = 'Plomberie (fuite, colonne, robinetterie)'
const DEGAT_DES_EAUX = 'Dégât des eaux (fuite, inondation)'
const CORPS = {
  jeton: JETON, prenom: 'Prénom', nom: 'Déclarant', telephone: '06 00 00 00 00', email: 'declarant@exemple.test',
  batiment: 'A', etage: '2', numLot: '7', estPartieCommune: false, zoneSignalee: '', typeIntervention: PLOMBERIE,
  description: 'Fuite d’eau au plafond de la cuisine', priorite: 'normale', langue: 'fr',
}

const copro = (id: string, jeton: string, cabinetId: string | null) => ({
  id, nom: 'Résidence Test', adresse: '1 rue Exemple', jeton, actif: true, created_at: '2026-11-01T09:00:00+00:00',
  emails_destinataires: ['cs@externe.test'], cabinet_id: cabinetId, batiments: [],
})

beforeEach(() => {
  resend.lots = []
  resend.simples = []
  reinitialiserSimulQr()
  simulQr.user = null
  reinitialiserReplisQr()
  reinitialiserReplisConstatDdeQr()
  baseQr.reinitialiser()
  vi.unstubAllEnvs()
  vi.stubEnv('RESEND_API_KEY', 're_test_simule')
  vi.stubEnv('ADMIN_EMAIL', 'admin@exemple.test')
  vi.stubEnv('ADMIN_EMAIL_2', '')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://vitfix.io')
  vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', CLE)
  vi.stubEnv(ANCIENS_NOMS_VARIABLES_QR.VITFIXSIGNAL_CLE_LIENS_DIFFUSION, '')
  baseQr.etat.tables.signalements_qr_coproprietes = [copro(COPRO, JETON, CAB), copro(COPRO_SANS_CABINET, JETON_SANS_CABINET, null)]
  baseQr.etat.tables.signalements_qr_cabinets = [{
    id: CAB, nom: 'Cabinet Exemple', identifiant: 'cabinet-exemple', langue: 'fr',
    constat_dde_active_le: '2026-12-07T10:00:00+00:00', constat_dde_logo_le: null, constat_dde_adresse: '1 place Fictive, 75000 Paris',
  }]
  baseQr.etat.tables.signalements_qr = []
})

const deposer = (corps: Record<string, unknown> = CORPS) => POST(requeteQr('/api/vitfixsignal/signalements', 'POST', corps))
/** Lectures du réglage du constat (colonnes constat_dde_* de la table des cabinets). */
const lecturesReglage = () => baseQr.etat.lectures.filter((l) => l.table === 'signalements_qr_cabinets' && l.colonnes.includes('constat_dde_'))
const desactiver = () => Object.assign(baseQr.table('signalements_qr_cabinets')[0], { constat_dde_active_le: null })

/** Le dépôt est acquis : une ligne écrite, l'e-mail au destinataire et l'accusé au déclarant partis. */
function depotAcquis(corps: { signalement?: { id?: unknown; emailEnvoye?: unknown; confirmationEnvoyee?: unknown } }) {
  expect(baseQr.ecrituresDe('signalements_qr', 'insert')).toHaveLength(1)
  expect(corps.signalement).toMatchObject({ id: expect.any(String), emailEnvoye: true, confirmationEnvoyee: true })
  expect(resend.lots).toHaveLength(1)
  expect(resend.simples).toHaveLength(1)
}

describe('dépôt : preuve rendue quand le constat est proposé', () => {
  it.each([PLOMBERIE, DEGAT_DES_EAUX])('« %s » dans un logement, page en français, constat actif → preuve vérifiable', async (type) => {
    const res = await deposer({ ...CORPS, typeIntervention: type })
    expect(res.status).toBe(200)
    const corps = await res.json()
    depotAcquis(corps)
    expect(corps.constatDde).toEqual({ preuve: expect.any(String) })
    const verifiee = await verifierPreuveConstatQr(corps.constatDde.preuve, { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: CLE })
    expect(verifiee).toMatchObject({ signalementId: corps.signalement.id, coproprieteId: COPRO })
    // Lue avec une autre clé : rien (la preuve est bien signée par la clé des liens).
    expect(await verifierPreuveConstatQr(corps.constatDde.preuve, { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: 'autre-cle-de-test-pour-la-preuve-du-constat' })).toBeNull()
    expect(lecturesReglage()).toHaveLength(1)
    // Rien au journal sur la preuve.
    expect(texteJournalServeurQr()).not.toMatch(/preuve/i)
  })
})

describe('dépôt : la réponse n’est jamais mise en cache (vague de correction du lot 1)', () => {
  it('réponse qui porte la preuve → Cache-Control private, no-store', async () => {
    const res = await deposer(CORPS)
    expect(res.status).toBe(200)
    expect((await res.json()).constatDde).toEqual({ preuve: expect.any(String) })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('réponse sans preuve (parties communes) → même en-tête', async () => {
    const res = await deposer({ ...CORPS, estPartieCommune: true, zoneSignalee: 'Hall' })
    expect(res.status).toBe(200)
    expect((await res.json()).constatDde).toBeNull()
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })
})

describe('dépôt : aucune preuve quand le constat n’est pas proposé', () => {
  it('parties communes → constatDde: null, réglage non lu', async () => {
    const res = await deposer({ ...CORPS, estPartieCommune: true, zoneSignalee: 'Escalier' })
    expect(res.status).toBe(200)
    expect((await res.json()).constatDde).toBeNull()
    expect(lecturesReglage()).toEqual([])
  })

  it('page en portugais → constatDde: null, réglage non lu', async () => {
    const res = await deposer({ ...CORPS, langue: 'pt' })
    expect(res.status).toBe(200)
    expect((await res.json()).constatDde).toBeNull()
    expect(lecturesReglage()).toEqual([])
  })

  it('autre type de problème (libellé inexact compris) → constatDde: null, réglage non lu', async () => {
    for (const type of ['Électricité', 'Plomberie', 'Incendie ou autre sinistre']) {
      const res = await deposer({ ...CORPS, typeIntervention: type })
      expect(res.status, type).toBe(200)
      expect((await res.json()).constatDde, type).toBeNull()
    }
    expect(lecturesReglage()).toEqual([])
  })

  it('constat inactif au cabinet → constatDde: null, sans rien au journal', async () => {
    desactiver()
    const res = await deposer()
    expect(res.status).toBe(200)
    const corps = await res.json()
    depotAcquis(corps)
    expect(corps.constatDde).toBeNull()
    expect(lecturesReglage()).toHaveLength(1)
    expect(texteJournalServeurQr()).not.toMatch(/preuve/i)
  })

  it('copropriété sans cabinet → constatDde: null, réglage non lu', async () => {
    const res = await deposer({ ...CORPS, jeton: JETON_SANS_CABINET })
    expect(res.status).toBe(200)
    expect((await res.json()).constatDde).toBeNull()
    expect(lecturesReglage()).toEqual([])
  })
})

describe('dépôt : la preuve ne fait jamais échouer le dépôt', () => {
  it('migration 20261207d absente (colonnes du réglage inconnues) → 200, constatDde: null, repli journalisé une fois', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = ['constat_dde_active_le', 'constat_dde_logo_le', 'constat_dde_adresse']
    for (let i = 0; i < 2; i += 1) {
      const res = await deposer()
      expect(res.status).toBe(200)
      expect((await res.json()).constatDde).toBeNull()
    }
    const replis = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('migration du 07/12/2026 absente'))
    expect(replis).toHaveLength(1)
    expect(replis[0][1]).toEqual({ migration: MIGRATION_CONSTAT_DDE_QR, code: '42703' })
  })

  it('autre erreur de la base au réglage → 200, e-mails partis, constatDde: null, code seul au journal', async () => {
    baseQr.etat.erreursPonctuelles.signalements_qr_cabinets = { code: 'XX000', message: 'panne simulée : declarant@exemple.test' }
    const res = await deposer()
    expect(res.status).toBe(200)
    const corps = await res.json()
    depotAcquis(corps)
    expect(corps.constatDde).toBeNull()
    const erreurs = simulQr.logger.error.mock.calls.filter((c) => String(c[0]).includes('preuve'))
    expect(erreurs).toHaveLength(1)
    expect(erreurs[0][1]).toMatchObject({ code: 'XX000' })
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|declarant@exemple/)
  })

  it('clé des liens absente → 200, e-mails partis, constatDde: null, erreur au journal', async () => {
    vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', '')
    const res = await deposer()
    expect(res.status).toBe(200)
    const corps = await res.json()
    depotAcquis(corps)
    expect(corps.constatDde).toBeNull()
    const erreurs = simulQr.logger.error.mock.calls.filter((c) => String(c[0]).includes('preuve'))
    expect(erreurs).toHaveLength(1)
    expect(erreurs[0][1]).toEqual({ signalement: corps.signalement.id })
  })

  it('exception pendant la lecture du réglage → 200, constatDde: null, nom de l’exception seul au journal', async () => {
    const lignes = baseQr.etat.tables.signalements_qr_cabinets
    // Ligne qui lève à la lecture d'une colonne du réglage (seule la lecture du constat la nomme).
    baseQr.etat.tables.signalements_qr_cabinets = lignes.map((l) => Object.defineProperty({ ...l }, 'constat_dde_active_le', {
      enumerable: true, get: () => { throw new RangeError('lecture impossible : declarant@exemple.test') },
    }))
    const res = await deposer()
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps.signalement).toMatchObject({ id: expect.any(String) })
    expect(corps.constatDde).toBeNull()
    const erreurs = simulQr.logger.error.mock.calls.filter((c) => String(c[0]).includes('preuve'))
    expect(erreurs).toHaveLength(1)
    expect(erreurs[0][1]).toMatchObject({ exception: 'RangeError' })
    expect(texteJournalServeurQr()).not.toMatch(/lecture impossible|declarant@exemple/)
  })
})

// Vague de correction du lot 1 (10/12/2026) : seul « active » compte pour la preuve ; l'absence des colonnes du
// 09/12/2026, une fois constatée, n'est pas redemandée à la base à chaque dépôt.
describe('dépôt : réglage lu avec la mémoire des colonnes absentes', () => {
  it('colonnes du 09/12/2026 absentes : preuve rendue ; le dépôt suivant ne refait pas l’essai complet', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = ['constat_dde_couleur_principale', 'constat_dde_couleur_accent', 'constat_dde_lien_active_le']
    const premier = await deposer()
    expect(premier.status).toBe(200)
    expect((await premier.json()).constatDde).toEqual({ preuve: expect.any(String) })
    // Le simulateur n'inscrit que les lectures réussies : colonnes arrivées entre-temps, un essai complet se verrait.
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = []
    baseQr.etat.lectures = []
    const second = await deposer()
    expect(second.status).toBe(200)
    expect((await second.json()).constatDde).toEqual({ preuve: expect.any(String) })
    expect(lecturesReglage().map((l) => l.colonnes)).toEqual(['id, constat_dde_active_le, constat_dde_logo_le, constat_dde_adresse'])
  })
})

// @vitest-environment node
// tests/api/sync-marches-secret-temps-constant.test.ts — POST et GET /api/sync/{decp-13, sitadel-13, mairies-13,
// base-gov-pt, ted-porto, obras-porto}, test d'intrusion du 18/12/2026 :
//   - F13 : la garde acceptait tout en-tête Authorization qui CONTENAIT la clé service, et « ___ » quand la clé
//     manquait. Désormais, à temps constant : x-cron-secret = CRON_SECRET (lib/cron/secret-brut.ts) ou exactement
//     « Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY> » (lib/cron/autorisation.ts) ; secret absent côté serveur :
//     refus. Aucun appelant dans le dépôt (anciens crons Vercel, repris ni par wrangler.toml ni par crons.yml) ;
//   - I8 : une source facultative en échec (ted-porto, base-gov-pt, obras-porto) est journalisée, la synchronisation
//     continue et répond 200 comme avant.
// Sources externes simulées : réponse 503 (rien à collecter), robots.txt refusé ; aucune attente réelle.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  journal: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  startSyncJob: vi.fn(async () => 'job-1'),
  fetchWithRetry: vi.fn(),
  checkRobotsTxt: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: h.journal }))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/marches-sync', () => ({
  upsertMarches: vi.fn(async () => ({ inserts: 0, updates: 0, errors: 0, skipped: 0 })),
  startSyncJob: h.startSyncJob,
  finishSyncJob: vi.fn(async () => undefined),
  failSyncJob: vi.fn(async () => undefined),
  fetchWithRetry: h.fetchWithRetry,
  checkRobotsTxt: h.checkRobotsTxt,
}))

type Gestionnaire = (req: NextRequest) => Promise<Response>
const ROUTES: Record<string, { POST: Gestionnaire; GET: Gestionnaire }> = {
  'decp-13': await import('@/app/api/sync/decp-13/route'),
  'sitadel-13': await import('@/app/api/sync/sitadel-13/route'),
  'mairies-13': await import('@/app/api/sync/mairies-13/route'),
  'base-gov-pt': await import('@/app/api/sync/base-gov-pt/route'),
  'ted-porto': await import('@/app/api/sync/ted-porto/route'),
  'obras-porto': await import('@/app/api/sync/obras-porto/route'),
}

const CRON = 'secret-cron-sync-de-test'
const CLE = 'cle-service-role-de-test'
const appeler = (route: string, entetes: Record<string, string>, methode: 'POST' | 'GET' = 'POST') =>
  ROUTES[route][methode](new NextRequest(`https://vitfix.io/api/sync/${route}`, { method: methode, headers: entetes }))

beforeEach(() => {
  vi.clearAllMocks()
  h.fetchWithRetry.mockImplementation(async () => new Response('', { status: 503 }))
  h.checkRobotsTxt.mockResolvedValue(false)
  vi.stubEnv('CRON_SECRET', CRON)
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', CLE)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const ACCEPTES: Array<[string, Record<string, string>]> = [
  ['x-cron-secret = CRON_SECRET', { 'x-cron-secret': CRON }],
  ['« Authorization: Bearer <clé service> »', { authorization: `Bearer ${CLE}` }],
  ['x-cron-secret faux mais clé service exacte', { 'x-cron-secret': 'faux', authorization: `Bearer ${CLE}` }],
]

const REFUSES: Array<[string, Record<string, string>]> = [
  ['sans en-tête', {}],
  ['x-cron-secret faux', { 'x-cron-secret': 'autre-secret' }],
  ['x-cron-secret de même longueur, contenu différent', { 'x-cron-secret': 'x'.repeat(CRON.length) }],
  ['x-cron-secret vide', { 'x-cron-secret': '' }],
  ['« Bearer CRON_SECRET » dans x-cron-secret', { 'x-cron-secret': `Bearer ${CRON}` }],
  ['CRON_SECRET dans Authorization', { authorization: `Bearer ${CRON}` }],
  // Acceptés avant par includes : l'en-tête contenait la clé sans être exactement « Bearer <clé> »
  ['clé service seule, sans « Bearer »', { authorization: CLE }],
  ['clé service précédée d’autre chose', { authorization: `Bearer x${CLE}` }],
  ['clé service suivie d’autre chose', { authorization: `Bearer ${CLE} autre` }],
  ['clé service de même longueur, contenu différent', { authorization: `Bearer ${'x'.repeat(CLE.length)}` }],
]

describe.each(Object.keys(ROUTES))('/api/sync/%s — appel machine authentifié à temps constant', (route) => {
  it.each(ACCEPTES)('%s : 200, synchronisation lancée', async (_cas, entetes) => {
    const res = await appeler(route, entetes)
    expect(res.status).toBe(200)
    expect(h.startSyncJob).toHaveBeenCalledTimes(1)
  })

  it.each(REFUSES)('%s : 401, aucune synchronisation', async (_cas, entetes) => {
    expect((await appeler(route, entetes)).status).toBe(401)
    expect(h.startSyncJob).not.toHaveBeenCalled()
  })

  it('GET (ancien cron Vercel) passe par la même garde', async () => {
    expect((await appeler(route, {}, 'GET')).status).toBe(401)
    expect((await appeler(route, { 'x-cron-secret': CRON }, 'GET')).status).toBe(200)
  })

  it('clé service absente côté serveur : « ___ » (ancienne valeur par défaut) et ses variantes refusés', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const sansCle: Array<Record<string, string>> = [
      { authorization: '___' }, { authorization: 'Bearer ___' }, { authorization: 'Bearer undefined' }, { authorization: 'Bearer ' },
    ]
    for (const entetes of sansCle) {
      expect((await appeler(route, entetes)).status).toBe(401)
    }
    expect(h.startSyncJob).not.toHaveBeenCalled()
  })

  it.each([
    ['absent', undefined],
    ['vide', ''],
  ])('CRON_SECRET %s côté serveur : x-cron-secret vide ou « undefined » refusé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.CRON_SECRET
    else vi.stubEnv('CRON_SECRET', valeur)
    const sansSecret: Array<Record<string, string>> = [{}, { 'x-cron-secret': '' }, { 'x-cron-secret': 'undefined' }]
    for (const entetes of sansSecret) {
      expect((await appeler(route, entetes)).status).toBe(401)
    }
    expect(h.startSyncJob).not.toHaveBeenCalled()
  })
})

describe('I8 — source facultative en échec : journalisée, la synchronisation continue', () => {
  const panne = new Error('réseau coupé')

  it.each([
    ['ted-porto', '[sync:ted-porto] requête TED alternative en échec (facultative) :'],
    ['base-gov-pt', '[sync:base-gov-pt] lecture de dados.gov.pt en échec (source facultative) :'],
    ['obras-porto', '[sync:obras-porto] lecture des concursos de cm-porto.pt en échec (source facultative) :'],
  ])('%s : avertissement journalisé avec l’erreur, réponse 200', async (route, message) => {
    h.fetchWithRetry.mockRejectedValue(panne)
    // obras-porto : robots.txt autorise la page des concursos, sa lecture échoue
    h.checkRobotsTxt.mockResolvedValue(true)
    const res = await appeler(route, { 'x-cron-secret': CRON })
    expect(res.status).toBe(200)
    expect(h.journal.warn).toHaveBeenCalledWith(message, panne)
  })
})

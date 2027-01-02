// @vitest-environment node
// tests/api/secrets-internes-temps-constant.test.ts — test d'intrusion simulé du 18/12/2026 (F12 et F13), trois routes
// internes restées hors du premier passage :
//   - POST /api/send-kyc-email : x-internal-secret = INTERNAL_API_SECRET (appelant : app/api/admin/kyc) ;
//   - POST /api/syndic/lea-documents/process : x-cron-key = CRON_SECRET (appelants : run-lea-documents-process.yml et
//     app/api/syndic/lea-documents/upload), sinon session d'un syndic ;
//   - POST et GET /api/tenders/scan : x-cron-secret = CRON_SECRET, ou exactement « Authorization: Bearer <clé
//     service> » ; avant, tout en-tête Authorization qui CONTENAIT la clé service passait (includes).
// Le secret était comparé par égalité de chaînes, dont la durée dépend du nombre de caractères justes. Les trois routes
// passent par lib/cron/secret-brut.ts et lib/cron/autorisation.ts (empreintes SHA-256 et timingSafeEqual). Contrat
// vérifié : le format d'appel réel de chaque appelant passe ; secret faux, vide, absent côté serveur, ou clé service
// noyée dans un autre en-tête : refus.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => {
  // Requête PostgREST simulée : chaînable, sans document en attente.
  const requete = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q
    q.then = (resoudre: (v: unknown) => unknown) => resoudre({ data: [], error: null })
    return q
  }
  return {
    requete,
    scanDepartment: async (department: string) => ({
      tenders: [],
      meta: {
        department, communes_scanned: 0, communes_with_site: 0, sources: {}, total_raw: 0,
        total_after_filter: 0, total_after_dedup: 0, duration_ms: 1, scanned_at: '2026-12-19T00:00:00.000Z', errors: [],
      },
    }),
    getAuthUser: async (): Promise<null> => null,
  }
})

const espions = vi.hoisted(() => ({
  scanDepartment: vi.fn(),
  getAuthUser: vi.fn(),
  from: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/tenders/scanner', () => ({ scanDepartment: espions.scanDepartment }))
vi.mock('@/lib/auth-helpers', () => ({
  getAuthUser: espions.getAuthUser,
  isSyndicRole: () => false,
  resolveCabinetId: async () => null,
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: espions.from } }))
vi.mock('@/lib/syndic/lea-documents-extract', () => ({ extractPdfText: vi.fn(), extractMetadataFromText: vi.fn() }))
vi.mock('@/lib/syndic/embed', () => ({ embedText: vi.fn() }))
vi.mock('@/lib/langfuse', () => ({ traceAgent: vi.fn() }))

const kyc = await import('@/app/api/send-kyc-email/route')
const lea = await import('@/app/api/syndic/lea-documents/process/route')
const scan = await import('@/app/api/tenders/scan/route')

const INTERNE = 'secret-interne-de-test'
const CRON = 'secret-cron-de-test'
const CLE = 'cle-service-role-de-test'
const fetchEnvoi = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  espions.scanDepartment.mockImplementation(h.scanDepartment)
  espions.getAuthUser.mockImplementation(h.getAuthUser)
  espions.from.mockImplementation(() => h.requete())
  fetchEnvoi.mockReset().mockResolvedValue(new Response(JSON.stringify({ id: 'courriel-de-test' }), { status: 200 }))
  vi.stubGlobal('fetch', fetchEnvoi)
  vi.stubEnv('INTERNAL_API_SECRET', INTERNE)
  vi.stubEnv('CRON_SECRET', CRON)
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', CLE)
  vi.stubEnv('RESEND_API_KEY', 'cle-resend-de-test')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('POST /api/send-kyc-email — x-internal-secret', () => {
  const appeler = (entetes: Record<string, string>) => kyc.POST(new NextRequest('https://vitfix.test/api/send-kyc-email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...entetes },
    body: JSON.stringify({ to: 'contact@example.com', name: 'Paul Exemple', company: 'Exemple', action: 'approve', market: 'fr_btp' }),
  }))

  it('accepte l’en-tête envoyé par app/api/admin/kyc (le secret tel quel) : e-mail envoyé', async () => {
    const res = await appeler({ 'x-internal-secret': INTERNE })
    expect(res.status).toBe(200)
    expect(fetchEnvoi).toHaveBeenCalledTimes(1)
  })

  it.each<[string, Record<string, string>]>([
    ['sans en-tête', {}],
    ['secret vide', { 'x-internal-secret': '' }],
    ['secret faux', { 'x-internal-secret': 'autre-secret' }],
    ['secret de même longueur, contenu différent', { 'x-internal-secret': 'x'.repeat(INTERNE.length) }],
    ['secret suivi d’autre chose', { 'x-internal-secret': `${INTERNE}x` }],
    ['« Bearer <secret> »', { 'x-internal-secret': `Bearer ${INTERNE}` }],
  ])('403 %s, aucun e-mail', async (_cas, entetes) => {
    const res = await appeler(entetes)
    expect(res.status).toBe(403)
    expect(fetchEnvoi).not.toHaveBeenCalled()
  })

  it('403 quand le secret manque côté serveur, même avec un en-tête vide', async () => {
    vi.stubEnv('INTERNAL_API_SECRET', '')
    expect((await appeler({ 'x-internal-secret': '' })).status).toBe(403)
    expect((await appeler({})).status).toBe(403)
    expect(fetchEnvoi).not.toHaveBeenCalled()
  })
})

describe('POST /api/syndic/lea-documents/process — x-cron-key', () => {
  const appeler = (entetes: Record<string, string>) => lea.POST(new NextRequest('https://vitfix.io/api/syndic/lea-documents/process', {
    method: 'POST',
    headers: entetes,
  }))

  it('accepte l’en-tête du workflow et de l’upload (CRON_SECRET tel quel) : file traitée sans session', async () => {
    const res = await appeler({ 'x-cron-key': CRON })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ processed: 0, ok: 0, error: 0 })
    expect(espions.getAuthUser).not.toHaveBeenCalled()
    expect(espions.from).toHaveBeenCalledWith('syndic_documents')
  })

  it.each<[string, Record<string, string>]>([
    ['sans en-tête', {}],
    ['clé vide', { 'x-cron-key': '' }],
    ['clé fausse', { 'x-cron-key': 'autre-secret' }],
    ['clé de même longueur, contenu différent', { 'x-cron-key': 'x'.repeat(CRON.length) }],
    // (un espace final ne compte pas : l'API Headers retire les blancs autour de la valeur)
    ['clé suivie d’autre chose', { 'x-cron-key': `${CRON}x` }],
  ])('%s : retour à la session (absente : 401), base jamais lue', async (_cas, entetes) => {
    const res = await appeler(entetes)
    expect(res.status).toBe(401)
    expect(espions.getAuthUser).toHaveBeenCalledTimes(1)
    expect(espions.from).not.toHaveBeenCalled()
  })

  it('CRON_SECRET vide côté serveur : une clé vide ne passe pas', async () => {
    vi.stubEnv('CRON_SECRET', '')
    expect((await appeler({ 'x-cron-key': '' })).status).toBe(401)
    expect(espions.from).not.toHaveBeenCalled()
  })
})

describe('/api/tenders/scan — x-cron-secret, ou « Authorization: Bearer <clé service> » exact', () => {
  const appeler = (entetes: Record<string, string>) => scan.POST(new NextRequest('https://vitfix.io/api/tenders/scan', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...entetes },
    body: JSON.stringify({ department: '13' }),
  }))

  it.each<[string, Record<string, string>]>([
    ['x-cron-secret = CRON_SECRET', { 'x-cron-secret': CRON }],
    ['« Authorization: Bearer <clé service> »', { authorization: `Bearer ${CLE}` }],
  ])('accepte %s : scanner appelé', async (_cas, entetes) => {
    const res = await appeler(entetes)
    expect(res.status).toBe(200)
    expect(espions.scanDepartment).toHaveBeenCalledWith('13')
    expect(espions.getAuthUser).not.toHaveBeenCalled()
  })

  it.each<[string, Record<string, string>]>([
    ['sans en-tête', {}],
    ['x-cron-secret faux', { 'x-cron-secret': 'autre-secret' }],
    ['x-cron-secret vide', { 'x-cron-secret': '' }],
    ['x-cron-secret de même longueur, contenu différent', { 'x-cron-secret': 'x'.repeat(CRON.length) }],
    ['CRON_SECRET dans Authorization', { authorization: `Bearer ${CRON}` }],
    // Acceptés avant par includes : l'en-tête contenait la clé sans être exactement « Bearer <clé> »
    ['clé service seule, sans « Bearer »', { authorization: CLE }],
    ['clé service précédée d’autre chose', { authorization: `Bearer x${CLE}` }],
    ['clé service suivie d’autre chose', { authorization: `Bearer ${CLE} autre` }],
  ])('refuse %s : 401 sans session, scanner jamais appelé', async (_cas, entetes) => {
    const res = await appeler(entetes)
    expect(res.status).toBe(401)
    expect(espions.scanDepartment).not.toHaveBeenCalled()
  })

  it('secrets absents côté serveur : en-têtes vides et « Bearer » seul refusés', async () => {
    vi.stubEnv('CRON_SECRET', '')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    expect((await appeler({ 'x-cron-secret': '' })).status).toBe(401)
    expect((await appeler({ authorization: 'Bearer ' })).status).toBe(401)
    expect(espions.scanDepartment).not.toHaveBeenCalled()
  })

  it('GET (déclenchement planifié) passe par la même garde', async () => {
    const accepte = await scan.GET(new NextRequest('https://vitfix.io/api/tenders/scan', { headers: { 'x-cron-secret': CRON } }))
    expect(accepte.status).toBe(200)
    const refuse = await scan.GET(new NextRequest('https://vitfix.io/api/tenders/scan', { headers: { authorization: CLE } }))
    expect(refuse.status).toBe(401)
  })
})

// Le temps constant ne se voit pas dans une réponse : ce contrôle du source garde F12 et F13 dans ces trois routes et
// dans les quatorze du premier passage. Il échoue sur leurs anciennes gardes (égalité avec un secret, avec
// « Bearer ${secret} », ou includes de la clé service).
describe('Aucune comparaison de secret par égalité de chaînes (F12, F13)', () => {
  const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8')
  const synchronisations = ['decp-13', 'sitadel-13', 'mairies-13', 'base-gov-pt', 'ted-porto', 'obras-porto']

  it.each([
    ['app/api/send-kyc-email/route.ts', 'secretBrutValide('],
    ['app/api/syndic/lea-documents/process/route.ts', 'secretBrutValide('],
    ['app/api/tenders/scan/route.ts', 'secretCronValide('],
    ['app/api/cron/booking-reminder/route.ts', 'secretCronValide('],
    ['app/api/cron/devis-reminder/route.ts', 'secretCronValide('],
    ['app/api/cron/referral/route.ts', 'secretCronValide('],
    ['app/api/cron/scan-marches/route.ts', 'secretCronValide('],
    ['app/api/cron/run-automations/route.ts', 'secretBrutValide('],
    ['app/api/email-agent/poll/route.ts', 'secretBrutValide('],
    ['app/api/email-agent/webhook/route.ts', 'secretBrutValide('],
    ['app/api/admin/ingest-legal-corpus-pt/route.ts', 'secretBrutValide('],
    ...synchronisations.map((nom) => [`app/api/sync/${nom}/route.ts`, 'secretCronValide(']),
  ])('%s passe par %s', (chemin, aide) => {
    const source = lire(chemin)
    expect(source).toContain(aide)
    expect(source).not.toMatch(/[!=]==\s*[\w.]*(secret|servicekey|service_role)|(secret|servicekey|service_role)\w*\s*[!=]==/i)
    expect(source).not.toMatch(/[!=]==\s*`Bearer \$\{/)
    expect(source).not.toMatch(/\.includes\(\s*[\w.]*(servicekey|service_role)/i)
  })
})

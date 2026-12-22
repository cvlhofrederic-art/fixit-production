// @vitest-environment node
// Déclenchement manuel de /api/tenders/scan (GET et POST). Hors des deux voies par secret (x-cron-secret = CRON_SECRET,
// ou exactement « Authorization: Bearer <clé service> », détaillées dans secrets-internes-temps-constant.test.ts), seul
// un super_admin au sens de isSuperAdmin (rôle app_metadata + e-mail de la liste ADMIN_EMAIL / ADMIN_EMAIL_2) lance un
// scan de département (jusqu'à 300 s, écritures en base). Tout autre compte connecté reçoit 403 et rien n'est lancé.
// isSuperAdmin est le vrai (lib/auth-helpers) ; seuls getAuthUser, le scanner et le journal sont simulés.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'
import {
  EMAIL_SUPER_ADMIN,
  compte,
  definirListeSuperAdmin,
  superAdminAutorise,
  superAdminHorsListe,
} from './super-admin-test-utils'

const h = vi.hoisted(() => ({
  user: null as User | null,
  scanDepartment: vi.fn(async (department: string) => ({
    tenders: [],
    meta: {
      department, communes_scanned: 0, communes_with_site: 0, sources: {}, total_raw: 0,
      total_after_filter: 0, total_after_dedup: 0, duration_ms: 1, scanned_at: '2026-12-20T00:00:00.000Z', errors: [],
    },
  })),
}))

vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/tenders/scanner', () => ({ scanDepartment: h.scanDepartment }))
vi.mock('@/lib/auth-helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async () => h.user),
}))

definirListeSuperAdmin()
const { getAuthUser } = await import('@/lib/auth-helpers')
const { POST, GET } = await import('@/app/api/tenders/scan/route')

const CRON = 'secret-cron-de-test'
const URL_SCAN = 'https://vitfix.io/api/tenders/scan'

const appeler = (entetes: Record<string, string>, corps: unknown = { department: '13' }) =>
  POST(new NextRequest(URL_SCAN, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...entetes },
    body: JSON.stringify(corps),
  }))
const SESSION = { authorization: 'Bearer jeton-de-session' }

beforeEach(() => {
  vi.clearAllMocks()
  h.user = null
  vi.stubEnv('CRON_SECRET', CRON)
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'cle-service-de-test')
})

afterAll(() => {
  vi.unstubAllEnvs()
})

describe('/api/tenders/scan — déclenchement manuel réservé au super_admin', () => {
  it('sans compte ni secret → 401, scanner jamais appelé', async () => {
    const res = await appeler({})
    expect(res.status).toBe(401)
    expect(h.scanDepartment).not.toHaveBeenCalled()
  })

  it.each<[string, () => User]>([
    ['client', () => compte({ email: 'client@exemple.test', role: 'client' })],
    ['artisan', () => compte({ email: 'artisan@exemple.test', role: 'artisan' })],
    ['pro_societe', () => compte({ email: 'societe@exemple.test', role: 'pro_societe' })],
    ['syndic', () => compte({ email: 'syndic@exemple.test', role: 'syndic' })],
    ['au rôle super_admin mais à l’e-mail hors liste', () => superAdminHorsListe()],
    // « Vue en tant que » d'un super admin : e-mail de la liste, rôle prêté, rôle d'origine gardé à part
    ['en « vue en tant que » (e-mail de la liste, rôle prêté)', () => compte({
      email: EMAIL_SUPER_ADMIN, role: 'artisan', appMetadata: { _original_role: 'super_admin' },
    })],
  ])('compte %s → 403, scanner jamais appelé', async (_cas, fabriquer) => {
    h.user = fabriquer()
    const res = await appeler(SESSION)
    expect(res.status).toBe(403)
    expect(h.scanDepartment).not.toHaveBeenCalled()
  })

  it('GET d’un compte client → 403 aussi, scanner jamais appelé', async () => {
    h.user = compte({ email: 'client@exemple.test', role: 'client' })
    const res = await GET(new NextRequest(URL_SCAN, { headers: SESSION }))
    expect(res.status).toBe(403)
    expect(h.scanDepartment).not.toHaveBeenCalled()
  })

  it('super_admin de la liste → scan lancé sur le département demandé', async () => {
    h.user = superAdminAutorise()
    const res = await appeler(SESSION)
    expect(res.status).toBe(200)
    expect(h.scanDepartment).toHaveBeenCalledTimes(1)
    expect(h.scanDepartment).toHaveBeenCalledWith('13')
    expect(await res.json()).toMatchObject({ success: true, department: '13' })
  })

  it('secret cron valide → scan lancé sans lire de compte', async () => {
    const res = await appeler({ 'x-cron-secret': CRON })
    expect(res.status).toBe(200)
    expect(h.scanDepartment).toHaveBeenCalledWith('13')
    expect(getAuthUser).not.toHaveBeenCalled()
  })
})

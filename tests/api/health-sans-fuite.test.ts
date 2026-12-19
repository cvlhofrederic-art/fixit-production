// @vitest-environment node
// tests/api/health-sans-fuite.test.ts — GET /api/health, route publique (tests de fumée du déploiement dans
// deploy-cloudflare.yml, cron quotidien de crons.yml, e2e/api.spec.ts) : en cas de panne de la base, la réponse ne
// porte qu'un message générique, le détail (message, code) va au journal du serveur (constat I7 du test d'intrusion
// simulé du 18/12/2026). Codes HTTP et forme du JSON inchangés : 200 « healthy », 503 « degraded ».

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({
  reponse: (async () => ({ data: [{ id: 1 }], error: null })) as () => Promise<unknown>,
  journal: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/logger', () => ({ logger: h.journal }))
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ limit: () => h.reponse() }) }) },
}))

const { GET } = await import('@/app/api/health/route')

// Détail interne qu'une panne pourrait rapporter (hôte, adresse, port fictifs).
const DETAIL = 'connection to server at "db.exemple-interne.supabase.co" (10.0.0.12), port 5432 failed: timeout'

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://projet-exemple.supabase.co')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'cle-de-test')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle-anon-de-test')
  h.reponse = async () => ({ data: [{ id: 1 }], error: null })
  for (const f of Object.values(h.journal)) f.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /api/health — aucun détail de la base dans la réponse', () => {
  it('base saine : 200 healthy, erreur nulle, rien au journal', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps).toMatchObject({ status: 'healthy', checks: { database: { status: 'healthy', error: null } } })
    expect(corps).toHaveProperty('timestamp')
    expect(corps).toHaveProperty('uptime_seconds')
    expect(corps).toHaveProperty('version')
    expect(h.journal.error).not.toHaveBeenCalled()
  })

  it('erreur rendue par la base : 503 degraded, message générique ; le détail va au journal', async () => {
    h.reponse = async () => ({ data: null, error: { message: DETAIL, code: '08006', details: null, hint: null } })
    const res = await GET()
    expect(res.status).toBe(503)
    const texte = await res.text()
    expect(texte).not.toContain('exemple-interne')
    expect(texte).not.toContain('5432')
    const corps = JSON.parse(texte)
    expect(corps.status).toBe('degraded')
    expect(corps.checks.database).toEqual({ status: 'unhealthy', latency_ms: expect.any(Number), error: 'database check failed' })
    expect(corps.checks.environment).toEqual({ status: 'healthy' })
    expect(h.journal.error).toHaveBeenCalledWith('[health] base de données en échec', { message: DETAIL, code: '08006' })
  })

  it('exception du client : 503 degraded, message générique ; l’exception va au journal', async () => {
    const panne = new Error(DETAIL)
    h.reponse = async () => { throw panne }
    const res = await GET()
    expect(res.status).toBe(503)
    const texte = await res.text()
    expect(texte).not.toContain('exemple-interne')
    const corps = JSON.parse(texte)
    expect(corps.status).toBe('degraded')
    expect(corps.checks.database).toEqual({ status: 'unhealthy', error: 'database check failed' })
    expect(h.journal.error).toHaveBeenCalledWith('[health] base de données injoignable', undefined, panne)
  })

  it('exception qui n’est pas une Error (texte) : même réponse générique', async () => {
    h.reponse = () => Promise.reject(DETAIL)
    const res = await GET()
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('exemple-interne')
    expect(h.journal.error).toHaveBeenCalledTimes(1)
  })
})

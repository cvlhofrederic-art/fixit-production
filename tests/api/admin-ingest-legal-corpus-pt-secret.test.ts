// @vitest-environment node
// tests/api/admin-ingest-legal-corpus-pt-secret.test.ts — /api/admin/ingest-legal-corpus-pt, troisième voie d'accès
// (secret d'automatisation), test d'intrusion du 18/12/2026 (F12) : en-tête x-cron-secret comparé à temps constant à
// INTERNAL_API_SECRET (lib/cron/secret-brut.ts), dans le format qu'envoie .github/workflows/ingest-legal-corpus-pt.yml
// (« x-cron-secret: $INTERNAL_API_SECRET », en POST puis en GET). Ni jeton Bearer ni session cookie ici : secret faux,
// vide, d'une autre forme ou absent côté serveur → 403, sans lecture du corpus. Les voies super_admin sont éprouvées par
// tests/api/admin-ingest-legal-corpus-pt-acces.test.ts. Corpus vide : une requête autorisée répond 200.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { entetesDuWorkflow } from '../helpers/entetes-workflows'

const h = vi.hoisted(() => {
  const chaine: Record<string, unknown> = {}
  for (const m of ['select', 'in', 'not']) chaine[m] = () => chaine
  chaine.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(ok)
  return { tables: [] as string[], chaine }
})

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async () => null),
}))
vi.mock('@/lib/supabase-server-component', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: null }, error: null })) },
  })),
}))
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: { from: (table: string) => { h.tables.push(table); return h.chaine } },
}))
vi.mock('@/lib/syndic/embed', () => ({ embedBatch: vi.fn(async () => []), formatVectorLiteral: vi.fn(() => '[]') }))
vi.mock('@/lib/syndic/legal-corpus-pt-md', () => ({ decodeCorpusMd: vi.fn(() => '') }))
vi.mock('@/lib/syndic/max-parser', () => ({ parseLegalMarkdown: vi.fn(() => []) }))
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: vi.fn(async () => ({ env: {} })) }))

const { POST, GET } = await import('@/app/api/admin/ingest-legal-corpus-pt/route')

const SECRET = 'secret-interne-corpus-de-test'
const ADRESSE = 'https://vitfix.io/api/admin/ingest-legal-corpus-pt'
const requete = (entetes: Record<string, string>, methode: 'POST' | 'GET' = 'POST') =>
  new NextRequest(ADRESSE, { method: methode, headers: entetes })

beforeEach(() => {
  h.tables = []
  vi.stubEnv('INTERNAL_API_SECRET', SECRET)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('/api/admin/ingest-legal-corpus-pt — secret d’automatisation x-cron-secret', () => {
  it('en-têtes envoyés par le workflow, secret remplacé par sa valeur : POST et GET répondent 200', async () => {
    const entetes = entetesDuWorkflow('ingest-legal-corpus-pt.yml', ADRESSE, { INTERNAL_API_SECRET: SECRET })
    expect(entetes).toEqual({ 'x-cron-secret': SECRET, 'content-type': 'application/json' })
    expect((await POST(requete(entetes))).status).toBe(200)
    expect((await GET(requete({ 'x-cron-secret': SECRET }, 'GET'))).status).toBe(200)
    expect(h.tables.length).toBeGreaterThan(0)
  })

  const refuses: Array<[string, Record<string, string>]> = [
    ['sans en-tête', {}],
    ['mauvais secret', { 'x-cron-secret': 'autre-secret' }],
    ['même longueur, contenu différent', { 'x-cron-secret': 'x'.repeat(SECRET.length) }],
    ['secret vide', { 'x-cron-secret': '' }],
    ['secret prolongé', { 'x-cron-secret': `${SECRET}x` }],
    ['« Bearer » + secret', { 'x-cron-secret': `Bearer ${SECRET}` }],
  ]
  it.each(refuses)('%s : 403 en POST et en GET, corpus jamais lu', async (_cas, entetes) => {
    expect((await POST(requete(entetes))).status).toBe(403)
    expect((await GET(requete(entetes, 'GET'))).status).toBe(403)
    expect(h.tables).toEqual([])
  })

  it.each([
    ['absent', undefined],
    ['vide', ''],
  ])('INTERNAL_API_SECRET %s côté serveur : tout appel est refusé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.INTERNAL_API_SECRET
    else vi.stubEnv('INTERNAL_API_SECRET', valeur)
    const sansSecret: Array<Record<string, string>> = [{}, { 'x-cron-secret': '' }, { 'x-cron-secret': 'undefined' }]
    for (const entetes of sansSecret) {
      expect((await POST(requete(entetes))).status).toBe(403)
    }
    expect(h.tables).toEqual([])
  })
})

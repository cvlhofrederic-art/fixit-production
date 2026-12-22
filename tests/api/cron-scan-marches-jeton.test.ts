// @vitest-environment node
// tests/api/cron-scan-marches-jeton.test.ts — GET /api/cron/scan-marches, test d'intrusion du 18/12/2026 (F14) : le
// jeton de gestion (access_token) d'un marché collecté était tiré par Math.random() (« scan-<date>-<base 36> »),
// prévisible. C'est désormais un UUID v4 tiré au hasard cryptographique (crypto.randomUUID), comme celui des marchés
// publiés par /api/marches ; les routes /api/marches/[id]/… le comparent tel quel à une chaîne de 200 caractères au
// plus. Le secret de la tâche est éprouvé par tests/api/cron-scan-marches-secret.test.ts.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  marches: [] as Array<Record<string, unknown>>,
  inserees: [] as Array<Record<string, unknown>>,
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/marches-scanner', () => ({
  scanMarches: vi.fn(async () => ({
    marches: h.marches,
    meta: { scannedAt: '2026-12-21T06:00:00Z', totalScanned: h.marches.length, totalFiltered: h.marches.length, sources: [] },
  })),
}))
// Nettoyage des anciens résultats : 0 ligne ; recherche de doublon : aucun ; insertion : ligne retenue pour le test.
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    from: () => {
      const requete: Record<string, unknown> = {}
      for (const m of ['delete', 'like', 'lt', 'select', 'eq', 'limit']) requete[m] = () => requete
      requete.maybeSingle = async () => ({ data: null, error: null })
      requete.insert = async (ligne: Record<string, unknown>) => { h.inserees.push(ligne); return { error: null } }
      requete.then = (ok: (v: unknown) => unknown) => Promise.resolve({ count: 0, error: null }).then(ok)
      return requete
    },
  },
}))

const { GET } = await import('@/app/api/cron/scan-marches/route')

const SECRET = 'secret-des-taches'
const marche = (n: number) => ({
  title: `Réfection de toiture, lot ${n}`, description: 'Toiture', buyer: `Mairie ${n}`, location: 'Marseille',
  source: 'boamp', sourceUrl: `https://www.boamp.fr/avis/${n}`, budgetMin: 0, budgetMax: 0, deadline: '2027-01-31',
  scoring: { scoreTotal: 50, matchedMetiers: ['couvreur'] },
})
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('GET /api/cron/scan-marches — jeton de gestion des marchés collectés', () => {
  beforeEach(() => {
    h.marches = [marche(1), marche(2), marche(3)]
    h.inserees = []
    vi.stubEnv('CRON_SECRET', SECRET)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('chaque marché inséré reçoit un UUID v4 distinct, sans le préfixe prévisible « scan- »', async () => {
    const res = await GET(new NextRequest('https://vitfix.io/api/cron/scan-marches', { headers: { authorization: `Bearer ${SECRET}` } }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ success: true, inserted: 3 })
    const jetons = h.inserees.map((ligne) => ligne.access_token)
    expect(jetons).toHaveLength(3)
    for (const jeton of jetons) {
      expect(jeton).toMatch(UUID_V4)
      expect(String(jeton).length).toBeLessThanOrEqual(200)
    }
    expect(new Set(jetons).size).toBe(3)
  })
})

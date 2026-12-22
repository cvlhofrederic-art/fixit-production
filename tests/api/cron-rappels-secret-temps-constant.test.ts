// @vitest-environment node
// tests/api/cron-rappels-secret-temps-constant.test.ts — GET /api/cron/booking-reminder, devis-reminder et referral
// (test d'intrusion du 18/12/2026, F12) : le secret des tâches planifiées est comparé à temps constant
// (lib/cron/autorisation.ts), dans le format qu'envoie leur seul appelant, .github/workflows/crons.yml
// (« Authorization: Bearer ${CRON_SECRET} »). Secret faux, autre forme, en-tête absent ou secret absent côté serveur :
// 401, sans aucune lecture de la base. Base simulée vide : une tâche autorisée n'a rien à envoyer et répond 200.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { entetesDuWorkflow } from '../helpers/entetes-workflows'

const h = vi.hoisted(() => ({ tables: [] as string[] }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/email', () => ({
  sendEmail: vi.fn(async () => ({ success: true })),
  templateBookingReminder: vi.fn(() => ({ subject: 'Rappel', html: '<p>Rappel</p>' })),
  templateDevisReminder: vi.fn(() => ({ subject: 'Relance', html: '<p>Relance</p>' })),
}))
vi.mock('@/lib/referral', () => ({ distributeReferralReward: vi.fn() }))
vi.mock('@/lib/email-referral', () => ({ sendReferralRewardConfirmed: vi.fn(), sendReferralReminderFilleul: vi.fn() }))
vi.mock('@/lib/supabase-server', () => {
  const requete: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'lte', 'gte', 'lt', 'order', 'limit']) requete[m] = () => requete
  requete.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok)
  return { supabaseAdmin: { from: (table: string) => { h.tables.push(table); return requete } } }
})

const ROUTES: Record<string, (req: NextRequest) => Promise<Response>> = {
  'booking-reminder': (await import('@/app/api/cron/booking-reminder/route')).GET,
  'devis-reminder': (await import('@/app/api/cron/devis-reminder/route')).GET,
  referral: (await import('@/app/api/cron/referral/route')).GET,
}

const SECRET = 'secret-des-taches-planifiees'
const adresse = (route: string) => `https://vitfix.io/api/cron/${route}`
const appeler = (route: string, entetes: Record<string, string>) =>
  ROUTES[route](new NextRequest(adresse(route), { headers: entetes }))

/** Appels refusés alors que le secret est configuré côté serveur. */
const REFUSES: Array<[string, Record<string, string>]> = [
  ['sans en-tête', {}],
  ['mauvais secret', { authorization: 'Bearer autre-secret' }],
  ['même longueur, contenu différent', { authorization: `Bearer ${'x'.repeat(SECRET.length)}` }],
  ['secret sans « Bearer »', { authorization: SECRET }],
  ['« bearer » en minuscules', { authorization: `bearer ${SECRET}` }],
  ['secret prolongé', { authorization: `Bearer ${SECRET}x` }],
  ['secret dans un autre en-tête', { 'x-cron-secret': SECRET }],
]

/** Appels qui passeraient une comparaison brute avec un secret absent ou vide côté serveur. */
const SANS_SECRET_SERVEUR: Array<Record<string, string>> = [
  {}, { authorization: 'Bearer undefined' }, { authorization: 'Bearer ' }, { authorization: 'Bearer' },
]

describe.each(Object.keys(ROUTES))('GET /api/cron/%s — secret des tâches planifiées', (route) => {
  const secretAvant = process.env.CRON_SECRET
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET
    h.tables = []
  })
  afterEach(() => {
    if (secretAvant === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = secretAvant
  })

  it('en-tête envoyé par crons.yml, secret remplacé par sa valeur : 200', async () => {
    const entetes = entetesDuWorkflow('crons.yml', adresse(route), { CRON_SECRET: SECRET })
    expect(entetes).toEqual({ Authorization: `Bearer ${SECRET}` })
    const res = await appeler(route, entetes)
    expect(res.status).toBe(200)
    expect(h.tables.length).toBeGreaterThan(0)
  })

  it.each(REFUSES)('%s : 401, aucune lecture de la base', async (_cas, entetes) => {
    const res = await appeler(route, entetes)
    expect(res.status).toBe(401)
    expect(h.tables).toEqual([])
  })

  it.each([
    ['absent', undefined],
    ['vide', ''],
  ])('CRON_SECRET %s côté serveur : tout appel est refusé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = valeur
    for (const entetes of SANS_SECRET_SERVEUR) {
      expect((await appeler(route, entetes)).status).toBe(401)
    }
    expect(h.tables).toEqual([])
  })
})

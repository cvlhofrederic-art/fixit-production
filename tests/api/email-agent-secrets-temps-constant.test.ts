// @vitest-environment node
// tests/api/email-agent-secrets-temps-constant.test.ts — secrets des appels machine de l'agent e-mail (test
// d'intrusion du 18/12/2026, F12), comparés à temps constant (lib/cron/secret-brut.ts), formats d'en-tête inchangés :
//   - POST /api/email-agent/poll sans syndic_id (relève de tous les cabinets) : x-cron-key = CRON_SECRET, tel que
//     l'envoie .github/workflows/crons.yml ;
//   - POST /api/email-agent/webhook (notification Gmail Pub/Sub) : x-gmail-webhook-token = GMAIL_WEBHOOK_SECRET.
// Secret faux, vide, absent, d'une autre forme, ou absent côté serveur : 401, aucune lecture de la base.
// Échafaudage commun (mocks, builders) : ./email-agent-test-utils.ts.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { entetesDuWorkflow } from '../helpers/entetes-workflows'
import {
  GMAIL_SECRET,
  callPollPOST,
  callWebhookPOST,
  expectJson,
  makeAlfredoClassifyMock,
  makeAlfredoContextMock,
  makeAlfredoDraftMock,
  makeAlfredoPipelineMock,
  makeAuthHelperSpies,
  makeLoggerMock,
  makeLoggerSpies,
  makeMaybeSingleChain,
  makeOauthTokensMock,
  makeSanitizeContextMock,
  makeSupabaseJsMock,
  makeValidationMock,
  makeWebhookRequest,
} from './email-agent-test-utils'

const h = vi.hoisted(() => ({ tables: [] as string[] }))

// ── Mocks (factories exécutées à l'import des routes, dans callPollPOST / callWebhookPOST) ───────────────────────
const auth = makeAuthHelperSpies()
vi.mock('@/lib/auth-helpers', () => auth)
// Relève de tous les cabinets : aucune boîte connectée, la route répond 200 sans rien relever.
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      h.tables.push(table)
      return { select: async () => ({ data: [], error: null }) }
    },
  },
}))
vi.mock('@/lib/email-agent/secrets', () => ({ chargerSecretsBoites: vi.fn(async () => undefined) }))
vi.mock('@/lib/oauth/tokens', () => makeOauthTokensMock())
vi.mock('@/lib/syndic/alfredo-pipeline', () => makeAlfredoPipelineMock())
vi.mock('@/lib/syndic/alfredo-load-client-context', () => makeAlfredoContextMock())
vi.mock('@/lib/syndic/alfredo-classify', () => makeAlfredoClassifyMock())
vi.mock('@/lib/syndic/alfredo-draft', () => makeAlfredoDraftMock())
vi.mock('@/lib/ai/sanitize-context', () => makeSanitizeContextMock())
vi.mock('@/lib/validation', () => makeValidationMock())
// Webhook : client Supabase créé par la route, aucun cabinet pour l'adresse notifiée (réponse « ignored »).
const sb = makeMaybeSingleChain()
vi.mock('@supabase/supabase-js', () => makeSupabaseJsMock(sb.chain))
const logger = makeLoggerSpies()
vi.mock('@/lib/logger', () => makeLoggerMock(logger))

const SECRET_CRON = 'secret-cron-releve-de-test'
const ADRESSE_POLL = 'https://vitfix.io/api/email-agent/poll'
// Corps de crons.yml (-d '{}') : sans syndic_id, c'est la relève de tous les cabinets
const requetePoll = (entetes: Record<string, string>) =>
  new Request(ADRESSE_POLL, { method: 'POST', headers: entetes, body: '{}' })

describe('POST /api/email-agent/poll — relève de tous les cabinets (x-cron-key)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.tables = []
    vi.stubEnv('CRON_SECRET', SECRET_CRON)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('en-têtes envoyés par crons.yml, secret remplacé par sa valeur : 200, boîtes relues', async () => {
    const entetes = entetesDuWorkflow('crons.yml', ADRESSE_POLL, { CRON_SECRET: SECRET_CRON })
    expect(entetes).toEqual({ 'x-cron-key': SECRET_CRON, 'Content-Type': 'application/json' })
    const data = await expectJson(await callPollPOST(requetePoll(entetes)), 200)
    expect(data.success).toBe(true)
    expect(h.tables).toEqual(['syndic_oauth_tokens'])
  })

  const refuses: Array<[string, Record<string, string>]> = [
    ['sans en-tête', {}],
    ['mauvaise clé', { 'x-cron-key': 'autre-cle' }],
    ['même longueur, contenu différent', { 'x-cron-key': 'x'.repeat(SECRET_CRON.length) }],
    ['clé vide', { 'x-cron-key': '' }],
    ['clé prolongée', { 'x-cron-key': `${SECRET_CRON}x` }],
    ['« Bearer » + clé', { 'x-cron-key': `Bearer ${SECRET_CRON}` }],
    ['clé dans Authorization', { authorization: `Bearer ${SECRET_CRON}` }],
  ]
  it.each(refuses)('%s : 401, aucune lecture de la base', async (_cas, entetes) => {
    const res = await callPollPOST(requetePoll(entetes))
    expect(res.status).toBe(401)
    expect(h.tables).toEqual([])
  })

  it.each([
    ['absent', undefined],
    ['vide', ''],
  ])('CRON_SECRET %s côté serveur : tout appel est refusé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.CRON_SECRET
    else vi.stubEnv('CRON_SECRET', valeur)
    const sansSecret: Array<Record<string, string>> = [{}, { 'x-cron-key': '' }, { 'x-cron-key': 'undefined' }]
    for (const entetes of sansSecret) {
      expect((await callPollPOST(requetePoll(entetes))).status).toBe(401)
    }
    expect(h.tables).toEqual([])
  })
})

describe('POST /api/email-agent/webhook — jeton de la notification Pub/Sub (x-gmail-webhook-token)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sb.maybeSingle.mockResolvedValue({ data: null })
    vi.stubEnv('GMAIL_WEBHOOK_SECRET', GMAIL_SECRET)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('jeton exact : accepté, le cabinet de l’adresse notifiée est recherché', async () => {
    const data = await expectJson(await callWebhookPOST(makeWebhookRequest({ token: GMAIL_SECRET })), 200)
    expect(data.status).toBe('ignored')
    expect(sb.maybeSingle).toHaveBeenCalledTimes(1)
  })

  const refuses: Array<[string, string | undefined]> = [
    ['sans en-tête', undefined],
    ['mauvais jeton', 'autre-jeton'],
    ['même longueur, contenu différent', 'x'.repeat(GMAIL_SECRET.length)],
    ['jeton vide', ''],
    ['jeton prolongé', `${GMAIL_SECRET}x`],
    ['« Bearer » + jeton', `Bearer ${GMAIL_SECRET}`],
  ]
  it.each(refuses)('%s : 401, aucune lecture de la base', async (_cas, token) => {
    const res = await callWebhookPOST(makeWebhookRequest({ token }))
    expect(res.status).toBe(401)
    expect(sb.maybeSingle).not.toHaveBeenCalled()
  })

  it.each([
    ['absent', undefined],
    ['vide', ''],
  ])('GMAIL_WEBHOOK_SECRET %s côté serveur : tout jeton est refusé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.GMAIL_WEBHOOK_SECRET
    else vi.stubEnv('GMAIL_WEBHOOK_SECRET', valeur)
    for (const token of [undefined, '', 'undefined']) {
      expect((await callWebhookPOST(makeWebhookRequest({ token }))).status).toBe(401)
    }
    expect(sb.maybeSingle).not.toHaveBeenCalled()
  })
})

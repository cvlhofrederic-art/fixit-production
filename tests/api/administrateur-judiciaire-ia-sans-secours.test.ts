// tests/api/administrateur-judiciaire-ia-sans-secours.test.ts
//
// Décision du 18/12/2026 : aucun secours hors Anthropic pour le module Administrateur judiciaire. Ici lib/claude.ts
// n'est PAS simulé : quand Claude échoue, ni Groq ni Cerebras ne doivent être appelés (ni par la bibliothèque
// Groq, ni par un fetch vers leurs adresses). Les routes agent et outils répondent par l'erreur habituelle.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { secretsParDefaut, superAdmin } from './acces-aj-cas'

const h = vi.hoisted(() => ({
  cles: { ANTHROPIC_API_KEY: 'cle-factice' } as Record<string, string>,
  groq: vi.fn(async () => ({ choices: [{ message: { content: 'réponse Groq' } }], model: 'llama' })),
  fetch: vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response('erreur', { status: 403 })),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn(), withScope: vi.fn() }))
// Clés des modèles : celles du test. Listes des cabinets (accès et IA) : celles de l'aide commune.
vi.mock('@/lib/env', () => ({ getSecret: vi.fn(async (cle: string) => (cle.startsWith('AJ_CABINETS_') ? secretsParDefaut(cle) : (h.cles[cle] ?? ''))), getCfEnv: vi.fn(async () => ({})), validateEnv: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/supabase-server-component', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: superAdmin } }) },
  })),
}))
vi.mock('@/lib/groq', async (orig) => ({ ...(await orig<typeof import('@/lib/groq')>()), callGroqWithRetry: h.groq }))
vi.mock('@/lib/langfuse', () => ({ traceAgent: vi.fn((_p: Record<string, unknown>, fn: () => Promise<unknown>) => fn()) }))

vi.stubGlobal('fetch', h.fetch)
// Le compte simulé est reconnu comme super administrateur par son adresse dans l'accès réservé.
vi.stubEnv('ADMIN_EMAIL', 'admin@exemple.fr')
vi.stubEnv('ADMIN_EMAIL_2', '')

const agent = (await import('@/app/api/administrateur-judiciaire/agent/route')).POST
const outils = (await import('@/app/api/administrateur-judiciaire/outils/route')).POST

const post = (chemin: string, corps: unknown) =>
  new NextRequest(`http://localhost/api/administrateur-judiciaire/${chemin}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  })

const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('facture')]).toString('base64')}`

const appelsAutresQueAnthropic = () => h.fetch.mock.calls.filter(([url]) => !String(url).includes('anthropic'))

describe('module Administrateur judiciaire : aucun secours hors Anthropic', () => {
  beforeEach(() => {
    h.cles = { ANTHROPIC_API_KEY: 'cle-factice', GROQ_API_KEY: 'cle-groq', CEREBRAS_API_KEY: 'cle-cerebras' }
    h.groq.mockClear()
    h.fetch.mockClear()
  })

  it.each([
    ['agent', () => agent(post('agent', { agent: 'fixy', message: 'Bonjour' }))],
    ['outils (analyse de devis)', () => outils(post('outils', { tache: 'analyse-devis', texte: 'Devis : 100 € HT' }))],
    ['outils (projet de PV)', () => outils(post('outils', { tache: 'redaction-pv', copropriete: 'Le Clos des Vignes', resolutions: ['Approbation des comptes 2025'] }))],
    ['outils (lecture de facture)', () => outils(post('outils', { tache: 'saisie-facture', fichier: PNG }))],
  ])('%s : Claude en échec, réponse 502 sans détail interne, ni Groq ni Cerebras appelés', async (_nom, appeler) => {
    const res = await appeler()
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'ia_indisponible' })
    expect(h.fetch).toHaveBeenCalled()
    expect(h.groq).not.toHaveBeenCalled()
    expect(appelsAutresQueAnthropic()).toEqual([])
  })

  it('sans clé Anthropic mais avec Groq et Cerebras : 503 immédiat, aucun appel réseau', async () => {
    h.cles = { GROQ_API_KEY: 'cle-groq', CEREBRAS_API_KEY: 'cle-cerebras' }
    expect((await agent(post('agent', { agent: 'fixy', message: 'Bonjour' }))).status).toBe(503)
    expect((await outils(post('outils', { tache: 'analyse-devis', texte: 'Devis : 100 € HT' }))).status).toBe(503)
    expect(h.fetch).not.toHaveBeenCalled()
    expect(h.groq).not.toHaveBeenCalled()
  })
})

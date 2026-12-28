// @vitest-environment node
// tests/api/pays-de-la-fiche-agents.test.ts
//
// Agents IA (/api/btp/agent) et bulle Fixy (/api/fixy-ai) d'une société BTP : le pays est lu en base sur la fiche, avec le
// contexte, jamais pris dans la demande du navigateur (24/12/2026). Fiche sans langue ou illisible : la langue de l'écran.
// Artisan : la langue, comme avant. Le modèle est simulé : on lit les consignes qu'il reçoit.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GERANT_A, SOC_A, donnees, etat } from '../helpers/base-memoire-pointage'

const ia = vi.hoisted(() => ({ consigne: '', question: '', reglages: {} as Record<string, unknown> }))

vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/base-memoire-pointage')).supabaseMemoire }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/langfuse', () => ({ traceAgent: vi.fn((_p: unknown, suite: () => unknown) => suite()) }))
vi.mock('@/lib/auth-helpers', async (original) => {
  const base = await import('../helpers/base-memoire-pointage')
  return { ...(await original<typeof import('@/lib/auth-helpers')>()), getAuthUser: vi.fn(async () => base.etat.user) }
})
vi.mock('@/lib/ai/relais', () => ({
  iaTexteDisponible: vi.fn(async () => true),
  appelerIA: vi.fn(async (params: { messages: Array<{ content: string }> }, reglages: Record<string, unknown>) => {
    ia.consigne = params.messages[0].content
    ia.question = params.messages.at(-1)?.content ?? ''
    ia.reglages = reglages
    return { choices: [{ message: { content: JSON.stringify({ response: 'ok', actions: [] }) } }] }
  }),
}))

const { POST: agents } = await import('@/app/api/btp/agent/route')
const { POST: fixy } = await import('@/app/api/fixy-ai/route')

const FICHE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01'
const ARTISAN = { id: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e03', email: 'artisan@x.example', app_metadata: { role: 'artisan' } }

const demander = async (route: (r: NextRequest) => Promise<Response>, corps: Record<string, unknown>) => {
  ia.consigne = ''
  const res = await route(new NextRequest('https://vitfix.io/api/essai', {
    method: 'POST', headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Question', ...corps }),
  }))
  expect(res.status).toBe(200)
  return ia.consigne
}
const fiche = (language?: string, compte = SOC_A) => { etat.tables.profiles_artisan = [{ id: FICHE, user_id: compte, ...(language ? { language } : {}) }] }

beforeEach(() => {
  donnees()
  etat.user = GERANT_A
  etat.tablesAbsentes = new Set()
  etat.tables.pro_role_permissions = []
  etat.tables.bookings = []
})

describe('/api/btp/agent', () => {
  const max = (locale: string, plus: Record<string, unknown> = {}) => demander(agents, { agent: 'max', locale, ...plus })

  it('pays de la fiche, langue de l’écran', async () => {
    fiche('pt')
    expect(await max('fr')).toContain('d’une entreprise du BTP au Portugal')
    expect(await max('pt')).toContain('de uma empresa de construção em Portugal')
    fiche('fr')
    expect(await max('pt')).toContain('de uma empresa de construção em França')
    expect(await max('fr')).toContain('d’une entreprise du BTP en France')
  })

  it('un pays envoyé par le navigateur est ignoré', async () => {
    fiche('pt')
    expect(await max('fr', { pays: 'FR', country: 'FR', societe: { pays: 'FR' } })).toContain('BTP au Portugal')
  })

  // Règles vérifiées des travaux au Portugal (lib/droit-travaux-pt) et leur rappel devant la question.
  it('règles portugaises des travaux, en portugais : pour une société portugaise, jamais pour une société française', async () => {
    const REGLES = '## Obras em Portugal: regras verificadas'
    fiche('pt')
    expect(await max('pt')).toContain(REGLES)
    expect(ia.question).toMatch(/^\[Lembrete interno[\s\S]*\n\nQuestion$/)
    expect(ia.reglages).toHaveProperty('fallbackModel')
    fiche('fr')
    expect(await max('pt')).not.toContain(REGLES)
    expect(ia.question).toBe('Question')
    expect(ia.reglages).toEqual({ contexte: 'btp-agent-max' })
    // Écran en français : la question telle quelle, quel que soit le pays de la société.
    fiche('pt')
    expect(await max('fr')).not.toContain(REGLES)
    expect(ia.question).toBe('Question')
  })

  it('fiche sans langue, ou absente : la langue de l’écran', async () => {
    fiche()
    expect(await max('fr')).toContain('BTP en France')
    etat.tables.profiles_artisan = []
    expect(await max('pt')).toContain('construção em Portugal')
  })
})

describe('/api/fixy-ai', () => {
  const PORTUGAL = 'REGRAS PROFISSIONAIS PORTUGAL'
  const PORTUGAIS = 'Comunicas exclusivamente em português europeu'
  const bulle = (locale: string, context: Record<string, unknown> = {}) => demander(fixy, { artisan_id: FICHE, locale, context })

  it('société portugaise en français : règles du Portugal, réponse en français', async () => {
    fiche('pt')
    const consigne = await bulle('fr', { country: 'FR', pays: 'FR' })
    expect(consigne).toContain(PORTUGAL)
    expect(consigne).toContain('Réponds en français.')
    expect(consigne).not.toContain(PORTUGAIS)
  })

  it('société française en portugais : réponse en portugais, sans les règles du Portugal', async () => {
    fiche('fr')
    const consigne = await bulle('pt')
    expect(consigne).toContain(PORTUGAIS)
    expect(consigne).toContain('a empresa está estabelecida em França')
    expect(consigne).not.toContain(PORTUGAL)
  })

  it('écran dans la langue du pays, ou fiche sans langue : comme avant', async () => {
    for (const language of ['pt', undefined]) {
      fiche(language)
      const consigne = await bulle('pt')
      expect(consigne).toContain(PORTUGAIS)
      expect(consigne).toContain(PORTUGAL)
    }
    fiche('fr')
    const francaise = await bulle('fr')
    fiche()
    expect(await bulle('fr')).toBe(francaise)
    expect(francaise).not.toMatch(/PORTUGAL|établie au Portugal/)
  })

  it('artisan : la langue de l’écran, quelle que soit sa fiche', async () => {
    etat.user = ARTISAN as typeof etat.user
    fiche('pt', ARTISAN.id)
    expect(await bulle('fr')).not.toContain(PORTUGAL)
    fiche('fr', ARTISAN.id)
    expect(await bulle('pt')).toContain(PORTUGAL)
  })
})

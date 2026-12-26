// @vitest-environment node
// tests/api/pays-de-la-fiche.test.ts
//
// Côté serveur, le pays d'une société BTP est lu sur sa fiche, jamais reçu du navigateur ; la langue de l'écran ne le
// remplace que si la fiche est illisible (24/12/2026). L'artisan garde sa règle : la langue, sans lecture de plus.
// La fiche Obra de l'appli d'équipe : tests/api/btp-documents-obra.test.ts. Les agents : tests/api/pays-de-la-fiche-agents.test.ts.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GROQ_MODEL_PRIMARY } from '@/lib/constants'
import { LEMBRETE_OBRAS_PT } from '@/lib/droit-travaux-pt'
import type { FauxBase } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; app_metadata?: Record<string, unknown> },
  appelerIA: vi.fn(),
  iaDisponible: vi.fn(),
}))
vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})
vi.mock('@/lib/ai/relais', () => ({ appelerIA: h.appelerIA, iaTexteDisponible: h.iaDisponible }))

const { POST: comptable } = await import('@/app/api/comptable-ai/route')
const { POST: materiaux } = await import('@/app/api/materiaux-ai/route')
const { POST: btp } = await import('@/app/api/btp/route')
const { lirePaysDeLaSociete } = await import('@/lib/btp/pays-societe-serveur')
const { fauxSupabase, nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const ARTISAN = '7c9e6679-7425-40de-944b-e07fc1f90ae7'

const appeler = async (route: (r: NextRequest) => Promise<Response>, corps: unknown, cookie = '') => {
  const res = await route(new NextRequest('https://vitfix.io/api/essai', {
    method: 'POST', headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}
/** Consignes reçues par le modèle, tous appels confondus. */
const consignes = () => JSON.stringify(h.appelerIA.mock.calls)

/** Bloc « pays » des consignes du comptable. */
const FISCALITE = { PT: /fiscalité portugaise \(AT/, FR: /fiscalité française \(URSSAF/ }

const societe = (language?: string) => {
  h.user = { id: SOCIETE, app_metadata: { role: 'pro_societe', pro_team_role: 'GERANT' } }
  h.base.lignes.profiles_artisan = [{ id: 'fiche', user_id: SOCIETE, company_name: 'Essai', ...(language ? { language } : {}) }]
}

beforeEach(() => {
  h.base = nouvelleBase()
  h.user = null
  h.appelerIA.mockReset().mockResolvedValue({ choices: [{ message: { content: 'Réponse' } }] })
  h.iaDisponible.mockReset().mockResolvedValue(true)
})

describe('lecture du pays de la société', () => {
  const lire = () => lirePaysDeLaSociete(fauxSupabase(h.base) as never, SOCIETE)

  it('pays de la fiche ; inconnu si elle manque, est en double ou illisible', async () => {
    expect(await lire()).toBeNull()
    societe('pt')
    expect(await lire()).toBe('PT')
    societe('fr')
    expect(await lire()).toBe('FR')
    h.base.lignes.profiles_artisan = [{ user_id: SOCIETE, language: 'pt' }, { user_id: SOCIETE, language: 'fr' }]
    expect(await lire()).toBeNull()
    societe('pt')
    h.base.erreurs = [{ table: 'profiles_artisan', operation: 'select', erreur: { code: '42501', message: 'refus' } }]
    expect(await lire()).toBeNull()
  })
})

describe('comptable IA', () => {
  const demander = (locale: string, financialContext: Record<string, unknown> = {}) =>
    appeler(comptable, { message: 'Quel est mon résultat ?', locale, financialContext })

  it('société portugaise en français : fiscalité portugaise, réponse demandée en français', async () => {
    societe('pt')
    const { status, json } = await demander('fr')
    expect(status).toBe(200)
    expect(consignes()).toMatch(FISCALITE.PT)
    expect(consignes()).not.toMatch(FISCALITE.FR)
    expect(consignes()).toMatch(/réponds en français/i)
    expect(String(json.response)).toContain('contabilista')
  })

  it('société française en portugais : fiscalité française, réponse demandée en portugais', async () => {
    societe('fr')
    await demander('pt')
    expect(consignes()).toMatch(FISCALITE.FR)
    expect(consignes()).not.toMatch(FISCALITE.PT)
    expect(consignes()).toMatch(/réponds en português europeu/)
  })

  it('le rappel des règles portugaises ne suit que la question d’une société portugaise', async () => {
    const question = () => h.appelerIA.mock.lastCall?.[0].messages.at(-1).content
    societe('fr')
    await demander('pt')
    expect(question()).toBe('Quel est mon résultat ?')
    societe('pt')
    await demander('pt')
    expect(question()).toBe(`Quel est mon résultat ?\n\n${LEMBRETE_OBRAS_PT}`)
  })

  // Les règles portugaises se lisent aussi sur un écran en français : le petit modèle de Groq s'y trompe autant.
  it.each([
    ['portugaise', 'fr', 'pt', true],
    ['portugaise', 'pt', 'pt', true],
    ['française', 'pt', 'fr', true],
    ['française', 'fr', 'fr', false],
  ])('société %s, écran en %s : repli sur le petit modèle écarté dès que le Portugal est en jeu', async (_societe, locale, pays, ecarte) => {
    societe(pays)
    await demander(locale)
    const prudence = ecarte ? { fallbackModel: GROQ_MODEL_PRIMARY, budgetMs: 55_000 } : {}
    expect(h.appelerIA.mock.lastCall?.[1]).toEqual({ contexte: 'comptable-ai', ...prudence })
  })

  it('le pays annoncé par le navigateur est ignoré ; fiche illisible : la langue', async () => {
    societe('pt')
    await demander('fr', { country: 'FR' })
    expect(consignes()).toMatch(FISCALITE.PT)
    expect(consignes()).not.toMatch(FISCALITE.FR)
    h.appelerIA.mockClear()
    societe()
    await demander('fr', { country: 'PT' })
    expect(consignes()).toMatch(FISCALITE.FR)
  })

  it('sans IA : la réponse de secours suit aussi le pays de la fiche', async () => {
    h.iaDisponible.mockResolvedValue(false)
    societe('pt')
    const portugaise = await demander('fr', { annualCAHT: 1000 })
    expect(String(portugaise.json.response)).toContain('IRC')
    societe('fr')
    const francaise = await demander('pt', { annualCAHT: 1000 })
    expect(String(francaise.json.response)).not.toContain('IRC')
  })

  it('artisan : la langue décide, sa fiche n’est pas lue pour son pays', async () => {
    h.user = { id: ARTISAN, app_metadata: { role: 'artisan' } }
    h.base.lignes.profiles_artisan = [{ id: 'fiche', user_id: ARTISAN, language: 'pt' }]
    await demander('fr', { country: 'FR' })
    expect(consignes()).toMatch(FISCALITE.FR)
    expect(consignes()).not.toMatch(FISCALITE.PT)
    expect(requetes(h.base, 'profiles_artisan')).toHaveLength(0)
  })
})

describe('assistant matériaux', () => {
  const chercher = (corps: Record<string, unknown>) => appeler(materiaux, { mode: 'project', ...corps })
  beforeEach(() => {
    societe('pt')
    h.appelerIA.mockResolvedValue({ choices: [{ message: { content: '[{"name":"Essai","qty":1,"unit":"u","category":"Essai"}]' } }] })
  })

  it('marché du pays reçu, textes dans la langue de l’écran', async () => {
    await chercher({ query: 'Essai un', locale: 'fr', pays: 'PT' })
    expect(consignes()).toMatch(/Portugal/)
    expect(consignes()).not.toMatch(/Castorama/)
    expect(consignes()).toMatch(/LANGUE DE LA RÉPONSE/)
    expect(consignes()).not.toMatch(/NUNCA em francês/)
    h.appelerIA.mockClear()
    await chercher({ query: 'Essai deux', locale: 'pt', pays: 'FR' })
    expect(consignes()).toMatch(/France/)
    expect(consignes()).not.toMatch(/Maxmat/)
    expect(consignes()).toMatch(/LÍNGUA DA RESPOSTA/)
  })

  it('sans pays reçu (artisan) ou pays inconnu : la langue, sans consigne ajoutée', async () => {
    await chercher({ query: 'Essai trois', locale: 'pt' })
    const sansPays = consignes()
    expect(sansPays).toMatch(/Portugal/)
    expect(sansPays).toMatch(/NUNCA em francês/)
    expect(sansPays).not.toMatch(/LANGUE DE LA RÉPONSE|LÍNGUA DA RESPOSTA/)
    h.appelerIA.mockClear()
    await chercher({ query: 'Essai quatre', locale: 'fr', pays: 'ES' })
    expect(consignes()).toMatch(/en France/)
  })
})

describe('équipe habituelle d’un chantier sans code postal : jours passés gardés selon les fériés du pays', () => {
  const M1 = 'd4d4d4d4-0000-4000-8000-000000000001'
  const M2 = 'd4d4d4d4-0000-4000-8000-000000000002'
  const OBRA = 'a1a1a1a1-0000-4000-8000-000000000001'
  /** Jours figés du 30 novembre au 1er décembre 2026, férié au Portugal seulement. */
  const figes = async (langue: string) => {
    h.base.lignes.chantiers_btp = [{ id: OBRA, owner_id: h.user?.id, titre: 'Essai', statut: 'En cours', date_debut: '2026-11-30', code_postal: null, membres_ids: [M1], equipe_par_jour: {} }]
    h.base.lignes.membres_btp = [M1, M2].map(id => ({ id, owner_id: h.user?.id }))
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-02T10:00:00Z') })
    try {
      const { status } = await appeler(btp, { table: 'chantiers_btp', action: 'update', id: OBRA, data: { membres_ids: [M1, M2] } }, `locale=${langue}`)
      expect(status).toBe(200)
    } finally {
      vi.useRealTimers()
    }
    const ecrit = requetes(h.base, 'chantiers_btp', 'update').slice(-1)[0].valeur as { equipe_par_jour: Record<string, unknown> }
    return Object.keys(ecrit.equipe_par_jour)
  }

  it('société : la fiche ; illisible, la langue', async () => {
    societe('pt')
    expect(await figes('fr')).toEqual(['2026-11-30'])
    societe('fr')
    expect(await figes('pt')).toEqual(['2026-11-30', '2026-12-01'])
    societe()
    expect(await figes('pt')).toEqual(['2026-11-30'])
  })

  it('autre métier : la langue, comme avant', async () => {
    h.user = { id: ARTISAN, app_metadata: { role: 'artisan' } }
    h.base.lignes.profiles_artisan = [{ user_id: ARTISAN, language: 'pt' }]
    expect(await figes('fr')).toEqual(['2026-11-30', '2026-12-01'])
  })
})

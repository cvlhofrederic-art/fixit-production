// @vitest-environment node
// tests/api/dce-analyse-acces-bornes.test.ts
//
// POST /api/dce-analyse — constat F16 du test d'intrusion simulé du 18/12/2026 : tout compte connecté, client compris,
// lançait une génération de 8 000 jetons (jusqu'à 90 s), et les lots, références et qualifications n'avaient aucune
// borne. L'analyse est réservée aux sociétés BTP (seul écran appelant : Sous-traitance DC4, au menu de la société), et
// le corps est lu par un schéma Zod borné. La demande de l'écran passe comme avant. Le modèle est simulé
// (lib/ai/relais) ; données fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Message = { role: string; content: string }

const h = vi.hoisted(() => ({
  user: null as null | { id: string; app_metadata: Record<string, unknown> },
  appels: [] as Array<{ messages: Message[] }>,
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/ai/relais', () => ({
  iaTexteDisponible: vi.fn(async () => true),
  appelerIA: vi.fn(async (opts: { messages: Message[] }) => {
    h.appels.push(opts)
    return { choices: [{ message: { content: '{"analyseMarche":{"analyse":"Marché de couverture"}}' } }], usage: { total_tokens: 42 } }
  }),
}))

const { POST } = await import('@/app/api/dce-analyse/route')

const compte = (role: string) => ({ id: 'd4c3b2a1-0000-4000-8000-000000000001', app_metadata: { role } })

/** La demande telle que l'écran Sous-traitance DC4 l'envoie : lots saisis un par ligne (champ « designation »). */
const demandeEcran = (sur: Record<string, unknown> = {}) => ({
  country: 'FR', projectType: 'Couverture/Étanchéité', projectDescription: 'Réfection de la toiture d’un gymnase',
  budget: 50000, deadline: '2026-12-31',
  lots: [{ numero: '1', designation: 'Lot 1 - Couverture' }, { numero: '2', designation: 'Lot 2 - Zinguerie' }],
  ...sur,
})

const analyser = async (corps: unknown) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/dce-analyse', {
    method: 'POST',
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}

beforeEach(() => {
  h.user = compte('pro_societe')
  h.appels = []
})

describe('accès : sociétés BTP seulement', () => {
  it.each(['client', 'particulier', 'artisan', 'syndic', 'coproprio', ''])('rôle %j : 403, aucun appel au modèle', async (role) => {
    h.user = compte(role)
    const res = await analyser(demandeEcran())
    expect(res.status).toBe(403)
    expect(res.json.error).toBe('Réservé aux comptes de société')
    expect(h.appels).toHaveLength(0)
  })

  it.each(['pro_societe', 'super_admin'])('rôle %s : 200, analyse rendue', async (role) => {
    h.user = compte(role)
    const res = await analyser(demandeEcran())
    expect(res.status).toBe(200)
    expect(res.json.analysis).toEqual({ analyseMarche: { analyse: 'Marché de couverture' } })
    expect(h.appels).toHaveLength(1)
  })

  it('sans session : 401, aucun appel au modèle', async () => {
    h.user = null
    expect((await analyser(demandeEcran())).status).toBe(401)
    expect(h.appels).toHaveLength(0)
  })
})

describe('corps lu par un schéma borné', () => {
  it('demande de l’écran : 200, description et pays repris dans le prompt', async () => {
    const res = await analyser(demandeEcran())
    expect(res.status).toBe(200)
    expect(res.json.meta).toMatchObject({ country: 'FR', lotsCount: 2 })
    const prompt = h.appels[0].messages[0].content
    expect(prompt).toContain('Réfection de la toiture d’un gymnase')
    expect(prompt).toContain('Pays : France')
  })

  it('données d’entreprise à leurs bornes (20 références de 300 caractères, 20 qualifications de 200) : 200, reprises dans le prompt', async () => {
    const references = Array.from({ length: 20 }, (_, i) => `Référence ${i + 1} `.padEnd(300, 'r'))
    const qualifications = Array.from({ length: 20 }, (_, i) => `Qualification ${i + 1} `.padEnd(200, 'q'))
    const res = await analyser(demandeEcran({ companyData: { raisonSociale: 'Société Exemple', references, qualifications } }))
    expect(res.status).toBe(200)
    const prompt = h.appels[0].messages[0].content
    for (const texte of [...references, ...qualifications]) expect(prompt).toContain(texte)
  })

  const refus: Array<[string, Record<string, unknown>, RegExp]> = [
    ['une référence de 301 caractères', { companyData: { references: ['r'.repeat(301)] } }, /^companyData invalide/],
    ['21 références', { companyData: { references: Array.from({ length: 21 }, () => 'Gymnase municipal') } }, /^companyData invalide/],
    ['une qualification de 201 caractères', { companyData: { qualifications: ['q'.repeat(201)] } }, /^companyData invalide/],
    ['21 qualifications', { companyData: { qualifications: Array.from({ length: 21 }, () => 'Qualibat 3194') } }, /^companyData invalide/],
    ['une raison sociale de 201 caractères', { companyData: { raisonSociale: 's'.repeat(201) } }, /^companyData invalide/],
    ['un intitulé de lot de 301 caractères', { lots: [{ numero: '1', intitule: 'i'.repeat(301) }] }, /^lots requis/],
    ['51 lots', { lots: Array.from({ length: 51 }, (_, i) => ({ numero: String(i + 1), intitule: 'Lot' })) }, /^lots requis/],
    ['aucun lot', { lots: [] }, /^lots requis/],
    ['une description de 5 001 caractères', { projectDescription: 'd'.repeat(5001) }, /^projectDescription requis/],
    ['un type de projet de 201 caractères', { projectType: 't'.repeat(201) }, /^projectType requis/],
    ['31 documents', { documents: Array.from({ length: 31 }, () => 'CCTP.pdf') }, /^documents invalide/],
    ['un nom de document de 201 caractères', { documents: ['n'.repeat(201)] }, /^documents invalide/],
    ['un pays inconnu', { country: 'ES' }, /^country requis/],
    ['un budget nul', { budget: 0 }, /^budget requis/],
  ]
  it.each(refus)('%s : 400, aucun appel au modèle', async (_cas, sur, message) => {
    const res = await analyser(demandeEcran(sur))
    expect(res.status).toBe(400)
    expect(res.json.error).toMatch(message)
    expect(h.appels).toHaveLength(0)
  })

  it('corps qui n’est pas un objet : 400, aucun appel au modèle', async () => {
    const res = await analyser([demandeEcran()])
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('Corps de requête invalide')
    expect(h.appels).toHaveLength(0)
  })
})

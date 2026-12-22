// @vitest-environment node
// tests/api/analyse-devis-client-bornes.test.ts
//
// POST /api/client/analyse-devis — constat F6 du test d'intrusion simulé du 18/12/2026 : le corps n'était pas validé ;
// le texte du document avait un minimum (10 caractères) mais aucun maximum, et il part jusqu'à trois fois au modèle
// (préparation, analyse, extraction) : la facture d'IA se gonflait à volonté. Le corps est désormais lu par un schéma
// Zod (texte de 30 000 caractères au plus, message en français, aucun appel au modèle au-delà), et un plafond par
// compte (20 analyses par heure) s'ajoute à la limite par adresse IP. Le devis transmis par l'écran client
// (ClientAnalyseSection) passe comme avant. Le modèle est simulé (lib/ai/relais) ; données fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Message = { role: string; content: string }

const h = vi.hoisted(() => ({
  user: null as null | { id: string; app_metadata: Record<string, unknown> },
  appels: [] as Array<{ messages: Message[] }>,
  limites: [] as Array<{ cle: string; limite: number; fenetre: number }>,
  clesRefusees: [] as string[],
}))

vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async (cle: string, limite: number, fenetre: number) => {
    h.limites.push({ cle, limite, fenetre })
    return !h.clesRefusees.some((refusee) => cle.startsWith(refusee))
  }),
  getClientIP: vi.fn(() => '203.0.113.7'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: { from: () => ({ insert: vi.fn(async () => ({ error: null })) }) },
}))
vi.mock('@/lib/ai/relais', () => ({
  iaTexteDisponible: vi.fn(async () => true),
  // Même réponse à chaque appel : l'extraction JSON d'un devis ordinaire.
  appelerIA: vi.fn(async (opts: { messages: Message[] }) => {
    h.appels.push(opts)
    const extraction = '{"artisan_nom":"Plomberie Martin","mentions_presentes":[],"mentions_manquantes":[]}'
    return { choices: [{ message: { content: extraction } }], model: 'modele-simule', usage: { total_tokens: 30 } }
  }),
  fluxIA: vi.fn(),
}))

const { POST } = await import('@/app/api/client/analyse-devis/route')

const COMPTE = 'c1e2a3b4-0000-4000-8000-000000000001'

/** Texte d'un devis ordinaire, tel que l'écran client le transmet après lecture du PDF. */
const DEVIS = 'Devis n° 12\nPlomberie Martin\nRemplacement du chauffe-eau\nTotal : 1 200,00 €\nValable 30 jours'

/** Texte de 30 000 caractères tout juste (la borne), qui ne commence ni ne finit par un blanc. */
const DOCUMENT_A_LA_BORNE = 'Pose de carrelage au sol, fourniture comprise : 35,00 € le m².\n'.repeat(500).slice(0, 30_000)

const analyser = async (corps: unknown) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/client/analyse-devis', {
    method: 'POST',
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}

beforeEach(() => {
  h.user = { id: COMPTE, app_metadata: { role: 'client' } }
  h.appels = []
  h.limites = []
  h.clesRefusees = []
})

describe('texte du document : 30 000 caractères au plus', () => {
  it('devis transmis par l’écran (texte et nom du fichier) : 200, analyse rendue comme avant', async () => {
    const res = await analyser({ content: DEVIS, filename: 'devis-plomberie.pdf' })
    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ success: true, extracted: { artisan_nom: 'Plomberie Martin' } })
    // Texte déjà propre : analyse et extraction, sans préparation.
    expect(h.appels).toHaveLength(2)
    expect(h.appels.every((a) => a.messages[1].content.includes(DEVIS))).toBe(true)
    expect(h.appels.some((a) => a.messages[1].content.includes('\'devis-plomberie.pdf\''))).toBe(true)
  })

  it('texte de 30 000 caractères tout juste : accepté, transmis en entier au modèle', async () => {
    expect(DOCUMENT_A_LA_BORNE).toHaveLength(30_000)
    const res = await analyser({ content: DOCUMENT_A_LA_BORNE })
    expect(res.status).toBe(200)
    expect(h.appels.length).toBeGreaterThanOrEqual(2)
    expect(h.appels.every((a) => a.messages[1].content.includes(DOCUMENT_A_LA_BORNE))).toBe(true)
  })

  it.each([
    ['30 001 caractères', DOCUMENT_A_LA_BORNE + 'x'],
    ['un million de caractères', 'a'.repeat(1_000_000)],
  ])('texte de %s : 400 avec un message en français, aucun appel au modèle', async (_cas, content) => {
    const res = await analyser({ content, filename: 'devis.pdf' })
    expect(res.status).toBe(400)
    expect(res.json.error).toBe(
      'Document trop long pour l’analyse (30 000 caractères au plus) : importez seulement les pages du devis ou de la facture.',
    )
    expect(h.appels).toHaveLength(0)
  })

  it.each([
    ['trop court', { content: '  court  ' }],
    ['absent', {}],
    ['qui n’est pas un texte', { content: 42 }],
  ])('texte %s : 400 « Contenu du document trop court ou vide », aucun appel au modèle', async (_cas, corps) => {
    const res = await analyser(corps)
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('Contenu du document trop court ou vide')
    expect(h.appels).toHaveLength(0)
  })

  const corpsInvalides: Array<[string, unknown]> = [
    ['nom de fichier de 501 caractères', { content: DEVIS, filename: 'f'.repeat(501) }],
    ['« stream » qui n’est pas un booléen', { content: DEVIS, stream: 'oui' }],
    ['corps qui n’est pas un objet', [DEVIS]],
  ]
  it.each(corpsInvalides)('%s : 400 « Requête invalide », aucun appel au modèle', async (_cas, corps) => {
    const res = await analyser(corps)
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('Requête invalide')
    expect(h.appels).toHaveLength(0)
  })
})

describe('plafond par compte, en plus de la limite par adresse IP', () => {
  it('deux compteurs : 8 par minute pour l’adresse IP, 20 par heure pour le compte', async () => {
    await analyser({ content: DEVIS })
    expect(h.limites).toEqual([
      { cle: 'analyse-devis-client:203.0.113.7', limite: 8, fenetre: 60_000 },
      { cle: `analyse-devis-client-compte:${COMPTE}`, limite: 20, fenetre: 60 * 60_000 },
    ])
  })

  it('plafond du compte atteint : 429 avec un message en français, aucun appel au modèle', async () => {
    h.clesRefusees = ['analyse-devis-client-compte:']
    const res = await analyser({ content: DEVIS })
    expect(res.status).toBe(429)
    expect(res.json.error).toBe('Limite de 20 analyses par heure atteinte. Réessayez plus tard.')
    expect(h.appels).toHaveLength(0)
  })

  it('une demande refusée (texte trop long) ne consomme pas le plafond du compte', async () => {
    await analyser({ content: DOCUMENT_A_LA_BORNE + 'x' })
    expect(h.limites.map((l) => l.cle)).toEqual(['analyse-devis-client:203.0.113.7'])
  })
})

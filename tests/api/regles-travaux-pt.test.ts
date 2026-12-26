// @vitest-environment node
// tests/api/regles-travaux-pt.test.ts — règles portugaises des travaux dans les textes envoyés à l'IA.
//
// Analyse des orçamentos du syndic, Fixy et analyse des appels d'offres : ils disaient le taux de 6 % réservé à la
// réhabilitation urbaine, le titre de l'entrepreneur exigé à partir de 16 750 €, et les classes d'alvará d'avant 2022.
// Règles et textes officiels : lib/droit-travaux-pt.ts (assistant comptable : tests/api/comptable-ai-pt.test.ts). Seuls
// `fetch` et la base sont simulés. Données fictives.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { IVA_OBRAS_PT, TITULO_EMPREITEIRO_PT } from '@/lib/droit-travaux-pt'
import type { AnalyseScores } from '@/lib/analyse-devis-scoring'
import { GERANT_A, SOC_A, donnees, etat } from '../helpers/base-memoire-pointage'
import { installerFetchIA, poserCles, reponseOpenAI, retirerWorkersAI, versGroq } from '../helpers/faux-fournisseurs-ia'
import { regrasFalsasEm } from '../helpers/regras-falsas-obras-pt'

vi.mock('@/lib/env', async () => (await import('../helpers/faux-fournisseurs-ia')).envAvecWorkersAI())
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/base-memoire-pointage')).supabaseMemoire }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (original) => {
  const base = await import('../helpers/base-memoire-pointage')
  return { ...(await original<typeof import('@/lib/auth-helpers')>()), getAuthUser: vi.fn(async () => base.etat.user) }
})

const { POST: analyseDevis } = await import('@/app/api/syndic/analyse-devis/route')
const { POST: fixy } = await import('@/app/api/fixy-ai/route')
const { POST: analyseDce } = await import('@/app/api/dce-analyse/route')

const FICHE_SOCIETE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01'
const FICHE_ARTISAN = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e02'
const compte = (role: string) => ({ id: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e03', email: `${role}@x.example`, app_metadata: { role } })
const ARTISAN = compte('artisan')

/** Règle portugaise des travaux dans un texte français. */
const REGLE_PORTUGAISE = /IMPIC|verba 2\.|Lista I|travaux_batiment/

type Route = (req: NextRequest) => Promise<Response>

/** Appelle la route avec cette demande et rend sa réponse et le message système de chaque appel à l'IA. */
async function demander(route: Route, corps: Record<string, unknown>, extraction = '{}') {
  const appels = installerFetchIA((_url, envoi) => reponseOpenAI(JSON.stringify(envoi.messages).includes('extrator de dados') ? extraction : '{"analyseMarche":{}}'))
  const res = await route(new NextRequest('https://vitfix.io/api/x', {
    method: 'POST', headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
  }))
  expect(res.status).toBe(200)
  const prompts = versGroq(appels).map(a => (a.corps.messages as Array<{ content: string }>)[0].content)
  return { prompts, json: await res.json() as Record<string, unknown> }
}

let remettreCles: () => void

beforeEach(() => {
  donnees()
  etat.tables.profiles_artisan = [{ id: FICHE_SOCIETE, user_id: SOC_A }, { id: FICHE_ARTISAN, user_id: ARTISAN.id }]
  etat.tables.pro_role_permissions = []
  etat.tables.analyses_devis = []
  etat.tablesAbsentes = new Set()
  etat.ecritures = []
  remettreCles = poserCles({ claude: false })
})

afterEach(() => {
  remettreCles()
  retirerWorkersAI()
  vi.unstubAllGlobals()
})

describe('analyse des orçamentos du syndic', () => {
  const OBRA = 'Orçamento ORC-2026-1. Pintura do hall do prédio. 1 Serviço 1 200,00 € 1 200,00 €.'
  const LIMPEZA = 'Orçamento ORC-2026-2. Limpeza semanal das partes comuns. 1 Mês 250,00 € 250,00 €.'
  const analisar = (content: string, extraido = '{}', locale = 'pt') => {
    etat.user = compte('syndic') as typeof etat.user
    return demander(analyseDevis, { content, locale }, extraido)
  }
  const criterioTitulo = (json: Record<string, unknown>) => (json.scores as AnalyseScores).conformite.details.find(c => c.id === 'alvara')?.status

  it('consignes : règles communes de l’IVA et du titre, sans seuil de montant ; services sans travaux à part', async () => {
    const { prompts: [analise, extracao] } = await analisar(OBRA)
    expect(analise).toContain(TITULO_EMPREITEIRO_PT)
    expect(analise).toContain(IVA_OBRAS_PT)
    expect(analise).toContain('- IVA Portugal :\n')
    expect(analise).toContain('- Para fazer obras, precisa de alvará ou certificado do IMPIC, como uma sociedade.')
    expect(analise).toContain('**Serviços que não são obras** (limpeza das partes comuns, manutenção de jardins,')
    expect(analise).toContain('pedir o número e confirmar a empresa no site do IMPIC antes de recusar : nas obras sem licença nem comunicação prévia, é o dono da obra que verifica o título')
    // Entretien d'ascenseur : inscription à la DGEG (Lei n.º 65/2013). Entretien d'une chaudière ou d'un climatiseur : aucune
    // obra (information vinculativa 16132, § 23). Pas de titre de l'IMPIC à réclamer.
    for (const consigne of [analise, extracao]) {
      expect(consigne).toContain('manutenção corrente de caldeiras ou ar condicionado, manutenção ou reparação de elevadores')
    }
    expect(extracao).toMatch(/"travaux_batiment": "boolean : true se o documento incluir alguma obra num imóvel .* ; false se só tiver serviços sem obra /)
    expect(extracao).toContain('"Certificado de empreiteiro"')
    expect(regrasFalsasEm(`${analise}\n${extracao}`)).toEqual([])
  })

  it('travaux de 1 200 € sans titre : le score le signale et le message le demande', async () => {
    const { json } = await analisar(OBRA, '{"montant_ht":1200,"travaux_batiment":true}')
    expect(criterioTitulo(json)).toBe('missing')
    expect((json.scores as AnalyseScores).messages_negociation.join('\n')).toContain('Número do alvará ou do certificado de empreiteiro (IMPIC, Lei 41/2015)')
  })

  it.each([
    ['extraction réussie', '{"montant_ht":250,"travaux_batiment":false}'],
    ['extraction en échec', 'resposta ilegível'],
  ])('nettoyage, %s : aucun titre demandé', async (_cas, extraido) => {
    const { json } = await analisar(LIMPEZA, extraido)
    expect(criterioTitulo(json)).toBe('na')
    expect((json.scores as AnalyseScores).messages_negociation.join('\n')).not.toMatch(/alvará|certificado/i)
  })

  it('en français : aucune règle portugaise', async () => {
    const { prompts } = await analisar('Devis de peinture du hall, 1 200 € HT.', '{}', 'fr')
    expect(prompts).toHaveLength(2)
    // La consigne française interdit déjà de citer l'alvará.
    for (const prompt of prompts) expect(prompt).not.toMatch(REGLE_PORTUGAISE)
  })
})

describe('Fixy', () => {
  const PROS = [['société', FICHE_SOCIETE, GERANT_A], ['artisan', FICHE_ARTISAN, ARTISAN]] as const
  const demanderAFixy = (fiche: string, user: unknown, locale: string) => {
    etat.user = user as typeof etat.user
    return demander(fixy, { message: 'Olá', artisan_id: fiche, context: { aujourdhui: '2026-12-23' }, locale })
  }

  it.each(PROS)('en portugais, %s : titre de l’entrepreneur et IVA des travaux selon la règle commune', async (_cas, fiche, user) => {
    const { prompts: [prompt] } = await demanderAFixy(fiche, user, 'pt')
    expect(prompt).toContain(`- Empreiteiros: ${TITULO_EMPREITEIRO_PT}`)
    expect(prompt).toContain(`- IVA nas obras: ${IVA_OBRAS_PT}`)
    expect(regrasFalsasEm(prompt)).toEqual([])
  })

  it.each(PROS)('en français, %s : aucune règle portugaise', async (_cas, fiche, user) => {
    const { prompts: [prompt] } = await demanderAFixy(fiche, user, 'fr')
    expect(prompt).not.toMatch(REGLE_PORTUGAISE)
  })
})

describe('analyse des appels d’offres publics', () => {
  const analisarDce = (country: string) => {
    etat.user = compte('pro_societe') as typeof etat.user
    return demander(analyseDce, {
      country, projectType: 'Cobertura', projectDescription: 'Reparação da cobertura de uma escola', budget: 50_000, deadline: '2027-03-31',
      lots: [{ numero: '1', designation: 'Cobertura' }],
    })
  }

  it('Portugal : classes de la Portaria n.º 212/2022, certificado admis jusqu’à 40 000 €', async () => {
    const { prompts: [prompt] } = await analisarDce('PT')
    expect(prompt).toContain('Classes: 1 (≤200k€), 2 (≤400k€), 3 (≤800k€), 4 (≤1,6M€), 5 (≤3,2M€)...')
    expect(prompt).toContain('certificado de empreiteiro de obras públicas, só até 40 000 € e nas subcategorias do anexo II da Lei n.º 41/2015')
    expect(regrasFalsasEm(prompt)).toEqual([])
  })

  it('France : aucune règle portugaise', async () => {
    const { prompts: [prompt] } = await analisarDce('FR')
    expect(prompt).not.toMatch(REGLE_PORTUGAISE)
  })
})

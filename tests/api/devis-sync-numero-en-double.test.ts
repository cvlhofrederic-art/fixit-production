// POST /api/devis/sync — filet « numéro en double » pour les sociétés BTP (constat api-coeur-11 de l'audit des
// fondations BTP du 11/11/2026, suite de documents-cycle-1).
//
// Avant : quand le document arrivait avec son identifiant stable, la ligne existante était cherchée par cet
// identifiant ; une AUTRE ligne du compte portant le même numéro n'était jamais vue. Le test d'origine
// (tests/api/devis-sync.test.ts) passait grâce à une recherche simulée qui ignorait les filtres. L'enregistrement
// échouait ensuite sur la contrainte UNIQUE (numero, artisan_user_id) : erreur 500 « Sync failed ».
// Désormais (société BTP) : le nouveau document est refusé (409 numero_collision, message en français), le document
// qui porte déjà le numéro n'est ni écrasé ni renuméroté, et rien n'est écrit.
//
// Base simulée fidèle : chaque filtre (eq, neq, in, limit) est appliqué, et l'upsert respecte la clé de conflit et la
// contrainte UNIQUE (numero, artisan_user_id) des tables devis et factures (migration 087).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SimulationDevisSync } from '../helpers/simulation-devis-sync'

type Ligne = Record<string, unknown>

const simu = vi.hoisted(() => ({
  tables: {}, ecritures: [], lectures: [], utilisateur: null, avantEcriture: null,
}) as SimulationDevisSync)
// simu.avantEcriture : course, écriture d'un autre envoi entre le contrôle du numéro et l'enregistrement.

vi.mock('@/lib/supabase-server', async () => (await import('../helpers/simulation-devis-sync')).supabaseServeurSimule(simu))
vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => simu.utilisateur))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

const COMPTE = '00000000-0000-4000-8000-0000000000c1'
const FICHE = '00000000-0000-4000-8000-0000000000c2'
const ID_EXISTANT = '6f1c2a34-0000-4000-8000-0000000000b1'
const ID_NOUVEAU = '6f1c2a34-0000-4000-8000-0000000000a1'
const NUMERO = 'FACT-2026-012'

const FACTURE_EXISTANTE: Ligne = {
  id: ID_EXISTANT, artisan_user_id: COMPTE, artisan_id: FICHE, numero: NUMERO, status: 'pending',
  client_name: 'Client B', raw_data: { id: ID_EXISTANT, docNumber: NUMERO, clientName: 'Client B' }, content_hash: null,
}

const facture = (sur: Ligne = {}): Ligne => ({
  id: ID_NOUVEAU, docType: 'facture', docNumber: NUMERO, status: 'envoye', clientName: 'Client A',
  lines: [{ id: 1, description: 'Ravalement', qty: 1, unit: 'f', priceHT: 2000, tvaRate: 20, totalHT: 2000 }],
  ...sur,
})

async function synchroniser(docType: 'facture' | 'devis', doc: Ligne) {
  const { POST } = await import('@/app/api/devis/sync/route')
  const res = await POST(new Request('http://localhost:3000/api/devis/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
    body: JSON.stringify({ docType, artisanId: FICHE, doc }),
  }) as never)
  return { status: res.status, corps: await res.json() as Record<string, unknown> }
}

beforeEach(() => {
  delete process.env.DOC_HASH_SECRET
  simu.ecritures.length = 0
  simu.tables = {
    profiles_artisan: [{ id: FICHE, user_id: COMPTE }],
    pro_team_members: [],
    factures: [structuredClone(FACTURE_EXISTANTE)],
    devis: [],
  }
  simu.utilisateur = { id: COMPTE, app_metadata: { role: 'pro_societe' } }
})

describe('synchro BTP — numéro déjà porté par un autre document du compte', () => {
  it('facture d\'un autre identifiant au même numéro : refusée (409), la facture existante intacte, rien d\'écrit', async () => {
    const { status, corps } = await synchroniser('facture', facture())
    expect(status).toBe(409)
    expect(corps.error).toBe('numero_collision')
    expect(String(corps.message)).toMatch(/déjà/)
    expect(simu.tables.factures).toEqual([FACTURE_EXISTANTE])
    expect(simu.ecritures).toEqual([])
  })

  it('même refus quand la ligne qui porte le numéro est une facture supprimée (le numéro reste pris)', async () => {
    simu.tables.factures[0].deleted_at = '2026-10-01T10:00:00.000Z'
    const { status, corps } = await synchroniser('facture', facture())
    expect(status).toBe(409)
    expect(corps.error).toBe('numero_collision')
    expect(simu.ecritures).toEqual([])
  })

  it('devis : même filet sur la table devis', async () => {
    simu.tables.devis = [{ id: ID_EXISTANT, artisan_user_id: COMPTE, artisan_id: FICHE, numero: 'DEV-2026-007', status: 'sent', content_hash: null }]
    const { status, corps } = await synchroniser('devis', facture({ docType: 'devis', docNumber: 'DEV-2026-007' }))
    expect(status).toBe(409)
    expect(corps.error).toBe('numero_collision')
    expect(simu.tables.devis).toHaveLength(1)
  })

  it('le document lui-même (même identifiant) se réenregistre normalement : pas de faux doublon', async () => {
    const { status } = await synchroniser('facture', facture({ id: ID_EXISTANT, clientName: 'Client B' }))
    expect(status).toBe(200)
    expect(simu.tables.factures).toHaveLength(1)
  })

  it('brouillon sans numéro : enregistré, aucun contrôle de numéro', async () => {
    const { status } = await synchroniser('facture', facture({ docNumber: '', status: 'brouillon' }))
    expect(status).toBe(200)
    expect(simu.tables.factures).toHaveLength(2)
  })

  it('course : l\'autre document arrive entre le contrôle et l\'enregistrement → même refus (409), rien d\'écrit', async () => {
    simu.tables.factures = []
    simu.avantEcriture = () => { simu.tables.factures.push(structuredClone(FACTURE_EXISTANTE)) }
    const { status, corps } = await synchroniser('facture', facture())
    expect(status).toBe(409)
    expect(corps.error).toBe('numero_collision')
    expect(simu.tables.factures).toEqual([FACTURE_EXISTANTE])
    expect(simu.ecritures).toEqual([])
  })

  it('numéro libre : la facture émise est enregistrée', async () => {
    const { status } = await synchroniser('facture', facture({ docNumber: 'FACT-2026-013' }))
    expect(status).toBe(200)
    expect(simu.tables.factures.map((l) => l.numero)).toEqual([NUMERO, 'FACT-2026-013'])
  })
})

describe('synchro artisan — hors du périmètre de ce lot', () => {
  it('compte artisan : réponse d\'origine inchangée (erreur de la contrainte, rien d\'écrit)', async () => {
    simu.utilisateur = { id: COMPTE, app_metadata: { role: 'artisan' } }
    const { status, corps } = await synchroniser('facture', facture())
    expect(status).toBe(500)
    expect(corps.error).toBe('Sync failed')
    expect(simu.tables.factures).toEqual([FACTURE_EXISTANTE])
  })
})

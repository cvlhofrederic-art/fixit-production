// POST /api/devis/sync — brouillon supprimé, puis émis depuis un onglet périmé (course « miroir » de la suppression,
// relevée par la relecture adverse de la PR #1036, 19/12/2026). Données fictives.
//
// Avant : la ligne était retrouvée par son identifiant sans regarder `deleted_at`. L'émission l'écrivait « envoyée »,
// avec son numéro légal, mais la laissait supprimée : le document avait consommé son numéro sans apparaître dans les
// listes lues en base, et sortait des vues de contrôle de la chaîne d'empreintes (v_devis_chain_check,
// v_factures_chain_check, migration 081), qui écartent les lignes supprimées.
//
// Désormais l'émission d'un brouillon qui porte son numéro définitif rétablit la ligne (deleted_at remis à vide) : le
// numéro est tiré par le navigateur AVANT l'envoi au serveur, un refus ne le rendrait pas (trou dans la série) et
// laisserait un document émis hors de la base. La suppression douce ne vise que les brouillons (migration 078), et le
// journal d'audit nomme ce retour « restore » (migration 080). Sans numéro définitif (aucun numéro consommé), ou
// enregistré comme brouillon, il reste supprimé, comme avant.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SimulationDevisSync } from '../helpers/simulation-devis-sync'

type Ligne = Record<string, unknown>

const simu = vi.hoisted(() => ({
  tables: {}, ecritures: [], lectures: [], utilisateur: null, avantEcriture: null,
}) as SimulationDevisSync)

vi.mock('@/lib/supabase-server', async () => (await import('../helpers/simulation-devis-sync')).supabaseServeurSimule(simu))
vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => simu.utilisateur))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

const COMPTE = '00000000-0000-4000-8000-0000000000d1'
const FICHE = '00000000-0000-4000-8000-0000000000d2'
const ID = '6f1c2a34-0000-4000-8000-0000000000d3'
const SUPPRIME_LE = '2026-12-19T09:00:00.000Z'

const brouillonEnBase = (): Ligne => ({
  id: ID, artisan_user_id: COMPTE, artisan_id: FICHE, numero: null, status: 'draft', client_name: 'Client A',
  raw_data: { id: ID, status: 'brouillon', clientName: 'Client A' }, content_hash: null,
  deleted_at: SUPPRIME_LE,
})

const document = (docType: 'devis' | 'facture', sur: Ligne): Ligne => ({
  id: ID, docType, clientName: 'Client A',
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

const CAS = [
  { libelle: 'artisan, devis', role: 'artisan', docType: 'devis', table: 'devis', numero: 'DEV-2026-012' },
  { libelle: 'société BTP, facture', role: 'pro_societe', docType: 'facture', table: 'factures', numero: 'FT-2026-031' },
] as const

beforeEach(() => {
  delete process.env.DOC_HASH_SECRET
  simu.ecritures.length = 0
  simu.lectures.length = 0
  simu.tables = { profiles_artisan: [{ id: FICHE, user_id: COMPTE }], pro_team_members: [], devis: [], factures: [] }
})

describe('brouillon supprimé dans un autre onglet', () => {
  for (const { libelle, role, docType, table, numero } of CAS) {
    it(`${libelle} : émis depuis l’onglet périmé, il est rétabli avec son numéro (il ne disparaît pas)`, async () => {
      simu.utilisateur = { id: COMPTE, app_metadata: { role } }
      simu.tables[table] = [brouillonEnBase()]

      const { status } = await synchroniser(docType, document(docType, { docNumber: numero, status: 'envoye' }))

      expect(status).toBe(200)
      expect(simu.tables[table]).toHaveLength(1)
      expect(simu.tables[table][0]).toMatchObject({
        id: ID, numero, status: docType === 'devis' ? 'sent' : 'pending', deleted_at: null,
      })
    })

    it(`${libelle} : enregistré comme brouillon depuis l’onglet périmé, il reste supprimé (comme avant)`, async () => {
      simu.utilisateur = { id: COMPTE, app_metadata: { role } }
      simu.tables[table] = [brouillonEnBase()]

      const { status } = await synchroniser(docType, document(docType, { status: 'brouillon', clientName: 'Client A bis' }))

      expect(status).toBe(200)
      expect(simu.tables[table][0]).toMatchObject({ status: 'draft', deleted_at: SUPPRIME_LE })
    })
  }

  // Sans numéro définitif, rien n'a été consommé : rétablie, la ligne serait un document « envoyé » sans numéro, ni
  // annulable (la fenêtre exige un numéro) ni supprimable (déjà émis). Cas d'un devis BTP « envoyé » sans numéro
  // resté dans un navigateur, ou d'une facture convertie à son numéro provisoire.
  const SANS_NUMERO = [
    { libelle: 'société BTP, devis sans numéro', role: 'pro_societe', docType: 'devis', table: 'devis', numero: undefined },
    { libelle: 'artisan, facture au numéro provisoire', role: 'artisan', docType: 'facture', table: 'factures', numero: 'BR-2026-004' },
  ] as const
  for (const { libelle, role, docType, table, numero } of SANS_NUMERO) {
    it(`${libelle} : émis depuis l’onglet périmé, il reste supprimé (aucun numéro consommé)`, async () => {
      simu.utilisateur = { id: COMPTE, app_metadata: { role } }
      simu.tables[table] = [brouillonEnBase()]

      const { status } = await synchroniser(docType, document(docType, { ...(numero ? { docNumber: numero } : {}), status: 'envoye' }))

      expect(status).toBe(200)
      expect(simu.tables[table][0]).toMatchObject({ deleted_at: SUPPRIME_LE })
    })
  }

  it('suppression validée entre la lecture et l’écriture de la route (course) : l’émission rétablit quand même', async () => {
    simu.utilisateur = { id: COMPTE, app_metadata: { role: 'artisan' } }
    const { deleted_at: _pasEncore, ...brouillon } = brouillonEnBase()
    simu.tables.devis = [brouillon]
    // L'autre onglet supprime le brouillon après la lecture de la route, juste avant son écriture.
    simu.avantEcriture = () => { simu.tables.devis[0].deleted_at = SUPPRIME_LE }

    const { status } = await synchroniser('devis', document('devis', { docNumber: 'DEV-2026-013', status: 'envoye' }))

    expect(status).toBe(200)
    expect(simu.tables.devis[0]).toMatchObject({ numero: 'DEV-2026-013', status: 'sent', deleted_at: null })
  })
})

// POST /api/devis/sync — lien d'un avoir vers la facture qu'il corrige (constat du 09/12/2026).
//
// Avant : la colonne `avoir_de_facture_id` recevait tel quel `avoirDeFactureId` du navigateur. Le formulaire BTP ne
// l'envoyait pas (la préparation de l'avoir le posait, le formulaire le perdait) ; la base refuse tout montant
// négatif sans ce lien (CHECK factures_montants_non_negatifs_sauf_avoir) : chaque avoir BTP échouait en 500 « Sync
// failed » et ne vivait que dans le navigateur. Un identifiant périmé échouait sur la clé étrangère, et celui d'une
// facture d'un autre compte était accepté.
// Désormais : la facture est cherchée parmi celles du propriétaire, par le numéro imprimé sur l'avoir
// (`parentInvoiceNumber`), à défaut par l'identifiant reçu ; jamais un autre avoir ni l'avoir lui-même ; introuvable
// → 400 explicite, rien d'écrit. Le renvoi d'un avoir resté dans le navigateur (`creationSeulement`) ne réécrit
// jamais un document déjà enregistré.
//
// Base simulée fidèle (tests/helpers/simulation-devis-sync.ts) : filtres appliqués, contrainte UNIQUE, CHECK des
// montants, clé étrangère et type uuid de `avoir_de_facture_id`. Données fictives.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { refusEnregistrementEnPortugais } from '@/lib/documents/messages-refus'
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

const COMPTE = '00000000-0000-4000-8000-0000000000c1'
const FICHE = '00000000-0000-4000-8000-0000000000c2'
const AUTRE_COMPTE = '00000000-0000-4000-8000-0000000000d1'
const ID_FACTURE = '00000000-0000-4000-8000-0000000000f1'
const ID_FACTURE_AUTRE_COMPTE = '00000000-0000-4000-8000-0000000000e1'
const ID_AVOIR = '00000000-0000-4000-8000-0000000000a1'
const ID_AUTRE_AVOIR = '00000000-0000-4000-8000-0000000000a9'

const FACTURE: Ligne = {
  id: ID_FACTURE, artisan_user_id: COMPTE, artisan_id: FICHE, numero: 'FACT-2026-101', status: 'pending',
  client_name: 'Client Exemple', total_ht_cents: 100000, total_tax_cents: 20000, total_ttc_cents: 120000, content_hash: null,
}
const FACTURE_AUTRE_COMPTE: Ligne = {
  id: ID_FACTURE_AUTRE_COMPTE, artisan_user_id: AUTRE_COMPTE, artisan_id: AUTRE_COMPTE, numero: 'FACT-2026-102',
  status: 'pending', client_name: 'Client Autre', total_ht_cents: 100000, total_tax_cents: 20000, total_ttc_cents: 120000,
}

/** Avoir tel que le formulaire BTP l'envoie à la validation : sans `avoirDeFactureId`. */
const avoir = (sur: Ligne = {}): Ligne => ({
  id: ID_AVOIR, docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-2026-101', status: 'envoye',
  clientName: 'Client Exemple', parentInvoiceNumber: 'FACT-2026-101', avoirMotif: 'Annulation totale de la facture',
  lines: [{ id: 1, description: 'Prestation', qty: 1, unit: 'f', priceHT: -1000, tvaRate: 20, totalHT: -1000 }],
  ...sur,
})

async function synchroniser(doc: Ligne, extra: Ligne = {}) {
  const { POST } = await import('@/app/api/devis/sync/route')
  const res = await POST(new Request('http://localhost:3000/api/devis/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
    body: JSON.stringify({ docType: 'facture', artisanId: FICHE, doc, ...extra }),
  }) as never)
  return { status: res.status, corps: await res.json() as Record<string, unknown> }
}

const ligneAvoir = () => simu.tables.factures.find((l) => l.id === ID_AVOIR)

beforeEach(() => {
  delete process.env.DOC_HASH_SECRET
  simu.ecritures.length = 0
  simu.tables = {
    profiles_artisan: [{ id: FICHE, user_id: COMPTE }],
    pro_team_members: [],
    factures: [structuredClone(FACTURE), structuredClone(FACTURE_AUTRE_COMPTE)],
    devis: [],
  }
  simu.utilisateur = { id: COMPTE, app_metadata: { role: 'pro_societe' } }
})

describe('synchro d\'un avoir — lien vers la facture corrigée', () => {
  it('avoir du formulaire BTP (sans identifiant de facture) : enregistré, négatif, lié à la facture de son numéro', async () => {
    const { status } = await synchroniser(avoir())
    expect(status).toBe(200)
    expect(ligneAvoir()).toMatchObject({ numero: 'AV-2026-101', avoir_de_facture_id: ID_FACTURE, total_ht_cents: -100000 })
    expect(ligneAvoir()?.total_ttc_cents).toBeLessThan(0)
  })

  it('identifiant reçu périmé (aucune facture ne le porte) : lié par le numéro imprimé, sans erreur de clé étrangère', async () => {
    const { status } = await synchroniser(avoir({ avoirDeFactureId: '00000000-0000-4000-8000-0000000000ff' }))
    expect(status).toBe(200)
    expect(ligneAvoir()?.avoir_de_facture_id).toBe(ID_FACTURE)
  })

  it('le numéro imprimé prime sur un identifiant reçu qui désigne une autre facture', async () => {
    const { status } = await synchroniser(avoir({ avoirDeFactureId: ID_FACTURE_AUTRE_COMPTE }))
    expect(status).toBe(200)
    expect(ligneAvoir()?.avoir_de_facture_id).toBe(ID_FACTURE)
  })

  it('sans numéro, l\'identifiant reçu sert s\'il désigne une facture du compte', async () => {
    const { status } = await synchroniser(avoir({ parentInvoiceNumber: '', avoirDeFactureId: ID_FACTURE }))
    expect(status).toBe(200)
    expect(ligneAvoir()?.avoir_de_facture_id).toBe(ID_FACTURE)
  })

  it('facture d\'un autre compte (par son identifiant ou par son numéro) : jamais liée, refus 400, rien d\'écrit', async () => {
    const parId = await synchroniser(avoir({ parentInvoiceNumber: '', avoirDeFactureId: ID_FACTURE_AUTRE_COMPTE }))
    expect(parId.status).toBe(400)
    const parNumero = await synchroniser(avoir({ parentInvoiceNumber: 'FACT-2026-102' }))
    expect(parNumero.status).toBe(400)
    expect(String(parNumero.corps.error)).toContain('FACT-2026-102')
    expect(ligneAvoir()).toBeUndefined()
    expect(simu.ecritures).toEqual([])
  })

  it('facture introuvable : refus 400 qui la nomme (au lieu de l\'erreur 500 anonyme), rien d\'écrit', async () => {
    const { status, corps } = await synchroniser(avoir({ parentInvoiceNumber: 'FACT-2026-199' }))
    expect(status).toBe(400)
    expect(String(corps.error)).toMatch(/FACT-2026-199.*n'est pas enregistrée/)
    expect(refusEnregistrementEnPortugais(String(corps.error))).toMatch(/^A fatura FACT-2026-199, anulada por esta nota de crédito, não está guardada/)
    expect(simu.ecritures).toEqual([])
  })

  it('numéro d\'un autre avoir (relié, ou ancien avoir non relié) : jamais pris pour la facture, refus 400', async () => {
    simu.tables.factures.push(
      { id: ID_AUTRE_AVOIR, artisan_user_id: COMPTE, numero: 'AV-2026-100', status: 'pending', avoir_de_facture_id: ID_FACTURE, total_ht_cents: -100000, total_tax_cents: -20000, total_ttc_cents: -120000 },
      { id: '00000000-0000-4000-8000-0000000000a8', artisan_user_id: COMPTE, numero: 'AV-2026-099', status: 'pending', raw_data: { factureSubType: 'avoir' }, total_ht_cents: 0, total_tax_cents: 0, total_ttc_cents: 0 },
    )
    for (const numero of ['AV-2026-100', 'AV-2026-099']) {
      const { status, corps } = await synchroniser(avoir({ parentInvoiceNumber: numero }))
      expect(status).toBe(400)
      expect(String(corps.error)).toMatch(/est un avoir, pas une facture/)
      expect(refusEnregistrementEnPortugais(String(corps.error))).toMatch(new RegExp(`^${numero} é uma nota de crédito, não uma fatura`))
    }
    expect(ligneAvoir()).toBeUndefined()
  })

  it('avoir négatif sans facture indiquée, ou adresse e-mail incomplète : refus 400, dit aussi en portugais', async () => {
    const sansFacture = await synchroniser(avoir({ parentInvoiceNumber: '' }))
    expect([sansFacture.status, refusEnregistrementEnPortugais(String(sansFacture.corps.error))]).toEqual([400, expect.stringMatching(/^Indique o número da fatura anulada/)])
    const adresse = await synchroniser(avoir({ clientEmail: 'client@' }))
    expect([adresse.status, refusEnregistrementEnPortugais(String(adresse.corps.error))]).toEqual([400, 'Indique um e-mail válido para o cliente.'])
    expect(simu.ecritures).toEqual([])
  })

  it('avoir qui se désigne lui-même : refus 400, la ligne enregistrée reste reliée à sa facture', async () => {
    await synchroniser(avoir())
    const { status } = await synchroniser(avoir({ parentInvoiceNumber: 'AV-2026-101' }))
    expect(status).toBe(400)
    expect(ligneAvoir()?.avoir_de_facture_id).toBe(ID_FACTURE)
  })

  it('brouillon d\'avoir (sans numéro légal) : enregistré et lié, comme l\'avoir émis', async () => {
    const { status } = await synchroniser(avoir({ docNumber: '', status: 'brouillon' }))
    expect(status).toBe(200)
    expect(ligneAvoir()).toMatchObject({ status: 'draft', avoir_de_facture_id: ID_FACTURE })
  })

  it('facture d\'acompte (parentInvoiceNumber = numéro du devis) : enregistrée sans lien d\'avoir, comme avant', async () => {
    const { status } = await synchroniser({
      id: ID_AVOIR, docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-101', status: 'envoye',
      clientName: 'Client Exemple', parentInvoiceNumber: 'DEV-2026-101',
      lines: [{ id: 1, description: 'Acompte 30 %', qty: 1, unit: 'f', priceHT: 300, tvaRate: 20, totalHT: 300 }],
    })
    expect(status).toBe(200)
    expect(ligneAvoir()).toMatchObject({ numero: 'AC-2026-101' })
    expect(ligneAvoir()?.avoir_de_facture_id).toBeUndefined()
  })

  it('compte artisan : même lien (route partagée, la contrainte de la base est la même)', async () => {
    simu.utilisateur = { id: COMPTE, app_metadata: { role: 'artisan' } }
    const { status } = await synchroniser(avoir())
    expect(status).toBe(200)
    expect(ligneAvoir()?.avoir_de_facture_id).toBe(ID_FACTURE)
  })

  it('numéro de facture d\'origine trop long : refusé par la validation (400), rien d\'écrit', async () => {
    const { status } = await synchroniser(avoir({ parentInvoiceNumber: 'F'.repeat(101) }))
    expect(status).toBe(400)
    expect(simu.ecritures).toEqual([])
  })
})

describe('renvoi en « création seulement » (avoir resté dans le navigateur)', () => {
  it('avoir absent de la base : enregistré et lié', async () => {
    const { status } = await synchroniser(avoir(), { creationSeulement: true })
    expect(status).toBe(200)
    expect(ligneAvoir()).toMatchObject({ status: 'pending', avoir_de_facture_id: ID_FACTURE })
  })

  it('avoir déjà enregistré : jamais réécrit par la copie du navigateur (200, rien d\'écrit)', async () => {
    await synchroniser(avoir())
    simu.ecritures.length = 0
    const avant = structuredClone(ligneAvoir())
    const { status, corps } = await synchroniser(avoir({ clientName: 'Copie ancienne', lines: [] }), { creationSeulement: true })
    expect(status).toBe(200)
    expect(corps).toMatchObject({ id: ID_AVOIR, inchange: true })
    expect(ligneAvoir()).toEqual(avant)
    expect(simu.ecritures).toEqual([])
  })

  it('avoir enregistré seulement en brouillon : passe à son état émis, comme à la validation', async () => {
    await synchroniser(avoir({ docNumber: '', status: 'brouillon' }))
    const { status } = await synchroniser(avoir(), { creationSeulement: true })
    expect(status).toBe(200)
    expect(ligneAvoir()).toMatchObject({ numero: 'AV-2026-101', status: 'pending', avoir_de_facture_id: ID_FACTURE })
  })
})

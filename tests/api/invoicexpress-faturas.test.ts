// Routes de la fatura certifiée (30/11/2026) : POST /api/btp/invoicexpress/faturas émet la fatura de VITFIX
// CONSTRUÇÕES par InvoiceXpress (faux serveur InvoiceXpress), et /api/doc-number refuse désormais tout numéro local de
// fatura, d'adiantamento ou de nota de crédito à cette société. Les autres sociétés et les orçamentos : inchangés.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nouvelleBase, type FauxBase } from '../helpers/faux-supabase-btp'
import { fauxInvoiceXpress, faturaDeTeste } from '../helpers/faux-invoicexpress'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'

const simu = vi.hoisted(() => ({
  utilisateur: null as null | { id: string; app_metadata: Record<string, unknown> },
  rpcService: vi.fn(),
  rpcSession: vi.fn(),
  base: null as unknown as FauxBase,
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => simu.utilisateur))
vi.mock('@/lib/supabase-server-component', () => ({ createServerSupabaseClient: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { rpc: simu.rpcService, from: (t: string) => fauxSupabase(simu.base).from(t) } }
})
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: simu.rpcSession }) }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

const COMPTE_VITFIX = '00000000-0000-4000-8000-0000000000a1'
const COMPTE_AUTRE = '00000000-0000-4000-8000-0000000000a2'
const AUTRE_FICHE = '00000000-0000-4000-8000-0000000000b2'

async function appeler(chemin: string, corps: unknown) {
  const route = chemin === '/api/doc-number'
    ? await import('@/app/api/doc-number/route')
    : chemin === '/api/btp/invoicexpress/qr'
      ? await import('@/app/api/btp/invoicexpress/qr/route')
      : await import('@/app/api/btp/invoicexpress/faturas/route')
  const res = await route.POST(new Request(`http://localhost:3000${chemin}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' },
    body: JSON.stringify(corps),
  }) as never)
  return { status: res.status, corps: await res.json() as Record<string, unknown> }
}

let faux: ReturnType<typeof fauxInvoiceXpress>

beforeEach(() => {
  vi.clearAllMocks()
  simu.base = nouvelleBase({
    profiles_artisan: [
      { id: VITFIX_SOCIETE_PROFIL_ID, user_id: COMPTE_VITFIX, company_name: 'VITFIX CONSTRUÇÕES, LDA' },
      { id: AUTRE_FICHE, user_id: COMPTE_AUTRE, company_name: 'OUTRA, LDA' },
    ],
  })
  simu.utilisateur = { id: COMPTE_VITFIX, app_metadata: { role: 'pro_societe' } }
  simu.rpcSession.mockResolvedValue({ data: 'FT-2026-002', error: null })
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://exemple.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'cle-publique-de-test'
  process.env.INVOICEXPRESS_ACCOUNT_NAME = 'vitfix-teste'
  process.env.INVOICEXPRESS_API_KEY = 'CHAVE-SECRETA-DE-TESTE'
  delete process.env.INVOICEXPRESS_SEQUENCE_ID
  faux = fauxInvoiceXpress({ qrEmGeracao: 0 })
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => faux.fetchImpl(url, init))
})
afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.INVOICEXPRESS_ACCOUNT_NAME
  delete process.env.INVOICEXPRESS_API_KEY
})

describe('POST /api/btp/invoicexpress/faturas', () => {
  it('VITFIX CONSTRUÇÕES : fatura émise par InvoiceXpress, données AT rendues, aucun numéro local', async () => {
    const { status, corps } = await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })
    expect(status).toBe(200)
    expect(corps.fatura).toMatchObject({ numero: 'FT 2026/7', atcud: 'ABCD1234-7', hash4: 'J4ay' })
    expect(String((corps.fatura as { qrPng: string }).qrPng)).toMatch(/^data:image\/png;base64,/)
    expect(simu.rpcSession).not.toHaveBeenCalled()
    expect(simu.rpcService).not.toHaveBeenCalled()
    // La clé ne revient jamais au navigateur.
    expect(JSON.stringify(corps)).not.toContain('CHAVE-SECRETA-DE-TESTE')
  })

  it('série non communiquée à l’AT : 422 serie_nao_comunicada, rien d’émis', async () => {
    faux = fauxInvoiceXpress({ codigoSerie: 'N/D' })
    const { status, corps } = await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })
    expect(status).toBe(422)
    expect(corps.code).toBe('serie_nao_comunicada')
    expect(faux.appels.filter(a => a.metodo !== 'GET')).toEqual([])
  })

  it('configuration absente : 503 nao_configurado, aucun appel à InvoiceXpress', async () => {
    delete process.env.INVOICEXPRESS_API_KEY
    const { status, corps } = await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })
    expect(status).toBe(503)
    expect(corps.code).toBe('nao_configurado')
    expect(faux.appels).toEqual([])
  })

  it('autre société : 403 sem_invoicexpress, aucun appel à InvoiceXpress', async () => {
    simu.utilisateur = { id: COMPTE_AUTRE, app_metadata: { role: 'pro_societe' } }
    const { status, corps } = await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })
    expect(status).toBe(403)
    expect(corps.code).toBe('sem_invoicexpress')
    expect(faux.appels).toEqual([])
  })

  it('nota de crédito : 422 (non prise en charge), aucun appel à InvoiceXpress', async () => {
    const { status, corps } = await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste({ factureSubType: 'avoir' }) })
    expect(status).toBe(422)
    expect(corps.code).toBe('nota_credito_nao_suportada')
    expect(faux.appels).toEqual([])
  })

  it('sans session : 401 ; document sans identifiant stable ou devis : 400', async () => {
    expect((await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste({ id: '1779539827817' }) })).status).toBe(400)
    expect((await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste({ docType: 'devis' }) })).status).toBe(400)
    simu.utilisateur = null
    expect((await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })).status).toBe(401)
  })

  it('ouvrier invité (factures NONE) : 403, aucun appel à InvoiceXpress', async () => {
    simu.utilisateur = { id: '00000000-0000-4000-8000-0000000000c1', app_metadata: { role: 'pro_societe', pro_team_role: 'OUVRIER', company_id: COMPTE_VITFIX } }
    simu.base.lignes.pro_team_members = [{ id: 'm1', user_id: '00000000-0000-4000-8000-0000000000c1', company_id: COMPTE_VITFIX, is_active: true }]
    const { status } = await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })
    expect(status).toBe(403)
    expect(faux.appels).toEqual([])
  })
})

describe('POST /api/btp/invoicexpress/qr', () => {
  it('rend le PNG du QR d’une fatura émise', async () => {
    const { status, corps } = await appeler('/api/btp/invoicexpress/qr', { invoicexpressId: 4242 })
    expect(status).toBe(200)
    expect(String(corps.qrPng)).toMatch(/^data:image\/png;base64,/)
  })

  it('salarié invité en LECTURE sur les factures : QR rendu (téléchargement du PDF), émission refusée', async () => {
    const invite = '00000000-0000-4000-8000-0000000000c2'
    simu.utilisateur = { id: invite, app_metadata: { role: 'pro_societe', pro_team_role: 'OUVRIER', company_id: COMPTE_VITFIX } }
    simu.base.lignes.pro_team_members = [{ id: 'm2', user_id: invite, company_id: COMPTE_VITFIX, is_active: true }]
    simu.base.lignes.pro_role_permissions = [{ member_id: 'm2', company_id: COMPTE_VITFIX, module_id: 'factures', access_level: 'READ' }]
    expect((await appeler('/api/btp/invoicexpress/qr', { invoicexpressId: 4242 })).status).toBe(200)
    expect((await appeler('/api/btp/invoicexpress/faturas', { doc: faturaDeTeste() })).status).toBe(403)
  })
})

describe('/api/doc-number : plus aucun numéro local de fatura pour VITFIX CONSTRUÇÕES', () => {
  it.each(['facture', 'acompte', 'avoir'])('%s : 409 numeracao_invoicexpress, la fonction SQL n’est pas appelée', async (docType) => {
    const { status, corps } = await appeler('/api/doc-number', { docType, year: 2026 })
    expect(status).toBe(409)
    expect(corps.code).toBe('numeracao_invoicexpress')
    expect(simu.rpcSession).not.toHaveBeenCalled()
  })

  it('orçamento : numéro local, comme avant', async () => {
    simu.rpcSession.mockResolvedValue({ data: 'ORC-2026-010', error: null })
    const { status, corps } = await appeler('/api/doc-number', { docType: 'devis', year: 2026 })
    expect(status).toBe(200)
    expect(corps).toEqual({ number: 'ORC-2026-010' })
  })

  it('autre société : numéro de fatura local, comme avant', async () => {
    simu.utilisateur = { id: COMPTE_AUTRE, app_metadata: { role: 'pro_societe' } }
    const { status, corps } = await appeler('/api/doc-number', { docType: 'facture', year: 2026 })
    expect(status).toBe(200)
    expect(corps).toEqual({ number: 'FT-2026-002' })
  })

  it('autre société à deux fiches : numéro de fatura local, comme avant (pas d’erreur)', async () => {
    simu.utilisateur = { id: COMPTE_AUTRE, app_metadata: { role: 'pro_societe' } }
    simu.base.lignes.profiles_artisan.push({ id: '00000000-0000-4000-8000-0000000000b3', user_id: COMPTE_AUTRE, company_name: 'OUTRA 2, LDA' })
    const { status, corps } = await appeler('/api/doc-number', { docType: 'facture', year: 2026 })
    expect(status).toBe(200)
    expect(corps).toEqual({ number: 'FT-2026-002' })
  })

  it('fiche illisible : 503 perimetre_illisible, jamais un numéro local par défaut', async () => {
    simu.base.erreurs.push({ table: 'profiles_artisan', operation: 'select', erreur: { code: '57014', message: 'timeout' } })
    const { status, corps } = await appeler('/api/doc-number', { docType: 'facture', year: 2026 })
    expect(status).toBe(503)
    expect(corps.code).toBe('perimetre_illisible')
    expect(simu.rpcSession).not.toHaveBeenCalled()
  })
})

// « Validar e guardar » d'une fatura de VITFIX CONSTRUÇÕES (components/DevisFactureFormBTP.tsx), 30/11/2026 : la fatura
// est émise par InvoiceXpress (route /api/btp/invoicexpress/faturas), jamais numérotée localement ; numéro, date, ATCUD,
// signature et QR d'InvoiceXpress sont enregistrés dans le document. Un refus laisse la fatura en brouillon.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'

const simu = vi.hoisted(() => ({ rpc: vi.fn(), locale: 'pt' as 'fr' | 'pt' }))

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: simu.locale }),
  useLocale: () => simu.locale,
  traducteurPour: () => (cle: string) => cle,
}))
vi.mock('@/lib/supabase', async () => {
  const base = (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur()
  return {
    supabase: {
      ...base.supabase,
      auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'jeton-test', user: { id: 'uid-vitfix' } } } }) },
      rpc: simu.rpc,
    },
  }
})
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))
// PDF : le générateur de l'écran et celui du document enregistré, observés.
vi.mock('@/lib/pdf/devis-pdf-v3', () => ({ generateDevisPdfV3: vi.fn().mockResolvedValue({ filename: 'x.pdf' }) }))
vi.mock('@/lib/pdf/download-saved-devis', () => ({ rendreDocumentEnregistreV3: vi.fn().mockResolvedValue(undefined) }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import { toast } from 'sonner'
import { generateDevisPdfV3 } from '@/lib/pdf/devis-pdf-v3'
import { rendreDocumentEnregistreV3 } from '@/lib/pdf/download-saved-devis'

const VITFIX: ArtisanBasic = { id: VITFIX_SOCIETE_PROFIL_ID, user_id: 'uid-vitfix', company_name: 'VITFIX CONSTRUÇÕES, LDA', email: 'geral@exemplo.invalid' }
const CLE_DOCS = `fixit_documents_${VITFIX.id}`
const CLE_BROUILLONS = `fixit_drafts_${VITFIX.id}`

const BROUILLON = {
  id: '6f1c2a34-0000-4000-8000-00000000f101', docType: 'facture', docNumber: '', status: 'brouillon',
  docTitle: 'Limpeza de telhado', clientName: 'Carlos Pinto', savedAt: '2026-11-30T09:00:00.000Z',
  lines: [{ id: 1, description: 'Limpeza de telhado', qty: 100, unit: 'm2', priceHT: 12.5, tvaRate: 23, totalHT: 1250 }],
  materialLines: [], fraisLines: [], customTables: [], notes: '',
}

const FATURA = {
  id: 4242, numero: 'FT 2026/7', sequenceNumber: '7/2026', atcud: 'ABCD1234-7', saftHash: 'J4ay', hash4: 'J4ay',
  qrUrl: 'https://cdn.exemplo.invalid/qr.png', qrPng: 'data:image/png;base64,iVBORw0KGgo=', data: '2026-11-30',
  total: 1537.5, permalink: null, emitidaEm: '2026-11-30T10:00:00.000Z',
}

const lire = (cle: string) => JSON.parse(localStorage.getItem(cle) || '[]') as Array<Record<string, unknown>>
const appels = (f: ReturnType<typeof vi.fn>, motif: string) => f.mock.calls.filter(([url]) => String(url).includes(motif))

function reseau(emissao: () => Promise<Response>) {
  const f = vi.fn((url: unknown) => (String(url).includes('/api/btp/invoicexpress/faturas')
    ? emissao()
    : Promise.resolve(new Response(JSON.stringify({ number: 'FT-2026-099' }), { status: 200 }))))
  vi.stubGlobal('fetch', f)
  return f
}

const monter = (initialData: Record<string, unknown> = BROUILLON) => {
  const onBack = vi.fn()
  const rendu = render(<DevisFactureFormBTP artisan={VITFIX} services={[]} bookings={[]} onBack={onBack} initialData={initialData as never} />)
  onBack.mockImplementation(() => rendu.unmount())
  return onBack
}

beforeEach(() => {
  simu.locale = 'pt'
  localStorage.clear()
  localStorage.setItem(CLE_BROUILLONS, JSON.stringify([BROUILLON]))
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('VITFIX CONSTRUÇÕES — « Validar e guardar » émet la fatura par InvoiceXpress', () => {
  it('numéro, date et données AT d’InvoiceXpress enregistrés ; aucun numéro local demandé', async () => {
    const f = reseau(() => Promise.resolve(new Response(JSON.stringify({ fatura: FATURA }), { status: 200 })))
    const onBack = monter()

    fireEvent.click(screen.getByRole('button', { name: 'Validar e guardar' }))

    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
    expect(appels(f, '/api/doc-number')).toEqual([])
    expect(simu.rpc).not.toHaveBeenCalled()
    const [[, init]] = appels(f, '/api/btp/invoicexpress/faturas') as Array<[string, RequestInit]>
    const envoye = JSON.parse(String(init.body)) as { doc: Record<string, unknown> }
    expect(envoye.doc).toMatchObject({ id: BROUILLON.id, docType: 'facture', docNumber: '', clientName: 'Carlos Pinto' })
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jeton-test')

    const [emise] = lire(CLE_DOCS)
    expect(emise).toMatchObject({ id: BROUILLON.id, docNumber: 'FT 2026/7', docDate: '2026-11-30', status: 'envoye' })
    expect(emise.invoicexpress).toMatchObject({ numero: 'FT 2026/7', atcud: 'ABCD1234-7', hash4: 'J4ay', qrPng: FATURA.qrPng })
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it('refus d’InvoiceXpress (série non communiquée) : message du serveur, la fatura reste en brouillon', async () => {
    const mensagem = 'A série de faturas do InvoiceXpress não está comunicada à AT (ATCUD N/D): comunique-a no InvoiceXpress antes de emitir. Nenhuma fatura foi emitida.'
    const f = reseau(() => Promise.resolve(new Response(JSON.stringify({ error: mensagem, code: 'serie_nao_comunicada' }), { status: 422 })))
    const onBack = monter()

    fireEvent.click(screen.getByRole('button', { name: 'Validar e guardar' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(mensagem))
    expect(appels(f, '/api/doc-number')).toEqual([])
    expect(simu.rpc).not.toHaveBeenCalled()
    expect(lire(CLE_DOCS)).toEqual([])
    expect(lire(CLE_BROUILLONS)[0]).toMatchObject({ id: BROUILLON.id, status: 'brouillon' })
    expect(onBack).not.toHaveBeenCalled()
  })

  it('serveur injoignable : message, aucun numéro local, la fatura reste en brouillon', async () => {
    const f = reseau(() => Promise.reject(new TypeError('Failed to fetch')))
    monter()

    fireEvent.click(screen.getByRole('button', { name: 'Validar e guardar' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Não foi possível contactar o servidor/)))
    expect(appels(f, '/api/doc-number')).toEqual([])
    expect(simu.rpc).not.toHaveBeenCalled()
    expect(lire(CLE_DOCS)).toEqual([])
  })

  it('nota de crédito : bloquée avant tout appel (émise directement dans InvoiceXpress)', async () => {
    const avoir = { ...BROUILLON, factureSubType: 'avoir', parentInvoiceNumber: 'FT 2026/7', avoirMotif: 'Anulação total',
      lines: [{ id: 1, description: 'Limpeza de telhado', qty: 1, unit: 'm2', priceHT: -1250, tvaRate: 23, totalHT: -1250 }] }
    localStorage.setItem(CLE_BROUILLONS, JSON.stringify([avoir]))
    const f = reseau(() => Promise.resolve(new Response(JSON.stringify({ fatura: FATURA }), { status: 200 })))
    monter(avoir)

    fireEvent.click(screen.getByRole('button', { name: 'Validar e guardar' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('As notas de crédito desta empresa ainda não são emitidas pelo InvoiceXpress a partir do Vitfix Pro: emita-a diretamente no InvoiceXpress.'))
    expect(appels(f, '/api/btp/invoicexpress/faturas')).toEqual([])
    expect(appels(f, '/api/doc-number')).toEqual([])
  })

  it('fatura certifiée déjà émise, rouverte : ni revalidée ni réenregistrée', async () => {
    const emise = { ...BROUILLON, docNumber: 'FT 2026/7', status: 'envoye', invoicexpress: FATURA }
    localStorage.setItem(CLE_DOCS, JSON.stringify([emise]))
    const f = reseau(() => Promise.resolve(new Response(JSON.stringify({ fatura: FATURA }), { status: 200 })))
    monter(emise)

    fireEvent.click(screen.getByRole('button', { name: 'Validar e guardar' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Fatura certificada \(InvoiceXpress\): já não pode ser alterada/)))
    expect(appels(f, '/api/btp/invoicexpress/faturas')).toEqual([])
    expect(lire(CLE_DOCS)).toEqual([emise])
  })

  it('PDF d’une fatura certifiée rouverte : rendu depuis le document émis, jamais depuis l’écran modifiable', async () => {
    const emise = { ...BROUILLON, docNumber: 'FT 2026/7', status: 'envoye', invoicexpress: FATURA }
    reseau(() => Promise.resolve(new Response('{}', { status: 200 })))
    monter(emise)

    fireEvent.click(screen.getByRole('button', { name: 'Descarregar PDF' }))

    await waitFor(() => expect(rendreDocumentEnregistreV3).toHaveBeenCalledTimes(1))
    const [doc, ctx, action] = vi.mocked(rendreDocumentEnregistreV3).mock.calls[0]
    expect(doc).toBe(emise)
    expect(ctx).toMatchObject({ useBtpDesign: true, artisan: { id: VITFIX_SOCIETE_PROFIL_ID } })
    expect(action).toBe('download')
    expect(generateDevisPdfV3).not.toHaveBeenCalled()
  })

  it('orçamento émis basculé en fatura : refusé (il garderait son numéro ORC- sans InvoiceXpress)', async () => {
    const orcamento = { ...BROUILLON, docType: 'devis', docNumber: 'ORC-2026-010', status: 'envoye' }
    localStorage.setItem(CLE_DOCS, JSON.stringify([orcamento]))
    const f = reseau(() => Promise.resolve(new Response(JSON.stringify({ fatura: FATURA }), { status: 200 })))
    monter(orcamento)

    fireEvent.click(screen.getByRole('button', { name: 'Fatura pró-forma' }))
    fireEvent.click(screen.getByRole('button', { name: 'Validar e guardar' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Para faturar este orçamento, use «Faturar» na lista de orçamentos: a fatura será emitida pelo InvoiceXpress.'))
    expect(appels(f, '/api/btp/invoicexpress/faturas')).toEqual([])
    expect(lire(CLE_DOCS)).toEqual([orcamento])
  })

  it('orçamento émis basculé en fatura puis « Guardar rascunho » : refusé aussi, rien d’enregistré', async () => {
    const orcamento = { ...BROUILLON, docType: 'devis', docNumber: 'ORC-2026-010', status: 'envoye' }
    localStorage.setItem(CLE_DOCS, JSON.stringify([orcamento]))
    reseau(() => Promise.resolve(new Response(JSON.stringify({ fatura: FATURA }), { status: 200 })))
    monter(orcamento)

    fireEvent.click(screen.getByRole('button', { name: 'Fatura pró-forma' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar rascunho' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Para faturar este orçamento, use «Faturar» na lista de orçamentos: a fatura será emitida pelo InvoiceXpress.'))
    expect(lire(CLE_DOCS)).toEqual([orcamento])
  })
})

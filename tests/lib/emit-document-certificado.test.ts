// emitDocument (lib/emit-document.ts) avec une fatura certifiée (30/11/2026) : « Faturar » depuis un orçamento et les
// faturas de adiantamento de VITFIX CONSTRUÇÕES passent par InvoiceXpress au lieu de la série locale. Comme les vrais
// appelants (buildFactureDepuisDevis, buildAcomptePrefill), les documents arrivent SANS identifiant.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { emitDocument } from '@/lib/emit-document'
import { opcaoEmissaoCertificada } from '@/lib/invoicexpress/navegador'
import { ErroFaturaCertificada } from '@/lib/invoicexpress/erro-navegador'

const ART = 'art-vitfix'
const CLE_DOCS = `fixit_documents_${ART}`
const CLE_BROUILLONS = `fixit_drafts_${ART}`
const DADOS = { id: 4242, numero: 'FT 2026/8', atcud: 'ABCD1234-8', hash4: 'J4ay' }
const lire = (cle: string) => JSON.parse(localStorage.getItem(cle) || '[]') as Array<Record<string, unknown>>

/** Adiantamento de 50 % sur ORC-2026-005, tel que buildAcomptePrefill le prépare (id absent). */
const adiantamento = () => ({
  id: undefined, docType: 'facture', factureSubType: 'acompte', docNumber: '', parentInvoiceNumber: 'ORC-2026-005',
  acompteOrdre: 1, acomptePourcentage: 50, clientName: 'Carlos Pinto',
  lines: [{ id: 1, description: 'Adiantamento 50 %', qty: 1, priceHT: 500, tvaRate: 23, totalHT: 500 }],
})

beforeEach(() => { localStorage.clear() })

describe('emitDocument — fatura certifiée', () => {
  it('numéro, date et données AT d’InvoiceXpress ; la série locale n’est jamais appelée', async () => {
    const getNumber = vi.fn().mockResolvedValue('FA-2026-009')
    const emitirCertificado = vi.fn().mockResolvedValue({ docNumber: 'FT 2026/8', docDate: '2026-11-30', invoicexpress: DADOS })
    const out = await emitDocument({ payload: adiantamento(), artisanId: ART, getNumber, emitirCertificado, verifierPlaceAvantNumero: true })

    expect(getNumber).not.toHaveBeenCalled()
    expect(emitirCertificado).toHaveBeenCalledWith(expect.objectContaining({ docNumber: '', status: 'brouillon' }))
    expect(out).toMatchObject({ docNumber: 'FT 2026/8', docDate: '2026-11-30', status: 'envoye', invoicexpress: DADOS })
    expect(out).not.toHaveProperty('emissaoCertificadaPendente')
    expect(lire(CLE_DOCS)[0]).toMatchObject({ id: out.id, docNumber: 'FT 2026/8' })
    // Le brouillon « émission en cours » a disparu avec la réussite.
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it('échec après coup puis nouveau clic : même identifiant (clé d’idempotence), aucune seconde fatura', async () => {
    const emitirCertificado = vi.fn()
      .mockRejectedValueOnce(new ErroFaturaCertificada('indisponivel', 'O InvoiceXpress não respondeu.'))
      .mockResolvedValueOnce({ docNumber: 'FT 2026/8', docDate: '2026-11-30', invoicexpress: DADOS })

    await expect(emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado })).rejects.toThrow('não respondeu')
    // Le brouillon marqué reste, avec l'identifiant envoyé à InvoiceXpress.
    const [enCours] = lire(CLE_BROUILLONS)
    const premierId = (emitirCertificado.mock.calls[0][0] as { id: string }).id
    expect(enCours).toMatchObject({ id: premierId, status: 'brouillon' })
    expect(typeof enCours.emissaoCertificadaPendente).toBe('string')
    expect(lire(CLE_DOCS)).toEqual([])

    const out = await emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado })
    expect((emitirCertificado.mock.calls[1][0] as { id: string }).id).toBe(premierId)
    expect(out.id).toBe(premierId)
    expect(lire(CLE_DOCS)).toHaveLength(1)
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it('autre adiantamento (autre ordre) pendant qu’un premier est en échec : identifiant distinct', async () => {
    const emitirCertificado = vi.fn().mockRejectedValue(new Error('panne'))
    await expect(emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado })).rejects.toThrow()
    await expect(emitDocument({ payload: { ...adiantamento(), acompteOrdre: 2 }, artisanId: ART, getNumber: vi.fn(), emitirCertificado })).rejects.toThrow()
    const [a, b] = emitirCertificado.mock.calls.map(([d]) => (d as { id: string }).id)
    expect(a).not.toBe(b)
    expect(lire(CLE_BROUILLONS)).toHaveLength(2)
  })

  it('refus avant toute création (série non communiquée) : le brouillon de cet appel est retiré, rien à reprendre', async () => {
    const emitirCertificado = vi.fn().mockRejectedValue(new ErroFaturaCertificada('serie_nao_comunicada', 'Série não comunicada.'))
    await expect(emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado })).rejects.toThrow('Série')
    expect(lire(CLE_BROUILLONS)).toEqual([])
  })

  it('refus avant création, mais brouillon d’un essai précédent : gardé (cet essai a pu créer la fatura)', async () => {
    const emitirCertificado = vi.fn()
      .mockRejectedValueOnce(new ErroFaturaCertificada('indisponivel', 'O InvoiceXpress não respondeu.'))
      .mockRejectedValueOnce(new ErroFaturaCertificada('nao_configurado', 'Não configurado.'))
    await expect(emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado })).rejects.toThrow()
    await expect(emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado })).rejects.toThrow()
    expect(lire(CLE_BROUILLONS)).toHaveLength(1)
  })

  it('numéro déjà porté par un autre document du navigateur : rien d’enregistré en double', async () => {
    localStorage.setItem(CLE_DOCS, JSON.stringify([{ id: 'autre', docNumber: 'FT 2026/8', status: 'envoye' }]))
    const emitirCertificado = vi.fn().mockResolvedValue({ docNumber: 'FT 2026/8', docDate: '2026-11-30', invoicexpress: DADOS })
    const e = await emitDocument({ payload: adiantamento(), artisanId: ART, getNumber: vi.fn(), emitirCertificado }).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(ErroFaturaCertificada)
    expect((e as Error).message).toContain('FT 2026/8')
    expect(lire(CLE_DOCS)).toHaveLength(1)
  })

  it('autre société : aucune option, numérotation d’avant', () => {
    expect(opcaoEmissaoCertificada(false)).toEqual({})
    expect(typeof opcaoEmissaoCertificada(true).emitirCertificado).toBe('function')
  })
})

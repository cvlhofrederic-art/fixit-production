// PDF d'une fatura certifiée par InvoiceXpress (lib/pdf/devis-pdf-v3.ts), demande de Frédéric du 30/11/2026 : l'ATCUD
// juste au-dessus du QR, le QR, les 4 caractères de la signature et « Processado por programa certificado n.º 192/AT ».
// ATCUD au pied de chaque autre page (FAQ 4325 de l'AT) ; QR sur la dernière page (FAQ 4125 : première ou dernière).
import { describe, it, expect, beforeAll, vi } from 'vitest'
import QRCode from 'qrcode'
import { generateDevisPdfV3, problemaCertificacao, type PdfV3Input } from '@/lib/pdf/devis-pdf-v3'
import type { DadosCertificacaoPdf } from '@/lib/invoicexpress/societes'
import { entreePdfV3, textesPdfV3, traductionPt } from './helpers/entree-pdf-v3'

let QR = ''
beforeAll(async () => {
  vi.stubGlobal('open', vi.fn())
  // NIF fictifs (dépôt public).
  QR = await QRCode.toDataURL('A:999999990*B:123456789*C:PT*D:FT*E:N*F:20261130*G:FT 2026/7*H:ABCD1234-7', { width: 200, margin: 1 })
})

const certificacao = (surcharge: Partial<DadosCertificacaoPdf> = {}): DadosCertificacaoPdf =>
  ({ numero: 'FT 2026/7', atcud: 'ABCD1234-7', hash4: 'J4ay', qrPng: QR, total: 1537.5, ...surcharge })

const LIGNE = { id: 1, description: 'Limpeza de telhado', qty: 100, unit: 'm2', priceHT: 12.5, tvaRate: 23, totalHT: 1250 }

function fatura(surcharge: Partial<PdfV3Input> = {}): PdfV3Input {
  return entreePdfV3({
    locale: 'pt', t: traductionPt, localeFormats: { currencyFormat: (n: number) => `${n.toFixed(2)} €`, taxLabel: 'IVA' },
    docType: 'facture', factureSubType: 'standard', docNumber: 'FT 2026/7', docTitle: 'Limpeza de telhado', docDate: '2026-11-30',
    companyName: 'VITFIX CONSTRUÇÕES', companyStatus: 'lda', clientName: 'Carlos Pinto',
    lines: [LIGNE], laborLines: [LIGNE], subtotalHT: 1250, totalTTC: 1537.5, tvaBreakdown: [{ rate: 23, base: 1250, amount: 287.5 }],
    certificacaoAt: certificacao(),
    ...surcharge,
  })
}

const MENCAO = 'J4ay-Processado por programa certificado n.º 192/AT'

describe('fatura certifiée : bloc ATCUD + QR + signature', () => {
  it('une page : ATCUD une fois (au-dessus du QR), mention du programme certifié, QR en image', async () => {
    const textes = await textesPdfV3(fatura())
    expect(textes.filter(t => t === 'ATCUD:ABCD1234-7')).toHaveLength(1)
    expect(textes).toContain(MENCAO)
    // L'ATCUD est écrit juste avant la mention (même bloc) : rien d'autre entre eux.
    const i = textes.indexOf('ATCUD:ABCD1234-7')
    expect(textes[i + 1]).toBe(MENCAO)
    // Plus de « gerado por Vitfix Pro » : Vitfix Pro n'est pas le programme certifié.
    expect(textes.join(' ')).not.toMatch(/gerado por Vitfix Pro/)
    expect(textes).toContain('FT 2026/7')
    const { pdfArrayBuffer } = await generateDevisPdfV3(fatura())
    expect(Buffer.from(pdfArrayBuffer).toString('latin1').match(/\/Subtype \/Image/g)?.length).toBe(1)
  })

  it('plusieurs pages : ATCUD au pied de chaque page, bloc QR sur la dernière', async () => {
    const lignes = Array.from({ length: 70 }, (_, k) => ({ ...LIGNE, id: k + 1, description: `Trabalho ${k + 1}`, qty: 1, priceHT: 10, totalHT: 10 }))
    const textes = await textesPdfV3(fatura({ lines: lignes, laborLines: lignes, subtotalHT: 700, totalTTC: 861, tvaBreakdown: [{ rate: 23, base: 700, amount: 161 }], certificacaoAt: certificacao({ total: 861 }) }))
    const paginas = textes.filter(t => /^Página \d+\/\d+$/.test(t))
    const total = paginas.length
    expect(total).toBeGreaterThan(1)
    expect(textes.filter(t => t === 'ATCUD:ABCD1234-7')).toHaveLength(total)
    // La mention (et le QR) se trouve entre le pied de l'avant-dernière page et celui de la dernière.
    const iMencao = textes.indexOf(MENCAO)
    expect(iMencao).toBeGreaterThan(textes.indexOf(`Página ${total - 1}/${total}`))
    expect(iMencao).toBeLessThan(textes.indexOf(`Página ${total}/${total}`))
  })

  it('avec une annexe de photos : bloc QR sur une dernière page après l’annexe', async () => {
    // jsdom ne charge aucune image : la photo échoue tout de suite (cadre « photo indisponible » de l'annexe).
    class ImageEnEchec {
      onload: (() => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      crossOrigin = ''
      set src(_v: string) { setTimeout(() => this.onerror?.(new Error('indisponible')), 0) }
    }
    vi.stubGlobal('Image', ImageEnEchec)
    const textes = await textesPdfV3(fatura({ selectedPhotos: [{ id: 'p1', url: 'https://exemplo.invalid/p.jpg', label: 'Telhado' }] as never }))
    const total = textes.filter(t => /^Página \d+\/\d+$/.test(t)).length
    expect(textes.indexOf(MENCAO)).toBeGreaterThan(textes.indexOf(`Página ${total - 1}/${total}`))
  })

  it('nom du fichier sans espace ni barre oblique', async () => {
    const { filename } = await generateDevisPdfV3(fatura())
    expect(filename).toBe('Fatura_FT_2026-7_Carlos_Pinto.pdf')
  })
})

describe('données certifiées refusées', () => {
  it.each<[string, Partial<PdfV3Input>, Partial<DadosCertificacaoPdf>]>([
    ['numéro différent de celui d’InvoiceXpress', { docNumber: 'FT-2026-003' }, {}],
    ['orçamento', { docType: 'devis' }, {}],
    ['document français', { locale: 'fr' }, {}],
    ['nota de crédito', { factureSubType: 'avoir' }, {}],
    ['ATCUD « N/D »', {}, { atcud: 'N/D-7' }],
    ['ATCUD vide', {}, { atcud: '' }],
    ['signature absente', {}, { hash4: '' }],
    ['QR absent', {}, { qrPng: '' }],
    ['total différent de celui de la fatura certifiée', { totalTTC: 1476 }, {}],
  ])('%s : le PDF n’est pas produit', async (_cas, doc, cert) => {
    const entree = fatura({ ...doc, certificacaoAt: certificacao(cert) })
    expect(problemaCertificacao(entree.certificacaoAt!, entree)).not.toBeNull()
    await expect(generateDevisPdfV3(entree)).rejects.toThrow(/Fatura certificada recusada/)
  })

  it('fatura sans données certifiées : rendu d’avant (pas d’ATCUD, mention Vitfix Pro)', async () => {
    const textes = await textesPdfV3(fatura({ docNumber: 'FT-2026-003', certificacaoAt: null }))
    expect(textes.some(t => t.startsWith('ATCUD'))).toBe(false)
    expect(textes.join(' ')).toMatch(/gerado por Vitfix Pro/)
  })
})

// La société garde son gabarit Vitfix (lib/pdf/modele-vitfix-fatura.ts) : mêmes données certifiées, même règle.
describe('fatura certifiée au gabarit Vitfix', () => {
  const vitfix = (surcharge: Partial<PdfV3Input> = {}) => fatura({ modele: 'vitfix-orcamento', ...surcharge })

  it('une page : ATCUD une fois (au-dessus du QR), mention du programme certifié, QR en image de 30 mm', async () => {
    const textes = await textesPdfV3(vitfix())
    expect(textes.filter(t => t === 'ATCUD:ABCD1234-7')).toHaveLength(1)
    expect(textes[textes.indexOf('ATCUD:ABCD1234-7') + 1]).toBe(MENCAO)
    expect(textes.join(' ')).not.toMatch(/\(Vitfix Pro\)/)
    const { pdfArrayBuffer, filename } = await generateDevisPdfV3(vitfix())
    const brut = Buffer.from(pdfArrayBuffer).toString('latin1')
    // 30 mm = 85,04 points.
    expect(brut).toMatch(/85\.0[34]\d* 0 0 85\.0[34]\d* [\d.]+ [\d.]+ cm/)
    expect(filename).toBe('Fatura_FT_2026-7_Carlos_Pinto.pdf')
  })

  it('plusieurs pages : ATCUD au pied de chaque page, bloc QR sur la dernière', async () => {
    const lignes = Array.from({ length: 70 }, (_, k) => ({ ...LIGNE, id: k + 1, description: `Trabalho ${k + 1}`, qty: 1, priceHT: 10, totalHT: 10 }))
    const textes = await textesPdfV3(vitfix({ lines: lignes, laborLines: lignes, subtotalHT: 700, totalTTC: 861, tvaBreakdown: [{ rate: 23, base: 700, amount: 161 }], certificacaoAt: certificacao({ total: 861 }) }))
    const total = textes.filter(t => /Página \d+ de \d+$/.test(t)).length
    expect(total).toBeGreaterThan(1)
    expect(textes.filter(t => t === 'ATCUD:ABCD1234-7')).toHaveLength(total)
    expect(textes.filter(t => t === MENCAO)).toHaveLength(1)
  })

  it('sans données certifiées : ni ATCUD ni mention, comme avant', async () => {
    const textes = await textesPdfV3(vitfix({ docNumber: 'FT-2026-003', certificacaoAt: null }))
    expect(textes.some(t => t.startsWith('ATCUD') || t.includes('programa certificado'))).toBe(false)
  })
})

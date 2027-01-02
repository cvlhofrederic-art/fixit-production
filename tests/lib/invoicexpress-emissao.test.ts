// Émission certifiée d'une fatura par InvoiceXpress (lib/invoicexpress/emissao.ts), demande de Frédéric du 30/11/2026 :
// à « Validar e guardar », client créé si besoin, fatura créée puis finalisée, ATCUD et saft_hash lus, QR récupéré ;
// jamais de numéro local ; ATCUD « N/D » (série non enregistrée à l'AT) = émission bloquée.
import { describe, it, expect } from 'vitest'
import { emitirFaturaInvoiceXpress, numeroImpresso, quatroCaracteres, atcudValido } from '@/lib/invoicexpress/emissao'
import { ErroApiInvoiceXpress, lerConfigInvoiceXpress, pedidoInvoiceXpress } from '@/lib/invoicexpress/api'
import { ErroEmissaoCertificada } from '@/lib/invoicexpress/erros'
import { clienteParaInvoiceXpress, itensParaInvoiceXpress, totaisDoDocumento, vencimento } from '@/lib/invoicexpress/fatura'
import { fauxInvoiceXpress, faturaDeTeste, type OptionsFaux } from '../helpers/faux-invoicexpress'

const CONFIG = { conta: 'vitfix-teste', chave: 'CHAVE-SECRETA-DE-TESTE', sequenciaId: null }
const AGORA = new Date('2026-11-30T10:00:00Z')

/** La fatura de faturaDeTeste(), déjà finalisée dans InvoiceXpress par une demande précédente. */
const DEJA_FINALE: OptionsFaux = {
  clienteExistenteNif: '123456789',
  clienteExistente: { name: 'Carlos Pinto', address: 'Rua das Flores 10', city: 'Marco de Canaveses', postal_code: '4630-204' },
  faturaExistente: {
    id: 4242, status: 'final', total: 1537.5, taxes: 287.5, date: '30/11/2026', reference: 'ORC-2026-005',
    client: { id: 900, name: 'Carlos Pinto', fiscal_id: '123456789' },
    items: [{ name: 'Limpeza e hidrofugação de telhado', description: 'Limpeza e hidrofugação de telhado', unit_price: '12.5', quantity: '100.0', tax: { name: 'IVA23' } }],
  },
}

function emitir(doc: Record<string, unknown>, opcoes: OptionsFaux = {}) {
  const faux = fauxInvoiceXpress(opcoes)
  const promessa = emitirFaturaInvoiceXpress(doc, {
    config: CONFIG, fetchImpl: faux.fetchImpl, esperar: async () => {}, agora: () => AGORA, tentativasQr: 4, pausaQrMs: 0,
  })
  return { faux, promessa }
}

const escritas = (faux: ReturnType<typeof fauxInvoiceXpress>) =>
  faux.appels.filter(a => a.metodo !== 'GET').map(a => `${a.metodo} ${a.caminho}`)

async function recusa(p: Promise<unknown>): Promise<ErroEmissaoCertificada> {
  const e = await p.then(() => null, (erro: unknown) => erro)
  expect(e).toBeInstanceOf(ErroEmissaoCertificada)
  return e as ErroEmissaoCertificada
}

describe('émission certifiée : parcours complet', () => {
  it('crée le client, la fatura (brouillon), la finalise, lit ATCUD et signature, récupère le QR', async () => {
    const { faux, promessa } = emitir(faturaDeTeste())
    const fatura = await promessa

    expect(fatura).toMatchObject({
      id: 4242, numero: 'FT 2026/7', sequenceNumber: '7/2026', atcud: 'ABCD1234-7', saftHash: 'J4ay', hash4: 'J4ay',
      qrUrl: 'https://cdn.exemplo.invalid/qr.png', data: '2026-11-30', total: 1537.5,
    })
    expect(fatura.qrPng).toMatch(/^data:image\/png;base64,iVBORw0KGgo/)
    // Le brouillon est toujours remplacé par le contenu actuel avant d'être finalisé.
    expect(escritas(faux)).toEqual([
      'POST /clients.json',
      'POST /invoices.json',
      'PUT /invoices/4242.json',
      'PUT /invoices/4242/change-state.json',
    ])
    // Compte et clé : sous-domaine du compte, clé en paramètre de chaque requête de l'API.
    const api = faux.appels.filter(a => a.hote !== 'cdn.exemplo.invalid')
    expect(new Set(api.map(a => a.hote))).toEqual(new Set(['vitfix-teste.app.invoicexpress.com']))
    expect(api.every(a => a.query.api_key === CONFIG.chave)).toBe(true)
  })

  it('corps de la fatura : série communiquée, taxe du compte, client par son NIF, clé d’idempotence = id du document', async () => {
    const { faux, promessa } = emitir(faturaDeTeste())
    await promessa
    const criacao = faux.appels.find(a => a.caminho === '/invoices.json')!.corpo as { invoice: Record<string, unknown>; proprietary_uid: string }
    expect(criacao.proprietary_uid).toBe('6f1c2a34-0000-4000-8000-00000000f001')
    expect(criacao.invoice).toMatchObject({
      date: '30/11/2026', due_date: '30/12/2026', sequence_id: '77', reference: 'ORC-2026-005',
      client: { name: 'Carlos Pinto', code: '123456789' },
      items: [{ name: 'Limpeza e hidrofugação de telhado', unit_price: 12.5, quantity: 100, tax: { name: 'IVA23' } }],
    })
    // Aucun numéro proposé par Vitfix Pro.
    expect(criacao.invoice).not.toHaveProperty('manual_sequence_number')
    const cliente = faux.appels.find(a => a.caminho === '/clients.json')!.corpo as { client: Record<string, unknown> }
    expect(cliente.client).toMatchObject({
      name: 'Carlos Pinto', code: '123456789', fiscal_id: '123456789', address: 'Rua das Flores 10',
      postal_code: '4630-204', city: 'Marco de Canaveses', country: 'Portugal', email: 'carlos@exemplo.invalid',
    })
  })

  it('forme réelle du compte (30/11/2026) : totaux dans « summary » sur création, mise à jour et lecture', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), { totaisEmSummary: true })
    const fatura = await promessa
    expect(fatura).toMatchObject({ numero: 'FT 2026/7', total: 1537.5 })
    expect(escritas(faux)).toContain('PUT /invoices/4242/change-state.json')
  })

  it('client déjà présent avec le même NIF et les mêmes coordonnées : ni création ni mise à jour', async () => {
    const memes = {
      name: 'Carlos Pinto', email: 'carlos@exemplo.invalid', address: 'Rua das Flores 10', city: 'Marco de Canaveses',
      postal_code: '4630-204', country: 'Portugal',
    }
    const { faux, promessa } = emitir(faturaDeTeste(), { clienteExistenteNif: '123456789', clienteExistente: memes })
    await promessa
    expect(escritas(faux).filter(e => e.includes('/clients'))).toEqual([])
  })

  it('client déjà présent dont le nom ou l’adresse a changé : mis à jour avant la fatura (même client des deux côtés)', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), { clienteExistenteNif: '123456789', clienteExistente: { name: 'C. Pinto', address: 'Rua Velha 1' } })
    await promessa
    // La fiche du client n'est touchée qu'une fois InvoiceXpress confirmé sur un brouillon.
    expect(escritas(faux)).toEqual(['POST /invoices.json', 'PUT /clients/900.json', 'PUT /invoices/4242.json', 'PUT /invoices/4242/change-state.json'])
    const creation = faux.appels.find(a => a.caminho === '/invoices.json')!.corpo as { invoice: { client: object } }
    expect(creation.invoice.client).toMatchObject({ name: 'C. Pinto' })
    const maj = faux.appels.find(a => a.caminho === '/clients/900.json')!.corpo as { client: Record<string, unknown> }
    expect(maj.client).toMatchObject({ name: 'Carlos Pinto', address: 'Rua das Flores 10', fiscal_id: '123456789' })
  })

  it('panne d’InvoiceXpress sur le QR seul, après la finalisation : la fatura est rendue sans PNG, pas en erreur', async () => {
    const { promessa } = emitir(faturaDeTeste(), { qrErro: 500 })
    const fatura = await promessa
    expect(fatura).toMatchObject({ numero: 'FT 2026/7', atcud: 'ABCD1234-7', qrPng: null })
  })

  it('QR encore en génération (202) puis prêt : redemandé jusqu’à son adresse', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), { qrEmGeracao: 2 })
    const fatura = await promessa
    expect(faux.estado.qrPedidos).toBe(3)
    expect(fatura.qrPng).toMatch(/^data:image\/png;base64,/)
  })

  it('QR jamais prêt pendant l’émission : la fatura est rendue sans PNG (redemandé avant le PDF)', async () => {
    const { promessa } = emitir(faturaDeTeste(), { qrEmGeracao: Infinity })
    const fatura = await promessa
    expect(fatura).toMatchObject({ numero: 'FT 2026/7', atcud: 'ABCD1234-7', qrUrl: null, qrPng: null })
  })
})

describe('moteur de la production (Workers Cloudflare)', () => {
  it('une redirection d’InvoiceXpress n’est jamais suivie (la clé est dans l’adresse) : erreur, un seul appel', async () => {
    const vus: Array<RequestInit['redirect']> = []
    const e = await pedidoInvoiceXpress(CONFIG, 'taxes.json', {}, async (_url, init) => {
      vus.push(init.redirect)
      return new Response(null, { status: 302, headers: { Location: 'https://ailleurs.exemplo.invalid/' } })
    }).then(() => null, (erro: unknown) => erro)
    expect(vus).toEqual(['manual'])
    expect(e).toBeInstanceOf(ErroApiInvoiceXpress)
    expect((e as ErroApiInvoiceXpress).status).toBe(302)
  })
})

describe('série de démonstration d’un compte d’essai (INVOICEXPRESSDEMO)', () => {
  const demo = (doc: Record<string, unknown>, opcoes: OptionsFaux, serieDemonstracao: boolean) => {
    const faux = fauxInvoiceXpress(opcoes)
    return { faux, promessa: emitirFaturaInvoiceXpress(doc, {
      config: CONFIG, fetchImpl: faux.fetchImpl, esperar: async () => {}, agora: () => AGORA, tentativasQr: 2, pausaQrMs: 0, serieDemonstracao,
    }) }
  }

  it('route (sans option) : la série de démonstration est refusée, même série par défaut', async () => {
    const { faux, promessa } = demo(faturaDeTeste(), { serieDemo: true }, false)
    expect((await recusa(promessa)).codigo).toBe('serie_nao_comunicada')
    expect(escritas(faux)).toEqual([])
  })

  it('script d’essai (--serie-demo) : émis dans la série de démonstration seule, ATCUD « N/D » accepté', async () => {
    const { faux, promessa } = demo(faturaDeTeste(), { serieDemo: true, atcud: 'N/D' }, true)
    const fatura = await promessa
    expect(fatura.atcud).toBe('N/D')
    const criacao = faux.appels.find(a => a.caminho === '/invoices.json')!.corpo as { invoice: Record<string, unknown> }
    expect(criacao.invoice.sequence_id).toBe('88')
  })

  it('script d’essai sans série de démonstration dans le compte : refus, jamais la série réelle', async () => {
    const { faux, promessa } = demo(faturaDeTeste(), {}, true)
    expect((await recusa(promessa)).codigo).toBe('serie_inexistente')
    expect(escritas(faux)).toEqual([])
  })
})

describe('émission bloquée', () => {
  it('série non communiquée à l’AT (code de validation « N/D ») : refus avant toute écriture', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), { codigoSerie: 'N/D' })
    const e = await recusa(promessa)
    expect(e.codigo).toBe('serie_nao_comunicada')
    expect(e.message).toMatch(/ATCUD N\/D/)
    expect(escritas(faux)).toEqual([])
  })

  it('ATCUD « N/D » rendu après la finalisation : non enregistré dans Vitfix Pro, message pour l’annuler', async () => {
    const { promessa } = emitir(faturaDeTeste(), { atcud: 'N/D' })
    const e = await recusa(promessa)
    expect(e.codigo).toBe('atcud_invalido')
    expect(e.message).toContain('FT 2026/7')
  })

  it('totaux différents de ceux de Vitfix Pro : brouillon mis à jour une fois, jamais finalisé', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), { totaisForcados: { total: 1537.51, taxes: 287.51 } })
    const e = await recusa(promessa)
    expect(e.codigo).toBe('totais_divergentes')
    expect(e.message).toContain('1537,51 €')
    expect(e.message).toContain('1537,50 €')
    expect(escritas(faux)).toEqual(['POST /clients.json', 'POST /invoices.json', 'PUT /invoices/4242.json'])
  })

  it('ligne négative (déduction d’adiantamento) : refus avant toute écriture', async () => {
    const doc = faturaDeTeste({ customTables: [{ id: 'acomptes-deduits', name: 'Adiantamentos', lines: [{ id: 9, description: 'Adiantamento FT 2026/3', qty: 1, priceHT: -500, tvaRate: 23, totalHT: -500 }] }] })
    const { faux, promessa } = emitir(doc)
    expect((await recusa(promessa)).codigo).toBe('linhas_negativas')
    expect(escritas(faux)).toEqual([])
  })

  it('ligne chiffrée sans désignation (comptée par InvoiceXpress, écartée du PDF de la liste) : refus', async () => {
    const doc = faturaDeTeste({ lines: [...(faturaDeTeste().lines as unknown[]), { id: 2, description: '  ', qty: 1, priceHT: 200, tvaRate: 23, totalHT: 200 }] })
    const { faux, promessa } = emitir(doc)
    const e = await recusa(promessa)
    expect(e.codigo).toBe('linha_sem_designacao')
    expect(e.message).toContain('linha 2')
    expect(escritas(faux)).toEqual([])
  })

  it('désignation de plus de 200 caractères (tronquée en silence par InvoiceXpress) : refus', async () => {
    const doc = faturaDeTeste({ lines: [{ id: 1, description: 'x'.repeat(201), qty: 1, priceHT: 10, tvaRate: 23, totalHT: 10 }] })
    const { promessa } = emitir(doc)
    const e = await recusa(promessa)
    expect(e.codigo).toBe('descricao_longa')
    expect(e.message).toContain('linha 1')
  })

  it('ligne à 0 % en régime normal, sans motif d’exonération : refus', async () => {
    const doc = faturaDeTeste({ lines: [{ id: 1, description: 'Serviço', qty: 1, priceHT: 10, tvaRate: 0, totalHT: 10 }] })
    expect((await recusa(emitir(doc).promessa)).codigo).toBe('isencao_sem_motivo')
  })

  it('taux absent du compte : refus', async () => {
    const doc = faturaDeTeste({ lines: [{ id: 1, description: 'Serviço', qty: 1, priceHT: 10, tvaRate: 20, totalHT: 10 }] })
    const e = await recusa(emitir(doc).promessa)
    expect(e.codigo).toBe('taxa_inexistente')
    expect(e.message).toContain('20 %')
  })

  it('client du même code avec un autre NIF : refus', async () => {
    const e = await recusa(emitir(faturaDeTeste(), { clienteExistenteNif: '999999990' }).promessa)
    expect(e.codigo).toBe('cliente_nif_diferente')
  })

  it('document déjà finalisé dans InvoiceXpress avec d’autres totaux : refus, rien de finalisé à nouveau', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), { faturaExistente: { id: 4242, status: 'final', total: 99, taxes: 1, inverted_sequence_number: '2026/5' } })
    const e = await recusa(promessa)
    expect(e.codigo).toBe('ja_emitida_outros_valores')
    expect(e.message).toContain('FT 2026/5')
    expect(escritas(faux)).not.toContain('PUT /invoices/4242/change-state.json')
  })

  it('erreurs de l’API : clé refusée, InvoiceXpress injoignable, demande concurrente, refus 422', async () => {
    expect((await recusa(emitir(faturaDeTeste(), { statutGlobal: 401 }).promessa)).codigo).toBe('autenticacao')
    expect((await recusa(emitir(faturaDeTeste(), { statutGlobal: 503 }).promessa)).codigo).toBe('indisponivel')
    expect((await recusa(emitir(faturaDeTeste(), { recusaCriacao: 'This document is being saved by another request. Please try again.' }).promessa)).codigo).toBe('em_curso')
    const e = await recusa(emitir(faturaDeTeste(), { recusaCriacao: 'NIF inválido' }).promessa)
    expect(e.codigo).toBe('recusada')
    expect(e.message).toContain('NIF inválido')
  })
})

describe('reprise d’une émission interrompue', () => {
  it('brouillon d’une demande précédente aux mêmes totaux (client ou date changés) : remplacé par le contenu actuel, puis finalisé', async () => {
    const ancien = { id: 4242, status: 'draft', total: 1537.5, taxes: 287.5, date: '29/11/2026' }
    const doc = faturaDeTeste({ clientName: 'Carlos Pinto Lda', clientSiret: '987654321' })
    const { faux, promessa } = emitir(doc, { faturaExistente: ancien })
    const fatura = await promessa
    expect(escritas(faux).slice(-2)).toEqual(['PUT /invoices/4242.json', 'PUT /invoices/4242/change-state.json'])
    const maj = faux.appels.find(a => a.caminho === '/invoices/4242.json' && a.metodo === 'PUT')!.corpo as { invoice: Record<string, unknown> }
    expect(maj.invoice).toMatchObject({ date: '30/11/2026', client: { name: 'Carlos Pinto Lda', code: '987654321' } })
    expect(fatura.data).toBe('2026-11-30')
  })

  it('fatura déjà finalisée aux mêmes totaux (navigateur fermé après la finalisation) : relue, pas refinalisée', async () => {
    const { faux, promessa } = emitir(faturaDeTeste(), DEJA_FINALE)
    const fatura = await promessa
    expect(fatura).toMatchObject({ numero: 'FT 2026/7', atcud: 'ABCD1234-7' })
    expect(escritas(faux)).toEqual(['POST /invoices.json'])
  })

  it.each([
    ['nom du client', { clientName: 'Carlos Pinto Lda' }],
    ['adresse du client', { clientStreet: 'Rua Nova 2' }],
    ['désignation', { lines: [{ id: 1, description: 'Pintura da fachada', qty: 100, unit: 'm2', priceHT: 12.5, tvaRate: 23, totalHT: 1250 }] }],
    ['référence', { sourceDevisNumber: 'ORC-2026-009' }],
  ])('déjà finalisée, puis %s modifié : refus avec le numéro existant, rien n’est réécrit', async (_, changement) => {
    const { faux, promessa } = emitir(faturaDeTeste(changement), DEJA_FINALE)
    const e = await recusa(promessa)
    expect(e.codigo).toBe('ja_emitida_outro_conteudo')
    expect(e.message).toContain('FT 2026/7')
    expect(escritas(faux)).toEqual(['POST /invoices.json'])
  })

  it('brouillon dont InvoiceXpress rend un autre client : pas finalisé', async () => {
    const faux = fauxInvoiceXpress()
    const autre = async (url: string, init?: RequestInit) => {
      const r = await faux.fetchImpl(url, init)
      if ((init?.method ?? 'GET') !== 'GET' || !url.includes('/invoices/4242.json')) return r
      const { invoice } = await r.json() as { invoice: object }
      return new Response(JSON.stringify({ invoice: { ...invoice, client: { id: 901, name: 'Outra Pessoa' } } }), { status: 200 })
    }
    const e = await recusa(emitirFaturaInvoiceXpress(faturaDeTeste(), { config: CONFIG, fetchImpl: autre, esperar: async () => {}, agora: () => AGORA }))
    expect(e.codigo).toBe('cliente_divergente')
    expect(escritas(faux)).not.toContain('PUT /invoices/4242/change-state.json')
  })
})

describe('refus avant toute écriture', () => {
  it('adiantamento pris sur une fatura : aucun appel à InvoiceXpress', async () => {
    const { faux, promessa } = emitir(faturaDeTeste({ factureSubType: 'acompte', parentInvoiceNumber: 'FT 2026/5', sourceDevisNumber: undefined }))
    expect((await recusa(promessa)).codigo).toBe('adiantamento_sobre_fatura')
    expect(faux.appels).toEqual([])
  })

  it('adiantamento sur un orçamento : émis', async () => {
    const { promessa } = emitir(faturaDeTeste({ factureSubType: 'acompte', parentInvoiceNumber: 'ORC-2026-005' }))
    await expect(promessa).resolves.toMatchObject({ numero: 'FT 2026/7' })
  })

  it.each([
    ['professionnel sans NIF', { clientType: 'professionnel', clientSiret: '' }],
    ['professionnel portugais à 8 chiffres', { clientType: 'professionnel', clientSiret: '12345678' }],
    ['particulier au NIF incomplet', { clientType: 'particulier', clientSiret: '12345' }],
  ])('%s : refusé, rien n’est écrit', async (_, changement) => {
    const { faux, promessa } = emitir(faturaDeTeste(changement))
    expect((await recusa(promessa)).codigo).toBe('cliente_sem_nif')
    expect(escritas(faux)).toEqual([])
  })

  it('NIF étranger d’un professionnel, particulier sans NIF ou avec : acceptés, NIF envoyé quand il y en a un', () => {
    expect(clienteParaInvoiceXpress(faturaDeTeste({ clientType: 'professionnel', clientSiret: 'ESB12345678' })).fiscal_id).toBe('ESB12345678')
    expect(clienteParaInvoiceXpress(faturaDeTeste({ clientType: 'professionnel', clientSiret: '98765', clientCountry: 'France' })).fiscal_id).toBe('98765')
    expect(clienteParaInvoiceXpress(faturaDeTeste({ clientType: 'particulier', clientSiret: '' })).fiscal_id).toBeUndefined()
    expect(clienteParaInvoiceXpress(faturaDeTeste({ clientType: 'particulier', clientSiret: '123 456 789' })).fiscal_id).toBe('123456789')
  })
})

describe('correspondance du document', () => {
  it('autoliquidation de la construction : taxe à 0 % et motif M31 (art. 2.º, n.º 1, al. j) do CIVA)', async () => {
    const { faux, promessa } = emitir(faturaDeTeste({ regimeTva: 'autoliquidation_btp' }))
    const fatura = await promessa
    expect(fatura.total).toBe(1250)
    const corpo = faux.appels.find(a => a.caminho === '/invoices.json')!.corpo as { invoice: Record<string, unknown> }
    expect(corpo.invoice).toMatchObject({ tax_exemption: 'M31', tax_exemption_code: 'M31' })
    expect((corpo.invoice.items as Array<{ tax: { name: string } }>)[0].tax.name).toBe('IVA0')
  })

  it('remises : de ligne en pourcentage, commerciale globale ; totaux identiques au formulaire', async () => {
    const doc = faturaDeTeste({
      lines: [
        { id: 1, description: 'Telhado', qty: 10, priceHT: 100, tvaRate: 23, totalHT: 900, remise: { type: 'pourcentage', valeur: 10 } },
        { id: 2, description: 'Pintura', qty: 1, priceHT: 500, tvaRate: 6, totalHT: 500 },
      ],
      remiseGlobale: { type: 'pourcentage', valeur: 5 },
    })
    const esperado = totaisDoDocumento(doc)
    const { faux, promessa } = emitir(doc)
    const fatura = await promessa
    expect(fatura.total).toBe(esperado.total)
    const corpo = faux.appels.find(a => a.caminho === '/invoices.json')!.corpo as { invoice: Record<string, unknown> }
    expect(corpo.invoice.global_discount).toEqual({ value_type: 'percentage', value: 5 })
    expect((corpo.invoice.items as Array<Record<string, unknown>>)[0]).toMatchObject({ discount: 10, tax: { name: 'IVA23' } })
    expect((corpo.invoice.items as Array<Record<string, unknown>>)[1]).toMatchObject({ tax: { name: 'IVA6' } })
  })

  it('lignes à 0 € (titres) écartées ; sections masquées non facturées', () => {
    const doc = faturaDeTeste({
      lines: [{ id: 1, description: 'Telhado', qty: 1, priceHT: 100, tvaRate: 23 }, { id: 2, description: 'Nota', qty: 1, priceHT: 0, tvaRate: 23 }],
      materialLines: [{ id: 3, description: 'Telha', qty: 1, priceHT: 50, tvaRate: 23 }], materialLinesEnabled: false,
    })
    expect(itensParaInvoiceXpress(doc, [{ name: 'IVA23', value: 23 }]).itens.map(i => i.name)).toEqual(['Telhado'])
  })

  it('client sans NIF : code stable tiré du nom et de l’adresse, sans fiscal_id', () => {
    const a = clienteParaInvoiceXpress(faturaDeTeste({ clientSiret: '' }))
    const b = clienteParaInvoiceXpress(faturaDeTeste({ clientSiret: '' }))
    expect(a.code).toMatch(/^VF-[0-9a-f]{12}$/)
    expect(a.code).toBe(b.code)
    expect(a).not.toHaveProperty('fiscal_id')
  })

  it('échéance selon le délai de paiement', () => {
    expect(vencimento(AGORA, '30 jours')).toBe('30/12/2026')
    expect(vencimento(AGORA, '15 dias')).toBe('15/12/2026')
    expect(vencimento(AGORA, 'Comptant à réception')).toBe('30/11/2026')
    expect(vencimento(AGORA, '45 jours fin de mois')).toBe('31/01/2027')
    expect(vencimento(AGORA, '2027-03-15')).toBe('15/03/2027')
    expect(vencimento(AGORA, '')).toBe('30/12/2026')
  })

  it('numéro imprimé, 4 caractères de la signature, ATCUD', () => {
    expect(numeroImpresso({ inverted_sequence_number: '2026/12' })).toBe('FT 2026/12')
    expect(numeroImpresso({ sequence_number: '12/A' })).toBe('FT A/12')
    expect(numeroImpresso({})).toBeNull()
    expect(quatroCaracteres('J4ay')).toBe('J4ay')
    const longa = 'abcdefghijKLMNOPQRSTuvwxyz0123456789'
    expect(quatroCaracteres(longa)).toBe('aKu4')
    expect(quatroCaracteres('abc')).toBeNull()
    expect(atcudValido('ABCD1234-7')).toBe(true)
    expect(atcudValido('N/D')).toBe(false)
    expect(atcudValido('N/D-7')).toBe(false)
    expect(atcudValido('')).toBe(false)
  })
})

describe('configuration et secret', () => {
  it('configuration lue dans l’environnement ; absente ou sous-domaine invalide : null', () => {
    expect(lerConfigInvoiceXpress({ INVOICEXPRESS_ACCOUNT_NAME: 'vitfix', INVOICEXPRESS_API_KEY: 'k', INVOICEXPRESS_SEQUENCE_ID: '77' }))
      .toEqual({ conta: 'vitfix', chave: 'k', sequenciaId: '77' })
    expect(lerConfigInvoiceXpress({ INVOICEXPRESS_ACCOUNT_NAME: 'vitfix' })).toBeNull()
    expect(lerConfigInvoiceXpress({ INVOICEXPRESS_ACCOUNT_NAME: 'evil.com/x', INVOICEXPRESS_API_KEY: 'k' })).toBeNull()
  })

  it('la clé de l’API n’apparaît dans aucune erreur, même réseau', async () => {
    const reseau = async () => { throw new TypeError(`fetch failed https://x.app.invoicexpress.com/?api_key=${CONFIG.chave}`) }
    const e1 = await pedidoInvoiceXpress(CONFIG, 'taxes.json', {}, reseau).catch((e: unknown) => e) as ErroApiInvoiceXpress
    expect(e1).toBeInstanceOf(ErroApiInvoiceXpress)
    expect(e1.message).not.toContain(CONFIG.chave)
    const recusa401 = async () => new Response(JSON.stringify({ errors: [{ error: 'Authentication Error' }] }), { status: 401 })
    const e2 = await pedidoInvoiceXpress(CONFIG, 'taxes.json', {}, recusa401).catch((e: unknown) => e) as ErroApiInvoiceXpress
    expect(e2.status).toBe(401)
    expect(e2.message).not.toContain(CONFIG.chave)
  })
})

// Faux serveur de l'API InvoiceXpress v2 (https://docs.invoicexpress.com/v2), pour les tests de l'émission certifiée
// (lib/invoicexpress/emissao.ts) : séries, taxes, clients, faturas (brouillon → finalisée), code QR et son PNG.
// Les totaux d'une fatura sont recalculés depuis ses articles, comme le ferait InvoiceXpress (ou forcés par le test).
import QRCode from 'qrcode'

export interface AppelFaux {
  metodo: string
  hote: string
  caminho: string
  query: Record<string, string>
  corpo: unknown
}

export interface OptionsFaux {
  /** Code de validation AT de la série des faturas (« N/D » : série non communiquée). */
  codigoSerie?: string
  /** ATCUD rendu après la finalisation. */
  atcud?: string
  saftHash?: string
  /** Client déjà présent (recherche par code), avec ce NIF. */
  clienteExistenteNif?: string | null
  /** Document rendu par la création (clé d'idempotence déjà utilisée). */
  faturaExistente?: Record<string, unknown>
  /** Totaux imposés à toute fatura (écart d'arrondi simulé). */
  totaisForcados?: { total: number; taxes: number }
  /** Nombre de réponses 202 du code QR avant son adresse (Infinity : jamais prêt). */
  qrEmGeracao?: number
  /** Statut rendu par toutes les requêtes à l'API (401, 500…). */
  statutGlobal?: number
  /** Message 422 de la création. */
  recusaCriacao?: string
  /** Statut d'erreur du code QR (500 : panne d'InvoiceXpress sur le QR seul). */
  qrErro?: number
  /** Nom et adresse du client existant (recherche par code). */
  clienteExistente?: Record<string, unknown>
  /** Compte d'essai : seule série = INVOICEXPRESSDEMO (id 88), série par défaut, non communiquée (« N/D »). */
  serieDemo?: boolean
  /**
   * Forme constatée sur le compte réel (30/11/2026) : création, mise à jour et lecture rendent les totaux dans
   * `summary`, pas à la racine (seule la réponse du changement d'état les met à la racine).
   */
  totaisEmSummary?: boolean
}

const TAXES = [
  { name: 'IVA23', value: '23.0', region: 'PT' },
  { name: 'IVA13', value: '13.0', region: 'PT' },
  { name: 'IVA6', value: '6.0', region: 'PT' },
  { name: 'IVA0', value: '0.0', region: 'PT' },
  { name: 'IVA22', value: '22.0', region: 'PT-MA' },
]

const r2 = (n: number) => Math.round(n * 100) / 100

function totais(itens: Array<Record<string, unknown>>, desconto?: { value_type: string; value: number }) {
  let base = 0
  const porTaxa = new Map<number, number>()
  for (const i of itens) {
    const sub = r2(Number(i.quantity) * Number(i.unit_price) * (1 - (Number(i.discount) || 0) / 100))
    const taxa = Number(TAXES.find(t => t.name === (i.tax as { name: string }).name)?.value ?? 23)
    base += sub
    porTaxa.set(taxa, (porTaxa.get(taxa) ?? 0) + sub)
  }
  const fator = desconto ? (desconto.value_type === 'percentage' ? 1 - desconto.value / 100 : 1 - desconto.value / base) : 1
  let taxes = 0
  for (const [taxa, b] of porTaxa) taxes += r2(r2(b * fator) * taxa / 100)
  const semImpostos = r2(base * fator)
  return { before_taxes: semImpostos, taxes: r2(taxes), total: r2(semImpostos + taxes) }
}

export async function pngDeTeste(): Promise<Uint8Array> {
  const dataUrl = await QRCode.toDataURL('https://exemplo.invalid/qr', { width: 120, margin: 1 })
  return new Uint8Array(Buffer.from(dataUrl.split(',')[1], 'base64'))
}

export function fauxInvoiceXpress(opcoes: OptionsFaux = {}) {
  const appels: AppelFaux[] = []
  const estado = { fatura: null as Record<string, unknown> | null, finalizada: false, qrPedidos: 0, cliente: {} as Record<string, unknown> }
  const comCliente = (c: Record<string, unknown>) => { estado.cliente = c; return { client: c } }
  /** Contenu d'une fatura tel que l'API le rend : client de la conta, articles (nombres en texte), référence. */
  const conteudo = (inv: Record<string, unknown>) => ({
    client: { id: estado.cliente.id, name: (inv.client as { name: string }).name, fiscal_id: estado.cliente.fiscal_id || '999999990' },
    items: (inv.items as Array<Record<string, unknown>>).map(i => ({ ...i, unit_price: String(i.unit_price), quantity: String(i.quantity) })),
    reference: inv.reference ?? '', tax_exemption: inv.tax_exemption,
  })
  let png: Uint8Array | null = null

  const json = (status: number, corpo: unknown) => new Response(corpo === undefined ? '' : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
  /** Document tel que le rendent création, mise à jour et lecture (totaux dans `summary` si demandé). */
  const forma = (f: Record<string, unknown>) => {
    if (!opcoes.totaisEmSummary) return f
    const { sum, before_taxes, taxes, total, ...resto } = f
    return { ...resto, summary: { sum, before_taxes, taxes, total } }
  }

  const fetchImpl = async (url: string, init: RequestInit = {}): Promise<Response> => {
    // Comme le moteur des Workers (la production), plus strict que Node : sans cela, un test vert cache une panne.
    if (init.redirect && init.redirect !== 'follow' && init.redirect !== 'manual') {
      throw new TypeError(`Invalid redirect value, must be one of "follow" or "manual" : ${init.redirect}`)
    }
    const u = new URL(url)
    const query: Record<string, string> = {}
    u.searchParams.forEach((v, k) => { query[k] = v })
    const metodo = (init.method || 'GET').toUpperCase()
    const corpo = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    appels.push({ metodo, hote: u.hostname, caminho: u.pathname, query, corpo })

    if (u.hostname === 'cdn.exemplo.invalid') {
      png ??= await pngDeTeste()
      // Octets bruts (un Blob de jsdom serait converti en texte par la Response de Node).
      return new Response(png as unknown as BodyInit, { status: 200, headers: { 'Content-Type': 'image/png' } })
    }
    if (opcoes.statutGlobal) return json(opcoes.statutGlobal, { errors: [{ error: 'Authentication Error' }] })

    const p = u.pathname
    if (p === '/sequences.json') {
      if (opcoes.serieDemo) {
        return json(200, { sequences: [{ id: 88, serie: 'INVOICEXPRESSDEMO', default_sequence: 1, current_invoice_validation_code: 'N/D' }] })
      }
      return json(200, { sequences: [
        { id: 55, serie: '2025', default_sequence: 0, current_invoice_validation_code: 'ZZZZ9999' },
        { id: 77, serie: '2026', default_sequence: 1, current_invoice_number: 6, current_invoice_validation_code: opcoes.codigoSerie ?? 'ABCD1234' },
      ] })
    }
    if (p === '/taxes.json') return json(200, { taxes: TAXES })
    if (p === '/clients/find-by-code.json') {
      if (opcoes.clienteExistenteNif === undefined) return json(404, { errors: [{ error: 'Client not found' }] })
      return json(200, comCliente({ id: 900, name: 'Cliente', code: query.client_code, fiscal_id: opcoes.clienteExistenteNif ?? '', ...opcoes.clienteExistente }))
    }
    if (p === '/clients.json' && metodo === 'POST') return json(201, comCliente({ id: 901, ...(corpo as { client: object }).client }))
    if (p === '/clients/900.json' && metodo === 'PUT') return json(200, comCliente({ id: 900, ...(corpo as { client: object }).client }))
    if (p === '/invoices.json' && metodo === 'POST') {
      if (opcoes.recusaCriacao) return json(422, { errors: [{ error: opcoes.recusaCriacao }] })
      // Clé d'idempotence déjà utilisée : le document d'origine, tel qu'il est (brouillon ou finalisé).
      if (opcoes.faturaExistente) {
        estado.fatura = estado.fatura ?? { ...opcoes.faturaExistente }
        estado.finalizada = estado.finalizada || opcoes.faturaExistente.status === 'final'
        return json(201, { invoice: forma({ ...estado.fatura, status: estado.finalizada ? 'final' : estado.fatura.status }) })
      }
      const inv = (corpo as { invoice: Record<string, unknown> }).invoice
      estado.fatura = { id: 4242, status: 'draft', date: inv.date, ...conteudo(inv), ...(opcoes.totaisForcados ?? totais(inv.items as Array<Record<string, unknown>>, inv.global_discount as never)) }
      return json(201, { invoice: forma(estado.fatura) })
    }
    if (p === '/invoices/4242.json' && metodo === 'PUT') {
      const inv = (corpo as { invoice: Record<string, unknown> }).invoice
      estado.fatura = { ...estado.fatura, date: inv.date, ...conteudo(inv), ...(opcoes.totaisForcados ?? totais(inv.items as Array<Record<string, unknown>>, inv.global_discount as never)) }
      return json(200, { invoice: forma(estado.fatura!) })
    }
    if (p === '/invoices/4242/change-state.json' && metodo === 'PUT') {
      estado.finalizada = true
      estado.fatura = { ...estado.fatura, status: 'final' }
      return json(200, { invoice: estado.fatura })
    }
    if (p === '/invoices/4242.json' && metodo === 'GET') {
      const f = estado.fatura ?? {}
      return json(200, { invoice: forma(estado.finalizada
        ? { ...f, status: 'final', sequence_number: '7/2026', inverted_sequence_number: '2026/7', atcud: opcoes.atcud ?? 'ABCD1234-7',
            saft_hash: opcoes.saftHash ?? 'J4ay', date: f.date ?? '30/11/2026', permalink: 'https://web.invoicexpress.com/documents/x' }
        : { ...f }) })
    }
    if (p === '/api/qr_codes/4242.json') {
      estado.qrPedidos++
      if (opcoes.qrErro) return json(opcoes.qrErro, { errors: [{ error: 'There was an error generating the QR code.' }] })
      if (estado.qrPedidos <= (opcoes.qrEmGeracao ?? 0)) return json(202, { qr_code: { message: 'QR Code is being generated' } })
      return json(200, { qr_code: { url: 'https://cdn.exemplo.invalid/qr.png' } })
    }
    return json(404, { errors: [{ error: 'Document not found' }] })
  }

  return { fetchImpl, appels, estado }
}

/** Fatura du formulaire BTP d'une société portugaise : 100 m² à 12,50 € HT, IVA 23 % (1 537,50 € TTC). */
export function faturaDeTeste(surcharge: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '6f1c2a34-0000-4000-8000-00000000f001',
    docType: 'facture', factureSubType: 'standard', docNumber: '', status: 'brouillon',
    clientName: 'Carlos Pinto', clientSiret: '123456789', clientStreet: 'Rua das Flores 10', clientPostalCode: '4630-204',
    clientCity: 'Marco de Canaveses', clientCountry: 'Portugal', clientEmail: 'carlos@exemplo.invalid',
    regimeTva: 'classique', paymentDelay: '30 jours', sourceDevisNumber: 'ORC-2026-005',
    lines: [{ id: 1, description: 'Limpeza e hidrofugação de telhado', qty: 100, unit: 'm2', priceHT: 12.5, tvaRate: 23, totalHT: 1250 }],
    materialLines: [], fraisLines: [], customTables: [],
    ...surcharge,
  }
}

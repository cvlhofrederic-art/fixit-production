/**
 * Émission d'une fatura par InvoiceXpress (programa certificado n.º 192/AT), dans l'ordre :
 *
 *   1. série : celle de la configuration ou la série par défaut du compte ; son code de validation AT pour les
 *      faturas doit exister (« N/D » = série non communiquée à l'AT → refus AVANT toute création) ;
 *   2. taxes du compte (nom de la taxe de chaque taux) ;
 *   3. client : retrouvé par son code (le NIF), créé s'il n'existe pas ;
 *   4. création de la fatura (brouillon), avec l'identifiant stable du document comme clé d'idempotence ;
 *   5. brouillon toujours remplacé par le contenu actuel (il peut venir d'une demande précédente), puis contrôle des
 *      totaux contre ceux de Vitfix Pro : en cas d'écart, il reste en brouillon (jamais finalisé, jamais supprimé) ;
 *   6. passage en « finalized », relecture : numéro, ATCUD (refus de « N/D »), signature (saft_hash) ;
 *   7. code QR (généré de façon asynchrone : 202 tant qu'il n'est pas prêt) et son PNG.
 *
 * Aucune numérotation locale : le numéro imprimé est celui d'InvoiceXpress.
 * Reprise : une seconde demande pour le même document (navigateur fermé après la finalisation, par exemple) rend le
 * document d'origine ; s'il est déjà finalisé avec les mêmes totaux, le même client, les mêmes lignes, référence et
 * motif d'exonération, l'émission reprend à l'étape 6 ; sinon refus, avec son numéro. Le client existant n'est mis à
 * jour que pour un brouillon.
 */

import { ErroApiInvoiceXpress, pedidoInvoiceXpress, type ConfigInvoiceXpress, type FetchLike } from '@/lib/invoicexpress/api'
import { ErroEmissaoCertificada, erros } from '@/lib/invoicexpress/erros'
import {
  clienteParaInvoiceXpress, corpoDaFatura, dataIso, totaisDaFatura, totaisDoDocumento, totaisIguais, type ImpostoConta,
  type ItemInvoiceXpress,
} from '@/lib/invoicexpress/fatura'
import { adiantamentoSobreFatura, type FaturaInvoiceXpress } from '@/lib/invoicexpress/societes'

export interface DependenciasEmissao {
  config: ConfigInvoiceXpress
  fetchImpl?: FetchLike
  esperar?: (ms: number) => Promise<void>
  agora?: () => Date
  /** Nombre d'essais du code QR (202 = en cours de génération), espacés de `pausaQrMs`. */
  tentativasQr?: number
  pausaQrMs?: number
  /**
   * Script d'essai seulement (scripts/invoicexpress-essai.mjs --serie-demo), jamais la route : émet dans la série de
   * démonstration d'un compte d'essai (INVOICEXPRESSDEMO, nom interdit à une vraie série), non communiquée à l'AT, donc
   * sans valeur fiscale ; l'ATCUD « N/D » y est alors accepté. Sans cette série dans le compte : refus.
   */
  serieDemonstracao?: boolean
}

/** Série de démonstration des comptes d'essai InvoiceXpress (nom refusé à toute série réelle par l'API). */
export const SERIE_DEMONSTRACAO = 'INVOICEXPRESSDEMO'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const txt = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const fmtEur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`

/** Code de validation AT inexistant : série non communiquée (« N/D »), non applicable (« N/A ») ou vide. */
export function codigoValidacaoAusente(codigo: unknown): boolean {
  const c = txt(codigo).toUpperCase()
  return c === '' || c === 'N/D' || c === 'N/A' || c === 'ND' || c === 'NA'
}

/** ATCUD valide : « <code de validation>-<numéro> », jamais « N/D ». */
export function atcudValido(atcud: unknown): atcud is string {
  const a = txt(atcud)
  return /^[A-Z0-9]{8,}-\d+$/i.test(a) && !codigoValidacaoAusente(a.split('-')[0])
}

/**
 * Les 4 caractères imprimés de la signature : `saft_hash` tel quel s'il en compte 4 (exemple de la documentation), sinon
 * les 1.er, 11.e, 21.e et 31.e caractères de la signature complète (règle de la certification AT) ; null autrement.
 */
export function quatroCaracteres(saftHash: unknown): string | null {
  const h = txt(saftHash)
  if (h.length === 4) return h
  if (h.length >= 31) return `${h[0]}${h[10]}${h[20]}${h[30]}`
  return null
}

/** Numéro imprimé : « FT <série>/<n.º> » (inverted_sequence_number), à défaut retourné depuis sequence_number. */
export function numeroImpresso(fatura: Obj): string | null {
  const invertido = txt(fatura.inverted_sequence_number)
  if (/^[^\s/]+\/\d+$/.test(invertido)) return `FT ${invertido}`
  const m = /^(\d+)\/([^\s/]+)$/.exec(txt(fatura.sequence_number))
  return m ? `FT ${m[2]}/${m[1]}` : null
}

/** Série retenue et son code de validation AT pour les faturas. */
export async function escolherSerie(
  config: ConfigInvoiceXpress,
  fetchImpl?: FetchLike,
  demonstracao = false,
): Promise<{ id: string; codigo: string; demonstracao: boolean }> {
  const { corpo } = await pedidoInvoiceXpress(config, 'sequences.json', {}, fetchImpl)
  const series = (Array.isArray(obj(corpo).sequences) ? obj(corpo).sequences as unknown[] : []).map(obj)
  if (demonstracao) {
    // Essai seulement : la série de démonstration, et elle seule (jamais une série réelle, même par défaut).
    const demo = series.find(s => txt(s.serie) === SERIE_DEMONSTRACAO)
    if (!demo || !txt(demo.id)) throw erros.serieInexistente()
    return { id: txt(demo.id), codigo: txt(demo.current_invoice_validation_code), demonstracao: true }
  }
  const escolhida = config.sequenciaId
    ? series.find(s => txt(s.id) === config.sequenciaId)
    : series.find(s => s.default_sequence === 1 || s.default_sequence === '1' || s.default_sequence === true) ?? (series.length === 1 ? series[0] : undefined)
  if (!escolhida || !txt(escolhida.id)) throw erros.serieInexistente()
  // La série de démonstration n'est jamais communiquée à l'AT : refusée hors essai, même avec un code inattendu.
  if (txt(escolhida.serie) === SERIE_DEMONSTRACAO || codigoValidacaoAusente(escolhida.current_invoice_validation_code)) {
    throw erros.serieNaoComunicada()
  }
  return { id: txt(escolhida.id), codigo: txt(escolhida.current_invoice_validation_code), demonstracao: false }
}

async function lerImpostos(config: ConfigInvoiceXpress, fetchImpl?: FetchLike): Promise<ImpostoConta[]> {
  const { corpo } = await pedidoInvoiceXpress(config, 'taxes.json', {}, fetchImpl)
  const lista = Array.isArray(obj(corpo).taxes) ? obj(corpo).taxes as unknown[] : []
  return lista.map(obj).map(t => ({ name: txt(t.name), value: Number(t.value), region: txt(t.region) || null }))
}

/**
 * Champs du client que la fatura imprime, comparés sans tenir compte de la casse ni des espaces : mis à jour dans
 * InvoiceXpress s'ils ont changé dans Vitfix Pro. Pays, e-mail et téléphone ne sont pas comparés (formes d'écriture
 * propres à InvoiceXpress, et absents du document imprimé).
 */
const CAMPOS_CLIENTE = ['name', 'address', 'city', 'postal_code'] as const
const normalizar = (v: unknown) => txt(v).replace(/\s+/g, ' ').toLowerCase()

interface ClienteGarantido {
  cliente: ReturnType<typeof clienteParaInvoiceXpress>
  id: number | null
  /** Nom sous lequel InvoiceXpress connaît le client avant toute mise à jour. */
  nomeAtual: string
  /** Créé par cet appel, ou différent de la fiche InvoiceXpress : une fatura déjà finalisée ne peut pas le porter. */
  difere: boolean
  atualizar: () => Promise<void>
}

/**
 * Client retrouvé par son code, ou créé. Un client existant au NIF différent est refusé (fatura au mauvais NIF) ; ses
 * nom et adresse sont mis à jour (`atualizar`, brouillon seulement) s'ils diffèrent de ceux du document : la fatura
 * certifiée et le PDF de Vitfix Pro portent alors le même client (un refus de mise à jour arrête l'émission).
 */
async function garantirCliente(config: ConfigInvoiceXpress, doc: Obj, fetchImpl?: FetchLike): Promise<ClienteGarantido> {
  const cliente = clienteParaInvoiceXpress(doc)
  const busca = await pedidoInvoiceXpress(config, 'clients/find-by-code.json', { query: { client_code: cliente.code }, aceitar: [404] }, fetchImpl)
  const existente = obj(obj(busca.corpo).client)
  if (busca.status !== 404 && existente.id !== undefined && existente.id !== null) {
    const nifIx = txt(existente.fiscal_id).replace(/\s/g, '')
    if (cliente.fiscal_id && nifIx && nifIx !== cliente.fiscal_id) throw erros.clienteNifDiferente(cliente.code)
    const difere = CAMPOS_CLIENTE.some(c => normalizar(cliente[c]) !== normalizar(existente[c]))
    const atualizar = async () => {
      if (!difere) return
      await pedidoInvoiceXpress(config, `clients/${txt(existente.id)}.json`, { metodo: 'PUT', corpo: { client: cliente } }, fetchImpl)
    }
    return { cliente, id: Number(existente.id), nomeAtual: txt(existente.name) || cliente.name, difere, atualizar }
  }
  const criado = await pedidoInvoiceXpress(config, 'clients.json', { metodo: 'POST', corpo: { client: cliente } }, fetchImpl)
  const id = Number(obj(obj(criado.corpo).client).id) || null
  return { cliente, id, nomeAtual: cliente.name, difere: true, atualizar: async () => {} }
}

/** Client porté par la fatura, sur ce que la réponse en donne (identifiant, nom, NIF) ; `exigir` : son absence est un écart. */
function clienteDiverge(valor: unknown, c: ClienteGarantido, exigir: boolean): boolean {
  const ix = obj(valor)
  const nome = txt(ix.name)
  if (!nome) return exigir
  const nif = txt(ix.fiscal_id).replace(/\s/g, '')
  // « 999999990 » : consommateur final, ce qu'InvoiceXpress affiche pour un client sans NIF.
  const outroNif = !!nif && nif !== (c.cliente.fiscal_id ?? (nif === '999999990' ? nif : ''))
  return normalizar(nome) !== normalizar(c.cliente.name) || (!!txt(ix.id) && c.id !== null && Number(ix.id) !== c.id) || outroNif
}

/** Lignes, référence et motif d'exonération d'une fatura déjà finalisée, comparés à ce que le document enverrait. */
function conteudoDiverge(fatura: Obj, enviado: Obj): boolean {
  const itens = Array.isArray(fatura.items) ? (fatura.items as unknown[]).map(obj) : []
  const esperados = enviado.items as ItemInvoiceXpress[]
  if (itens.length !== esperados.length) return true
  const outraLinha = esperados.some((e, i) => {
    const ix = itens[i]
    return normalizar(ix.name) !== normalizar(e.name)
      || (normalizar(ix.description) || normalizar(ix.name)) !== normalizar(e.description ?? e.name)
      || Math.abs(Number(ix.quantity) - e.quantity) > 1e-6
      || Math.abs(Number(ix.unit_price) - e.unit_price) > 1e-6
      || Math.abs(Number(ix.discount || 0) - (e.discount ?? 0)) > 0.01
      || txt(obj(ix.tax).name) !== e.tax.name
  })
  const motivo = txt(fatura.tax_exemption) || txt(fatura.tax_exemption_code)
  const outroMotivo = !!motivo && !!enviado.tax_exemption && motivo !== enviado.tax_exemption
  return outraLinha || outroMotivo || normalizar(fatura.reference) !== normalizar(enviado.reference)
}

/** Code QR du document : son adresse, et son PNG en data URL (null tant qu'InvoiceXpress le génère). */
export async function obterQr(
  config: ConfigInvoiceXpress,
  id: number,
  deps: { fetchImpl?: FetchLike; esperar?: (ms: number) => Promise<void>; tentativas?: number; pausaMs?: number } = {},
): Promise<{ qrUrl: string | null; qrPng: string | null }> {
  const esperar = deps.esperar ?? (ms => new Promise<void>(r => setTimeout(r, ms)))
  const tentativas = deps.tentativas ?? 8
  for (let i = 0; i < tentativas; i++) {
    const { status, corpo } = await pedidoInvoiceXpress(config, `api/qr_codes/${id}.json`, { aceitar: [202] }, deps.fetchImpl)
    const url = txt(obj(obj(corpo).qr_code).url)
    if (status !== 202 && url) return { qrUrl: url, qrPng: await baixarPng(url, deps.fetchImpl) }
    if (i < tentativas - 1) await esperar(deps.pausaMs ?? 1500)
  }
  return { qrUrl: null, qrPng: null }
}

const TAILLE_MAX_QR = 300 * 1024

/** Hôte refusé pour le PNG du QR : adresse IP littérale ou nom local (l'adresse vient d'InvoiceXpress, jamais du client). */
function hoteInterdito(hote: string): boolean {
  return hote === 'localhost' || hote.endsWith('.localhost') || hote.endsWith('.internal') || /^\d{1,3}(\.\d{1,3}){3}$/.test(hote) || hote.startsWith('[')
}

/**
 * Télécharge le PNG du QR → data URL ; null au moindre doute (le QR sera redemandé avant le PDF). https seulement, hôte
 * public, 10 s au plus, 300 Ko au plus (annoncés puis lus), signature PNG vérifiée.
 */
export async function baixarPng(url: string, fetchImpl: FetchLike = fetch): Promise<string | null> {
  let endereco: URL
  try { endereco = new URL(url) } catch { return null }
  if (endereco.protocol !== 'https:' || hoteInterdito(endereco.hostname.toLowerCase())) return null
  const controlo = new AbortController()
  const temporizador = setTimeout(() => controlo.abort(), 10_000)
  try {
    const res = await fetchImpl(endereco.toString(), { method: 'GET', signal: controlo.signal })
    if (!res.ok || Number(res.headers.get('Content-Length') || 0) > TAILLE_MAX_QR) return null
    const octetos = new Uint8Array(await res.arrayBuffer())
    const png = octetos.length > 8 && octetos[0] === 0x89 && octetos[1] === 0x50 && octetos[2] === 0x4e && octetos[3] === 0x47
    if (!png || octetos.length > TAILLE_MAX_QR) return null
    let binario = ''
    for (let i = 0; i < octetos.length; i += 0x8000) binario += String.fromCharCode(...octetos.subarray(i, i + 0x8000))
    return `data:image/png;base64,${btoa(binario)}`
  } catch {
    return null
  } finally {
    clearTimeout(temporizador)
  }
}

/** Traduit une erreur de l'API en refus d'émission (message en portugais, sans détail interne). */
export function erroDaApi(e: unknown): ErroEmissaoCertificada {
  if (e instanceof ErroEmissaoCertificada) return e
  if (e instanceof ErroApiInvoiceXpress) {
    if (e.status === 401 || e.status === 403) return erros.autenticacao()
    if (e.status === 422 && e.mensagens.some(m => /being saved by another request/i.test(m))) return erros.emCurso()
    if (e.status === 422) return erros.recusada(e.mensagens)
    if (e.status === 0 || e.status === 429 || e.status >= 500) return erros.indisponivel()
  }
  return erros.respostaInvalida()
}

/** Émet la fatura et rend ses données certifiées. Toute erreur sort en ErroEmissaoCertificada. */
export async function emitirFaturaInvoiceXpress(doc: Obj, deps: DependenciasEmissao): Promise<FaturaInvoiceXpress> {
  const { config, fetchImpl } = deps
  try {
    if (adiantamentoSobreFatura(doc)) throw erros.adiantamentoSobreFatura()
    const serie = await escolherSerie(config, fetchImpl, deps.serieDemonstracao === true)
    const impostos = await lerImpostos(config, fetchImpl)
    const hoje = (deps.agora ?? (() => new Date()))()
    const esperado = totaisDoDocumento(doc)
    // Corps construit AVANT toute écriture : une ligne refusée n'a créé ni client ni brouillon.
    const corpoProvisorio = corpoDaFatura(doc, { impostos, sequenciaId: serie.id, cliente: clienteParaInvoiceXpress(doc), hoje })
    const garantido = await garantirCliente(config, doc, fetchImpl)
    const { cliente } = garantido
    // Créée sous le nom connu d'InvoiceXpress : la fiche du client n'est touchée qu'une fois sûr d'avoir un brouillon.
    const corpo = { ...corpoProvisorio, invoice: { ...corpoProvisorio.invoice, client: { name: garantido.nomeAtual, code: cliente.code } } }

    const criada = await pedidoInvoiceXpress(config, 'invoices.json', { metodo: 'POST', corpo }, fetchImpl)
    let fatura = obj(obj(criada.corpo).invoice)
    const id = Number(fatura.id)
    if (!Number.isInteger(id) || id <= 0) throw erros.respostaInvalida()

    const estado = txt(fatura.status).toLowerCase()
    if (estado === 'canceled' || estado === 'cancelled' || estado === 'deleted') throw erros.documentoAnulado()
    if (estado === 'draft') {
      // Le brouillon peut venir d'une demande précédente (même clé d'idempotence), au contenu d'alors : client, lignes
      // ou date. Il est TOUJOURS remplacé par le contenu actuel avant d'être finalisé, puis ses totaux sont contrôlés.
      await garantido.atualizar()
      const invoice = { ...corpo.invoice, client: { name: cliente.name, code: cliente.code } }
      await pedidoInvoiceXpress(config, `invoices/${id}.json`, { metodo: 'PUT', corpo: { invoice } }, fetchImpl)
      // Totaux relus après la mise à jour (la réponse du PUT n'est pas garantie de les porter).
      const relida = await pedidoInvoiceXpress(config, `invoices/${id}.json`, {}, fetchImpl)
      fatura = obj(obj(relida.corpo).invoice)
      if (!totaisIguais(esperado, fatura)) {
        throw erros.totaisDivergentes(fmtEur(totaisDaFatura(fatura)?.total ?? 0), fmtEur(esperado.total))
      }
      if (clienteDiverge(fatura.client, garantido, false)) throw erros.clienteDivergente()
      await pedidoInvoiceXpress(config, `invoices/${id}/change-state.json`, { metodo: 'PUT', corpo: { invoice: { state: 'finalized' } } }, fetchImpl)
    } else if (!totaisIguais(esperado, fatura)) {
      throw erros.jaEmitidaOutrosValores(numeroImpresso(fatura) ?? `#${id}`)
    }

    // Relecture du document finalisé : numéro, ATCUD et signature n'existent qu'après la finalisation.
    const lida = await pedidoInvoiceXpress(config, `invoices/${id}.json`, {}, fetchImpl)
    fatura = obj(obj(lida.corpo).invoice)
    const numero = numeroImpresso(fatura)
    if (!numero) throw erros.respostaInvalida()
    // Finalisée par une demande précédente : Vitfix Pro n'enregistre pas un autre contenu sous son ATCUD.
    if (estado !== 'draft' && (garantido.difere || clienteDiverge(fatura.client, garantido, true) || conteudoDiverge(fatura, corpo.invoice))) {
      throw erros.jaEmitidaOutroConteudo(numero)
    }
    // Série de démonstration (essai seulement) : pas d'ATCUD réel, rendu tel quel pour contrôle.
    if (!serie.demonstracao && !atcudValido(fatura.atcud)) throw erros.atcudInvalido(numero)
    const hash4 = quatroCaracteres(fatura.saft_hash) ?? (serie.demonstracao ? '' : null)
    if (hash4 === null) throw erros.respostaInvalida()
    if (!totaisIguais(esperado, fatura)) throw erros.jaEmitidaOutrosValores(numero)

    // La fatura est finalisée : un incident sur le QR ne doit plus faire échouer l'émission (il est redemandé avant le
    // PDF, route /api/btp/invoicexpress/qr).
    const qr = await obterQr(config, id, { fetchImpl, esperar: deps.esperar, tentativas: deps.tentativasQr, pausaMs: deps.pausaQrMs })
      .catch(() => ({ qrUrl: null, qrPng: null }))
    return {
      id,
      numero,
      sequenceNumber: txt(fatura.sequence_number),
      atcud: txt(fatura.atcud),
      saftHash: txt(fatura.saft_hash),
      hash4,
      qrUrl: qr.qrUrl,
      qrPng: qr.qrPng,
      data: dataIso(fatura.date) ?? hoje.toISOString().slice(0, 10),
      total: totaisDaFatura(fatura)?.total ?? esperado.total,
      permalink: txt(fatura.permalink) || null,
      emitidaEm: hoje.toISOString(),
    }
  } catch (e) {
    throw erroDaApi(e)
  }
}

/**
 * Document Vitfix Pro (fatura du formulaire BTP) → corps d'une fatura InvoiceXpress v2, et totaux que Vitfix Pro
 * imprime. Fonctions pures : aucune requête ici (lib/invoicexpress/emissao.ts les enchaîne).
 *
 * Le PDF de Vitfix Pro reprend le document certifié : les montants envoyés sont donc ceux que le formulaire calcule
 * (mêmes lignes, mêmes remises, même régime de TVA), et l'émission s'arrête si InvoiceXpress trouve d'autres totaux.
 */

import { buildDocumentLines } from '@/lib/devis-totals'
import { computeTva, type TvaRegime } from '@/lib/tva-calculator'
import { lireRemise, montantNetLigne } from '@/lib/remise-commerciale'
import { toCents } from '@/lib/money'
import { erros } from '@/lib/invoicexpress/erros'
import { computeEcheanceDate } from '@/lib/pdf/payment-due'

/** Taxe de la conta InvoiceXpress (GET /taxes.json). */
export interface ImpostoConta {
  name: string
  value: number
  region?: string | null
}

type Doc = Record<string, unknown>

interface LinhaDoc {
  description?: string
  qty?: number
  priceHT?: number
  unit?: string
  tvaRate?: number
  remise?: unknown
  horsRemise?: boolean
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const numero = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)

/** Régime de TVA du document, comme le formulaire et la synchronisation (classique par défaut). */
export function regimeDoDocumento(doc: Doc): TvaRegime {
  const r = doc.regimeTva
  if (r === 'classique' || r === 'franchise_293b' || r === 'autoliquidation_btp') return r
  return doc.autoliquidationBTP === true ? 'autoliquidation_btp' : 'classique'
}

/**
 * Lignes facturées : celles du formulaire (sections masquées exclues, tables personnalisées comprises), sans les
 * lignes à 0 € (titres, lignes vides) qui ne changent aucun total.
 */
export function linhasFaturadas(doc: Doc): LinhaDoc[] {
  const todas = buildDocumentLines(doc as Parameters<typeof buildDocumentLines>[0]) as LinhaDoc[]
  return todas.filter(l => l && montantNetLigne(numero(l.qty), numero(l.priceHT), l.remise) !== 0)
}

export interface TotaisDocumento {
  /** HT après remises. */
  semImpostos: number
  impostos: number
  total: number
}

/** Totaux que Vitfix Pro imprime pour ce document (calcul du formulaire, lib/tva-calculator.ts). */
export function totaisDoDocumento(doc: Doc): TotaisDocumento {
  const tva = computeTva({
    regime: regimeDoDocumento(doc),
    lines: linhasFaturadas(doc).map(l => ({
      totalHT: montantNetLigne(numero(l.qty), numero(l.priceHT), l.remise),
      tvaRate: numero(l.tvaRate),
      horsRemise: l.horsRemise === true,
    })),
    remiseGlobale: doc.remiseGlobale,
  })
  return { semImpostos: tva.totalHT, impostos: tva.totalTVA, total: tva.totalTTC }
}

/**
 * Totaux d'un document InvoiceXpress : à la racine (réponse du changement d'état, documentation v2) ou dans `summary`
 * (création, mise à jour et lecture, constaté le 30/11/2026 sur le compte réel). null si aucun n'est présent.
 */
export function totaisDaFatura(ix: Record<string, unknown>): { total: number; impostos: number } | null {
  const resumo = (ix.summary && typeof ix.summary === 'object' ? ix.summary : {}) as Record<string, unknown>
  const total = ix.total ?? resumo.total
  const impostos = ix.taxes ?? resumo.taxes
  if (total === undefined || total === null || impostos === undefined || impostos === null) return null
  return { total: numero(total), impostos: numero(impostos) }
}

/** Vrai si InvoiceXpress trouve les mêmes totaux (au centime) que Vitfix Pro ; faux s'il n'en donne aucun. */
export function totaisIguais(esperado: TotaisDocumento, ix: Record<string, unknown>): boolean {
  const t = totaisDaFatura(ix)
  return !!t && toCents(t.total) === toCents(esperado.total) && toCents(t.impostos) === toCents(esperado.impostos)
}

/** Motif d'exonération envoyé avec une fatura sans IVA (table « IVA exemption codes » de la documentation v2). */
export interface Isencao {
  codigo: string
  mensagem: string
}

/** Motif d'exonération du régime, ou null en régime classique. */
export function isencaoDoRegime(regime: TvaRegime): Isencao | null {
  // Autoliquidation des services de construction civile : art. 2.º, n.º 1, al. j) do CIVA (code M31).
  if (regime === 'autoliquidation_btp') return { codigo: 'M31', mensagem: 'IVA - autoliquidação (artigo 2.º, n.º 1, alínea j), do CIVA)' }
  // Régime d'exonération des petites entreprises (art. 53.º do CIVA) : code M10.
  if (regime === 'franchise_293b') return { codigo: 'M10', mensagem: 'IVA - regime de isenção (artigo 53.º do CIVA)' }
  return null
}

/** Nom de la taxe de la conta pour un taux, en préférant celle du continent (région « PT »). */
export function nomeDoImposto(impostos: ImpostoConta[], taxa: number): string {
  const candidatos = impostos.filter(i => Math.abs(numero(i.value) - taxa) < 1e-9 && texto(i.name) !== '')
  const escolhido = candidatos.find(i => texto(i.region).toUpperCase() === 'PT') ?? candidatos[0]
  if (!escolhido) throw erros.taxaInexistente(taxa)
  return escolhido.name
}

/** Unités dont la valeur InvoiceXpress est documentée ; les autres partent sans unité (valeur par défaut du compte). */
const UNIDADES: Record<string, string> = { h: 'hour', j: 'day' }

/** Nom de l'article (60 caractères au plus) : la première ligne de la désignation. */
function nomeDoArtigo(descricao: string): string {
  const primeira = descricao.split(/\r?\n/)[0].trim()
  const chars = Array.from(primeira)
  return chars.length > 60 ? chars.slice(0, 60).join('') : primeira
}

export interface ItemInvoiceXpress {
  name: string
  description?: string
  unit_price: number
  quantity: number
  unit?: string
  discount?: number
  tax: { name: string }
}

/** Lignes du document → articles InvoiceXpress. Refuse ce que la fatura certifiée ne reprendrait pas à l'identique. */
export function itensParaInvoiceXpress(doc: Doc, impostos: ImpostoConta[]): { itens: ItemInvoiceXpress[]; isencao: Isencao | null } {
  const regime = regimeDoDocumento(doc)
  const isencao = isencaoDoRegime(regime)
  const linhas = linhasFaturadas(doc)
  if (linhas.length === 0) throw erros.semLinhas()

  const itens = linhas.map((l, i) => {
    const quantidade = numero(l.qty)
    const preco = numero(l.priceHT)
    if (montantNetLigne(quantidade, preco, l.remise) < 0 || quantidade < 0 || preco < 0) throw erros.linhasNegativas()

    const descricao = texto(l.description)
    // Ligne chiffrée sans désignation : le PDF téléchargé depuis la liste l'écarte de ses totaux, la fatura certifiée
    // l'aurait comptée. Refusée : le document imprimé reprend exactement le document certifié.
    if (!descricao) throw erros.linhaSemDesignacao(i + 1)
    if (Array.from(descricao).length > 200 || descricao.split(/\r?\n/).length > 20) throw erros.descricaoLonga(i + 1)
    const nome = nomeDoArtigo(descricao)

    // Hors régime classique, aucune ligne ne porte d'IVA (lib/tva-calculator.ts force 0) : taxe à 0 % et motif.
    const taxa = isencao ? 0 : numero(l.tvaRate)
    if (taxa === 0 && !isencao) throw erros.isencaoSemMotivo()

    const item: ItemInvoiceXpress = { name: nome, unit_price: preco, quantity: quantidade, tax: { name: nomeDoImposto(impostos, taxa) } }
    if (descricao && descricao !== nome) item.description = descricao
    const unidade = UNIDADES[texto(l.unit)]
    if (unidade) item.unit = unidade
    const remise = lireRemise(l.remise)
    if (remise) {
      const bruto = quantidade * preco
      // Remise en euros : convertie en pourcentage de la ligne ; un écart d'arrondi est vu au contrôle des totaux.
      const pct = remise.type === 'pourcentage' ? remise.valeur : bruto > 0 ? (remise.valeur / bruto) * 100 : 0
      if (pct > 0) item.discount = Math.round(pct * 1e6) / 1e6
    }
    return item
  })
  return { itens, isencao }
}

/** Remise commerciale du document → `global_discount` InvoiceXpress. */
export function descontoGlobal(doc: Doc): { value_type: 'percentage' | 'absolute'; value: number } | null {
  const r = lireRemise(doc.remiseGlobale)
  if (!r) return null
  return r.type === 'pourcentage' ? { value_type: 'percentage', value: r.valeur } : { value_type: 'absolute', value: r.valeur }
}

/** Client InvoiceXpress (POST /clients.json) déduit du document. */
export interface ClienteInvoiceXpress {
  name: string
  code: string
  fiscal_id?: string
  email?: string
  address?: string
  city?: string
  postal_code?: string
  country: string
  phone?: string
  language: 'pt'
}

/** Empreinte courte et stable (FNV-1a 64 bits, en hexadécimal) : code d'un client sans NIF. */
function empreinte(valor: string): string {
  let h = BigInt('0xcbf29ce484222325')
  const primo = BigInt('0x100000001b3')
  const mascara = BigInt('0xffffffffffffffff')
  for (const c of new TextEncoder().encode(valor)) h = ((h ^ BigInt(c)) * primo) & mascara
  return h.toString(16).padStart(16, '0').slice(0, 12)
}

/** Pays tel que l'écrit InvoiceXpress (« Portugal ») ; un autre pays est envoyé tel que saisi. */
function pais(valor: string): string {
  const v = valor.trim()
  return !v || /^(pt|portugal|prt)$/i.test(v) ? 'Portugal' : v
}

export function clienteParaInvoiceXpress(doc: Doc): ClienteInvoiceXpress {
  const name = texto(doc.clientName)
  if (!name) throw erros.clienteSemNome()
  const nifBruto = texto(doc.clientSiret)
  const nifDigitos = nifBruto.replace(/\D/g, '')
  const fiscalId = /^\d{9}$/.test(nifDigitos) ? nifDigitos : nifBruto.replace(/\s/g, '')
  // Professionnel : jamais de fatura certifiée sans son NIF. Un NIF saisi (facultatif pour un particulier) doit avoir
  // 9 chiffres s'il est portugais ; un numéro étranger passe.
  const nif = nifBruto.replace(/[\s.-]/g, '')
  const estrangeiro = pais(texto(doc.clientCountry)) !== 'Portugal' || /^(?!PT)[A-Z]{2}/i.test(nif)
  if (nif ? !estrangeiro && !/^(PT)?\d{9}$/i.test(nif) : doc.clientType === 'professionnel') throw erros.clienteSemNif()
  const morada = [texto(doc.clientStreet), texto(doc.clientFloor), texto(doc.clientApartmentNumber)].filter(Boolean).join(', ')
  const codigoPostal = texto(doc.clientPostalCode)
  const cliente: ClienteInvoiceXpress = {
    name: Array.from(name).slice(0, 100).join(''),
    // Code client : le NIF ; sans NIF, une empreinte du nom et de l'adresse (le code n'est jamais généré par l'API).
    code: fiscalId ? fiscalId.replace(/[^A-Za-z0-9-]/g, '').slice(0, 30) : `VF-${empreinte(`${name.toLowerCase()}|${codigoPostal}|${morada.toLowerCase()}`)}`,
    country: pais(texto(doc.clientCountry)),
    language: 'pt',
  }
  if (fiscalId) cliente.fiscal_id = fiscalId
  // Longueur bornée avant la regex (adresse e-mail : 254 caractères au plus).
  const email = texto(doc.clientEmail)
  if (email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) cliente.email = email
  const endereco = morada || texto(doc.clientAddress)
  if (endereco) cliente.address = endereco
  const cidade = texto(doc.clientCity)
  if (cidade) cliente.city = cidade
  if (codigoPostal) cliente.postal_code = codigoPostal
  const telefone = texto(doc.clientPhone)
  if (telefone) cliente.phone = telefone
  return cliente
}

/** Date au format de l'API (jj/mm/aaaa), à Lisbonne. */
export function dataInvoiceXpress(d: Date): string {
  const partes = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d)
  const p = (t: string) => partes.find(x => x.type === t)?.value ?? ''
  return `${p('day')}/${p('month')}/${p('year')}`
}

/** jj/mm/aaaa → AAAA-MM-JJ ; null si la date n'a pas ce format. */
export function dataIso(dataIx: unknown): string | null {
  const m = typeof dataIx === 'string' ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataIx.trim()) : null
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

/**
 * Échéance, la même que sur le PDF (lib/pdf/payment-due.ts : fin de mois, date AAAA-MM-JJ, comptant), comptée depuis
 * le jour de Lisbonne ; sans délai écrit, 30 jours comme le PDF.
 */
export function vencimento(hoje: Date, prazo: unknown): string {
  const [dia, mes, ano] = dataInvoiceXpress(hoje).split('/').map(Number)
  const d = computeEcheanceDate(new Date(ano, mes - 1, dia), typeof prazo === 'string' && prazo.trim() ? prazo : '30 jours')
  const dois = (n: number) => String(n).padStart(2, '0')
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`
}

export interface CorpoFatura {
  invoice: Record<string, unknown>
  proprietary_uid: string
}

/** Corps complet de la fatura (création ou mise à jour du brouillon). */
export function corpoDaFatura(
  doc: Doc,
  contexto: { impostos: ImpostoConta[]; sequenciaId: string; cliente: ClienteInvoiceXpress; hoje: Date },
): CorpoFatura {
  const { itens, isencao } = itensParaInvoiceXpress(doc, contexto.impostos)
  const invoice: Record<string, unknown> = {
    date: dataInvoiceXpress(contexto.hoje),
    due_date: vencimento(contexto.hoje, doc.paymentDelay || doc.paymentDue),
    sequence_id: contexto.sequenciaId,
    client: { name: contexto.cliente.name, code: contexto.cliente.code },
    items: itens,
  }
  const referencia = texto(doc.sourceDevisNumber) || texto(doc.parentInvoiceNumber)
  if (referencia) invoice.reference = referencia.slice(0, 50)
  if (isencao) {
    // Les deux champs documentés portent le code (aucune règle de priorité n'est écrite dans la documentation v2).
    invoice.tax_exemption = isencao.codigo
    invoice.tax_exemption_code = isencao.codigo
    invoice.tax_exemption_message = isencao.mensagem
  }
  const desconto = descontoGlobal(doc)
  if (desconto) invoice.global_discount = desconto
  // Clé d'idempotence : l'identifiant stable du document. Une seconde demande rend le document d'origine.
  return { invoice, proprietary_uid: String(doc.id) }
}

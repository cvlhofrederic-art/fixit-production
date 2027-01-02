/**
 * Faturas certifiées par InvoiceXpress (programa certificado n.º 192/AT), sociétés BTP portugaises.
 *
 * Une société de cette liste n'a plus AUCUNE numérotation locale de ses faturas (factures, acomptes, situations) :
 * le numéro, l'ATCUD, les 4 caractères de la signature et le code QR viennent d'InvoiceXpress à « Validar e guardar »
 * (route /api/btp/invoicexpress/faturas). Ses orçamentos gardent la numérotation de Vitfix Pro (ORC-).
 *
 * Fichier sans secret, lu par le navigateur et par le serveur : la clé de l'API et le nom du compte restent dans les
 * variables d'environnement du serveur (lib/invoicexpress/api.ts).
 */

import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'

/** Fiches `profiles_artisan` des sociétés dont les faturas sont émises par InvoiceXpress : VITFIX CONSTRUÇÕES, LDA. */
const SOCIETES_INVOICEXPRESS: ReadonlySet<string> = new Set([VITFIX_SOCIETE_PROFIL_ID])

/** Vrai si les faturas de cette fiche (celle de la société, `idFicheDocuments`) passent par InvoiceXpress. */
export function faturacaoInvoiceXpress(fichePerfilId: string | null | undefined): boolean {
  return typeof fichePerfilId === 'string' && SOCIETES_INVOICEXPRESS.has(fichePerfilId)
}

/**
 * Adiantamento pris sur une fatura (son parent n'est pas un orçamento) : la fatura porte déjà tout le montant avec IVA ;
 * en certifier un second document déclarerait deux fois le même travail à l'AT.
 */
export function adiantamentoSobreFatura(doc: { factureSubType?: unknown; parentInvoiceNumber?: unknown; sourceDevisNumber?: unknown }): boolean {
  if (doc.factureSubType !== 'acompte') return false
  const pai = typeof doc.parentInvoiceNumber === 'string' ? doc.parentInvoiceNumber.trim() : ''
  return pai !== '' && pai !== doc.sourceDevisNumber && !/^(ORC|DEV|BR)[-\s]/i.test(pai)
}

/** Brouillon dont une émission n'a pas été confirmée (lib/emit-document.ts) : ce qu'il faut savoir avant de le supprimer. */
export function avisoRascunhoPendente(doc: unknown, isPt: boolean): string | undefined {
  if (!(doc as { emissaoInvoiceXpressPendente?: unknown } | null | undefined)?.emissaoInvoiceXpressPendente) return undefined
  return isPt
    ? 'A emissão deste rascunho no InvoiceXpress não foi confirmada: verifique lá antes de o eliminar, ou a fatura pode ser emitida duas vezes.'
    : 'L’émission de ce brouillon dans InvoiceXpress n’a pas été confirmée : vérifiez là-bas avant de le supprimer, sinon la facture peut être émise deux fois.'
}

/** Numéro de certification AT d'InvoiceXpress, imprimé sur chaque fatura qu'il a traitée. */
export const CERTIFICADO_AT_INVOICEXPRESS = '192/AT'

/** Mention imprimée : les 4 caractères de la signature, un tiret, puis le programme certifié. */
export function mencaoProgramaCertificado(hash4: string): string {
  return `${hash4}-Processado por programa certificado n.º ${CERTIFICADO_AT_INVOICEXPRESS}`
}

/** ATCUD tel qu'il s'imprime (FAQ 4448 de l'AT : « ATCUD:CodigodeValidação-NumeroSequencial », sans espace). */
export function atcudImpresso(atcud: string): string {
  return `ATCUD:${atcud}`
}

/**
 * Données fiscales d'une fatura émise par InvoiceXpress, enregistrées dans le document Vitfix Pro (`invoicexpress`)
 * et relues par le PDF.
 */
export interface FaturaInvoiceXpress {
  /** Identifiant du document dans InvoiceXpress. */
  id: number
  /** Numéro imprimé (« FT <série>/<n.º> »), identique au `docNumber` du document Vitfix Pro. */
  numero: string
  /** `sequence_number` brut d'InvoiceXpress (« <n.º>/<série> »). */
  sequenceNumber: string
  /** Code unique du document (« <code de validation de la série>-<n.º> »), jamais « N/D ». */
  atcud: string
  /** Signature telle que rendue par InvoiceXpress (`saft_hash`). */
  saftHash: string
  /** Les 4 caractères imprimés de la signature. */
  hash4: string
  /** Adresse du PNG du QR rendue par InvoiceXpress (validité non documentée : le PNG est gardé ci-dessous). */
  qrUrl: string | null
  /** Le PNG du QR, en data URL, pour rendre le PDF plus tard sans dépendre de l'adresse ci-dessus. */
  qrPng: string | null
  /** Date de la fatura dans InvoiceXpress (AAAA-MM-JJ). */
  data: string
  /** Total TTC rendu par InvoiceXpress. */
  total: number
  /** Lien de consultation InvoiceXpress (permalink), s'il existe. */
  permalink: string | null
  /** Horodatage de l'émission par Vitfix Pro. */
  emitidaEm: string
}

/** Ce que le PDF imprime d'une fatura certifiée (lib/pdf/devis-pdf-v3.ts). */
export interface DadosCertificacaoPdf {
  /** Numéro d'InvoiceXpress : le PDF refuse de l'imprimer sur un document qui porte un autre numéro. */
  numero: string
  atcud: string
  hash4: string
  /** PNG du QR (data URL) rendu par InvoiceXpress. */
  qrPng: string
  /** Total TTC de la fatura certifiée : le PDF refuse d'imprimer un autre total sous son QR. */
  total: number
}

/** Données du PDF ; le PNG du QR est obligatoire (completarQrInvoiceXpress le redemande s'il manque). */
export function dadosCertificacaoPdf(f: FaturaInvoiceXpress): DadosCertificacaoPdf {
  if (!f.qrPng) throw new Error('Código QR da fatura certificada em falta')
  return { numero: f.numero, atcud: f.atcud, hash4: f.hash4, qrPng: f.qrPng, total: f.total }
}

/**
 * Données certifiées d'un document, seulement si elles sont bien les siennes : son numéro est celui qu'InvoiceXpress
 * a rendu. Un document dupliqué ou repris d'une fatura certifiée n'emporte donc jamais son ATCUD ni son QR.
 */
export function faturaInvoiceXpressDoDocumento(doc: { docNumber?: unknown; invoicexpress?: unknown } | null | undefined): FaturaInvoiceXpress | null {
  const ix = doc?.invoicexpress as Partial<FaturaInvoiceXpress> | null | undefined
  if (!ix || typeof ix !== 'object') return null
  if (typeof ix.numero !== 'string' || ix.numero === '' || ix.numero !== doc?.docNumber) return null
  if (typeof ix.atcud !== 'string' || typeof ix.hash4 !== 'string' || typeof ix.id !== 'number') return null
  return ix as FaturaInvoiceXpress
}

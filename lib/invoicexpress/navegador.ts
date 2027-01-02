/**
 * Côté navigateur : émission certifiée d'une fatura (route /api/btp/invoicexpress/faturas) et code QR manquant
 * (route /api/btp/invoicexpress/qr). La clé de l'API reste sur le serveur ; le navigateur n'envoie que le document.
 */

import { supabase } from '@/lib/supabase'
import type { FaturaInvoiceXpress } from '@/lib/invoicexpress/societes'
import { ErroFaturaCertificada } from '@/lib/invoicexpress/erro-navegador'
import { changerEtatDocumentSociete } from '@/lib/documents/societe-client'
import type { EmitDocumentOptions } from '@/lib/emit-document'

export { ErroFaturaCertificada }

// La coupure peut survenir après la finalisation dans InvoiceXpress : réessayer le même document la récupère.
const MENSAGEM_REDE = 'Não foi possível contactar o servidor para emitir a fatura. Continua em rascunho no Vitfix Pro: tente de novo (se já tiver sido criada no InvoiceXpress, é recuperada, não duplicada) e não apague o rascunho antes de verificar no InvoiceXpress.'

async function pedido(caminho: string, corpo: unknown): Promise<Record<string, unknown>> {
  const { data: { session } } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(caminho, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify(corpo),
    })
  } catch {
    throw new ErroFaturaCertificada('rede', MENSAGEM_REDE)
  }
  const json = await res.json().catch(() => null) as Record<string, unknown> | null
  if (!res.ok || !json) {
    const mensagem = typeof json?.error === 'string' && json.error ? json.error : MENSAGEM_REDE
    throw new ErroFaturaCertificada(typeof json?.code === 'string' ? json.code : `http_${res.status}`, mensagem)
  }
  return json
}

/** Émet la fatura dans InvoiceXpress et rend ses données certifiées (numéro, ATCUD, signature, QR). */
export async function pedirFaturaInvoiceXpress(doc: Record<string, unknown>): Promise<FaturaInvoiceXpress> {
  const json = await pedido('/api/btp/invoicexpress/faturas', { doc })
  const fatura = json.fatura as FaturaInvoiceXpress | undefined
  if (!fatura || typeof fatura.numero !== 'string' || !fatura.numero || typeof fatura.atcud !== 'string') {
    throw new ErroFaturaCertificada('resposta_invalida', 'Resposta inesperada do servidor: verifique a fatura no InvoiceXpress antes de tentar de novo.')
  }
  return fatura
}

/** Champs que la fatura certifiée impose au document Vitfix Pro : numéro et date d'InvoiceXpress, données AT. */
export function camposDaFaturaInvoiceXpress(fatura: FaturaInvoiceXpress): { docNumber: string; docDate: string; invoicexpress: FaturaInvoiceXpress } {
  return { docNumber: fatura.numero, docDate: fatura.data, invoicexpress: fatura }
}

/**
 * Option d'emitDocument (lib/emit-document.ts) pour une société aux faturas certifiées : émission par InvoiceXpress au
 * lieu de la série locale. Toute autre fiche : aucune option, comportement inchangé.
 */
export function opcaoEmissaoInvoiceXpress(
  ativa: boolean,
  brouillonsConnus: ReadonlyArray<object> = [],
): Pick<EmitDocumentOptions, 'emitirInvoiceXpress' | 'brouillonsConnus' | 'retirerDeLaBase'> {
  if (!ativa) return {}
  return {
    emitirInvoiceXpress: async doc => camposDaFaturaInvoiceXpress(await pedirFaturaInvoiceXpress(doc)),
    brouillonsConnus,
    retirerDeLaBase: id => { void changerEtatDocumentSociete('supprimer_brouillon', 'facture', id) },
  }
}

/** Fatura certifiée avec son PNG du QR : celui qu'elle a, sinon demandé au serveur (QR encore en génération à l'émission). */
export async function completarQrInvoiceXpress(fatura: FaturaInvoiceXpress): Promise<FaturaInvoiceXpress> {
  if (fatura.qrPng) return fatura
  const json = await pedido('/api/btp/invoicexpress/qr', { invoicexpressId: fatura.id })
  const qrPng = typeof json.qrPng === 'string' && json.qrPng.startsWith('data:image/png;base64,') ? json.qrPng : null
  if (!qrPng) {
    throw new ErroFaturaCertificada('qr_pendente', 'O código QR da fatura ainda está a ser gerado pelo InvoiceXpress. Tente de novo dentro de alguns segundos.')
  }
  return { ...fatura, qrPng, qrUrl: typeof json.qrUrl === 'string' ? json.qrUrl : fatura.qrUrl }
}

import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { isStableDocId } from '@/lib/devis-utils'
import { lerConfigInvoiceXpress } from '@/lib/invoicexpress/api'
import { emitirFaturaInvoiceXpress } from '@/lib/invoicexpress/emissao'
import { ErroEmissaoCertificada, erros } from '@/lib/invoicexpress/erros'
import { autorizarFaturacaoCertificada } from '@/lib/invoicexpress/autorizacao'

export const maxDuration = 60

// ═══════════════════════════════════════════════════════════════════════════════
// POST /api/btp/invoicexpress/faturas — émission certifiée d'une fatura (« Validar e guardar »), 30/11/2026.
//
// Sociétés de lib/invoicexpress/societes.ts seulement (VITFIX CONSTRUÇÕES, LDA). Le navigateur envoie le document tel
// que le formulaire l'enregistre ; le serveur émet la fatura dans InvoiceXpress (lib/invoicexpress/emissao.ts) et rend
// numéro, ATCUD, signature et QR, que le navigateur enregistre dans le document. La clé de l'API ne quitte jamais le
// serveur. Aucun numéro n'est tiré de la série locale (/api/doc-number refuse les faturas de ces sociétés).
// ═══════════════════════════════════════════════════════════════════════════════

const corpoSchema = z.object({
  doc: z.object({
    id: z.string().refine(isStableDocId, 'identificador estável em falta'),
    docType: z.literal('facture'),
    factureSubType: z.enum(['standard', 'acompte', 'situation', 'avoir']).optional(),
    clientName: z.string().max(500),
  }).passthrough(),
})

function resposta(erro: ErroEmissaoCertificada): NextResponse {
  return NextResponse.json({ error: erro.message, code: erro.codigo }, { status: erro.status })
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!(await checkRateLimit(`invoicexpress_fatura_${user.id}`, 10, 60_000))) return rateLimitResponse()

  let bruto: unknown
  try {
    bruto = await request.json()
  } catch {
    return resposta(erros.documentoInvalido('corpo do pedido ilegível'))
  }
  const v = corpoSchema.safeParse(bruto)
  if (!v.success) return resposta(erros.documentoInvalido(v.error.issues[0]?.message || 'campos em falta'))
  const doc = v.data.doc as Record<string, unknown>
  if (doc.factureSubType === 'avoir') return resposta(erros.notaCredito())

  const autorizacao = await autorizarFaturacaoCertificada(user, supabaseAdmin)
  if (!autorizacao.ok) return autorizacao.resposta

  const config = lerConfigInvoiceXpress()
  if (!config) {
    logger.error('[invoicexpress] configuration absente : INVOICEXPRESS_ACCOUNT_NAME / INVOICEXPRESS_API_KEY')
    return resposta(erros.naoConfigurado())
  }

  try {
    const fatura = await emitirFaturaInvoiceXpress(doc, { config })
    logger.info('[invoicexpress] fatura émise', { numero: fatura.numero, qr: fatura.qrPng ? 'ok' : 'pendente' })
    return NextResponse.json({ fatura })
  } catch (e) {
    const erro = e instanceof ErroEmissaoCertificada ? e : erros.respostaInvalida()
    logger.warn('[invoicexpress] émission refusée', { code: erro.codigo })
    return resposta(erro)
  }
}

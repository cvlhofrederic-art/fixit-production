import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { lerConfigInvoiceXpress } from '@/lib/invoicexpress/api'
import { erroDaApi, obterQr } from '@/lib/invoicexpress/emissao'
import { erros } from '@/lib/invoicexpress/erros'
import { autorizarFaturacaoCertificada } from '@/lib/invoicexpress/autorizacao'

export const maxDuration = 30

// POST /api/btp/invoicexpress/qr — code QR d'une fatura déjà émise, quand InvoiceXpress ne l'avait pas encore généré
// au moment de l'émission (réponse 202). Rend son adresse et son PNG, que le navigateur met dans le PDF qu'il produit
// (lib/invoicexpress/navegador.ts, completarQrInvoiceXpress ; le document enregistré n'est pas modifié). Ouvert à qui
// peut LIRE les factures de la société : c'est le téléchargement du PDF qui le demande.

const corpoSchema = z.object({ invoicexpressId: z.number().int().positive() })

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!(await checkRateLimit(`invoicexpress_qr_${user.id}`, 20, 60_000))) return rateLimitResponse()

  const v = corpoSchema.safeParse(await request.json().catch(() => null))
  if (!v.success) return NextResponse.json({ error: 'Pedido inválido', code: 'documento_invalido' }, { status: 400 })

  const autorizacao = await autorizarFaturacaoCertificada(user, supabaseAdmin, 'leitura')
  if (!autorizacao.ok) return autorizacao.resposta

  const config = lerConfigInvoiceXpress()
  if (!config) {
    const erro = erros.naoConfigurado()
    return NextResponse.json({ error: erro.message, code: erro.codigo }, { status: erro.status })
  }
  try {
    const qr = await obterQr(config, v.data.invoicexpressId, { tentativas: 6 })
    return NextResponse.json(qr)
  } catch (e) {
    const erro = erroDaApi(e)
    logger.warn('[invoicexpress] QR illisible', { code: erro.codigo })
    return NextResponse.json({ error: erro.message, code: erro.codigo }, { status: erro.status })
  }
}

/**
 * Qui peut utiliser la faturação certifiée : un compte de la société de lib/invoicexpress/societes.ts qui ÉCRIT ses
 * factures (gérant, ou salarié invité en FULL) pour émettre ; qui les LIT pour redemander le QR d'une fatura émise
 * (téléchargement de son PDF). Serveur seulement.
 */

import { NextResponse } from 'next/server'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import {
  peutEcrireDocuments, peutLireDocuments, reponseRefusTitulaire, resoudreTitulaireDocuments,
} from '@/lib/btp/titulaire-documents'
import { faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import { erros } from '@/lib/invoicexpress/erros'

export type AutorizacaoFaturacao =
  | { ok: true; ficheId: string; societeId: string }
  | { ok: false; resposta: NextResponse }

export async function autorizarFaturacaoCertificada(
  user: User,
  admin: SupabaseClient,
  acesso: 'emissao' | 'leitura' = 'emissao',
): Promise<AutorizacaoFaturacao> {
  const titulaire = await resoudreTitulaireDocuments(user, admin)
  if (!titulaire.ok) return { ok: false, resposta: reponseRefusTitulaire(titulaire) }
  const permitido = acesso === 'emissao'
    ? peutEcrireDocuments(titulaire.perimetre, 'factures')
    : peutLireDocuments(titulaire.perimetre, 'factures')
  if (!permitido) {
    return {
      ok: false,
      resposta: NextResponse.json({ error: 'A sua função na empresa não permite esta operação nas faturas.', code: 'aucun_droit' }, { status: 403 }),
    }
  }
  if (!faturacaoInvoiceXpress(titulaire.ficheId)) {
    const erro = erros.semInvoiceXpress()
    return { ok: false, resposta: NextResponse.json({ error: erro.message, code: erro.codigo }, { status: erro.status }) }
  }
  return { ok: true, ficheId: titulaire.ficheId, societeId: titulaire.societeId }
}

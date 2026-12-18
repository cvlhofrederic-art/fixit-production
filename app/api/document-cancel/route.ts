import { NextResponse, type NextRequest } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody, documentCancelSchema, canTransition } from '@/lib/validation'
import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { proprietairePourEcriture, reponseRefusTitulaire } from '@/lib/btp/titulaire-documents'
import { messageRefusFr, type CodeRefusDocuments } from '@/lib/documents/messages-refus'
import { isStableDocId } from '@/lib/devis-utils'

export const maxDuration = 15

// Refus avec un code stable et son texte français : la fenêtre d'annulation l'affiche dans la langue de l'écran
// (messageRefusDocuments). Ces réponses étaient en anglais et sans code.
function refus(code: CodeRefusDocuments, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: messageRefusFr(code), code, ...extra }, { status })
}

/**
 * La ligne trouvée par numéro est-elle le document de la liste ? Son identifiant en base, ou celui qu'il avait dans le
 * navigateur qui l'a enregistré (raw_data.id : une ligne créée sous un autre identifiant que la copie du navigateur).
 */
function memeDocument(ligne: { id: unknown; id_navigateur?: unknown }, id: string): boolean {
  const attendu = id.toLowerCase()
  return [ligne.id, ligne.id_navigateur].some(v => typeof v === 'string' && v.toLowerCase() === attendu)
}

// POST /api/document-cancel
// Annule un devis ou une facture émis. Le doc passe à status='cancelled' et
// reçoit cancelled_at, cancelled_reason, cancelled_by_user_id (FR-V1).
// L'audit est inséré automatiquement par le trigger 080.
export async function POST(request: NextRequest) {
  // 1. Auth
  const user = await getAuthUser(request)
  if (!user) {
    return refus('session_expiree', 401)
  }

  // 2. Rate limit (10 / min / user — annulation rare)
  if (!(await checkRateLimit(`doc_cancel_${user.id}`, 10, 60_000))) {
    return rateLimitResponse()
  }

  // 3. Parse + validate
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const v = validateBody(documentCancelSchema, raw)
  if (!v.success) {
    return NextResponse.json({ error: v.error }, { status: 400 })
  }

  const { docType, numero, reason, id: idNavigateur } = v.data
  const table: 'devis' | 'factures' = docType === 'facture' ? 'factures' : 'devis'

  // Document de la SOCIÉTÉ pour un salarié invité. Conséquence à connaître : une annulation faite par un salarié
  // laisse, comme toute annulation, un numéro annulé dans la série légale de l'entreprise.
  const acces = await proprietairePourEcriture(user, supabaseAdmin, table)
  // Rôle sans droit d'écriture (403 sans code) : codé ici, comme dans /api/pro/documents/etat, pour que la fenêtre
  // l'affiche dans la langue de l'écran. Même texte français qu'avant.
  if (!acces.ok) return reponseRefusTitulaire(acces.code || acces.status !== 403 ? acces : { ...acces, code: 'aucun_droit_modification' })

  // 4. Fetch current doc by natural key (numero + artisan_user_id)
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from(table)
    .select('id, status, artisan_user_id, numero, cancelled_at, id_navigateur:raw_data->>id')
    .eq('numero', numero)
    .eq('artisan_user_id', acces.proprietaire)
    .maybeSingle()

  if (fetchErr) {
    logger.error(`[doc-cancel] fetch ${table} ${numero} failed:`, fetchErr.message)
    return refus('annulation_impossible', 500)
  }
  if (!existing) {
    return refus('document_non_enregistre', 404)
  }
  // Le numéro seul ne désigne pas toujours le bon document. Chez l'artisan, un numéro tiré dans le navigateur quand la
  // numérotation du serveur est indisponible (lib/doc-number.ts) peut être déjà porté par un AUTRE document en base, et
  // l'envoi au serveur, fait sans attendre (lib/emit-document.ts), a pu échouer : annuler par le numéro annulerait
  // l'autre document, sans retour possible. Le navigateur envoie l'identifiant du document de la liste, stable (UUID)
  // ou historique (horodatage d'une facture tirée d'un devis, d'un duplicata) ; la ligne trouvée doit le porter. Un
  // identifiant historique ne se compare qu'à raw_data.id : une ligne qui n'en porte pas (enregistrée avant cette
  // colonne, migration 074, et jamais réécrite depuis) reste désignée par son seul numéro, comme avant.
  // Contrôle fait avant « déjà annulé » : ce refus-là parlerait de l'autre.
  const comparable = isStableDocId(idNavigateur) || Boolean(existing.id_navigateur)
  if (idNavigateur && comparable && !memeDocument(existing, idNavigateur)) {
    logger.warn(`[doc-cancel] ${table} ${numero} : la ligne ${existing.id} n'est pas le document ${idNavigateur}`)
    Sentry.captureException(new Error('doc-cancel : numéro porté par un autre document'), {
      tags: { agent_type: 'doc-cancel', table },
      extra: { numero, id_recu: idNavigateur, id_trouve: existing.id },
    })
    return refus('numero_autre_document', 409)
  }
  if (existing.cancelled_at) {
    return refus('document_deja_annule', 409)
  }

  // 5. Transition guard (defense in depth — trigger 079 le rejettera aussi)
  if (!canTransition(existing.status as string, 'cancelled', docType)) {
    return refus('annulation_statut_refuse', 409, { current: existing.status })
  }

  // 6. UPDATE soft cancel
  const cancelledAt = new Date().toISOString()
  const { error: updErr } = await supabaseAdmin
    .from(table)
    .update({
      status: 'cancelled',
      cancelled_at: cancelledAt,
      cancelled_reason: reason,
      cancelled_by_user_id: user.id,
    })
    .eq('id', existing.id)
    .eq('artisan_user_id', acces.proprietaire)

  if (updErr) {
    logger.error(`[doc-cancel] update ${table} ${existing.id} failed:`, updErr.message)
    Sentry.captureException(updErr, {
      tags: { agent_type: 'doc-cancel', table, doc_id: existing.id },
      extra: { numero: existing.numero, status_was: existing.status },
    })
    return refus('annulation_impossible', 500)
  }

  Sentry.addBreadcrumb({
    category: 'doc-cancel',
    message: `Cancelled ${table} ${existing.numero}`,
    data: { reason, status_was: existing.status },
    level: 'info',
  })

  return NextResponse.json({
    id: existing.id,
    table,
    numero: existing.numero,
    cancelled_at: cancelledAt,
  })
}

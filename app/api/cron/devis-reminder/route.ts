// ══════════════════════════════════════════════════════════════════════════════
// GET /api/cron/devis-reminder — Relance J+3 : devis non signés
// Envoie un email aux clients qui ont reçu un devis il y a 3+ jours sans signer
// Exécuté chaque jour à 10h00 via Vercel Cron
// Auth par CRON_SECRET header
// ══════════════════════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { sendEmail, templateDevisReminder } from '@/lib/email'
import { logger } from '@/lib/logger'
import { secretCronValide } from '@/lib/cron/autorisation'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
  // « Authorization: Bearer CRON_SECRET » comparé à temps constant ; sans CRON_SECRET défini côté Worker, tout
  // appel est refusé (lib/cron/autorisation.ts).
  if (!secretCronValide(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const results = { sent: 0, errors: 0, skipped: 0 }

  try {
    // Devis envoyés il y a 3+ jours
    const threeDaysAgo = new Date()
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3)
    const cutoff = threeDaysAgo.toISOString()

    // Fetch devis_sent messages older than 3 days
    const { data: messages, error } = await supabaseAdmin
      .from('booking_messages')
      .select('id, booking_id, sender_id, metadata, created_at')
      .eq('type', 'devis_sent')
      .lte('created_at', cutoff)
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      logger.error('[cron/devis-reminder] Query error:', { error: error.message })
      return NextResponse.json({ error: 'Query failed' }, { status: 500 })
    }

    if (!messages || messages.length === 0) {
      return NextResponse.json({ message: 'No pending devis', results })
    }

    for (const msg of messages) {
      try {
        const meta = msg.metadata as Record<string, any> || {}

        // Skip if already signed
        if (meta.signed === true) { results.skipped++; continue }

        // Déjà relancé : une seule relance par devis (noté plus bas, après l'envoi)
        if (meta.relance_le) { results.skipped++; continue }

        // Check if a devis_signed message exists for this booking
        const { data: signedMsg } = await supabaseAdmin
          .from('booking_messages')
          .select('id')
          .eq('booking_id', msg.booking_id)
          .eq('type', 'devis_signed')
          .maybeSingle()

        if (signedMsg) { results.skipped++; continue }

        // Devis envoyé il y a plus de 6 jours : plus de relance
        const sixDaysAgo = new Date()
        sixDaysAgo.setDate(sixDaysAgo.getDate() - 6)
        if (new Date(msg.created_at) < sixDaysAgo) { results.skipped++; continue }

        // Fetch booking + client
        const { data: booking } = await supabaseAdmin
          .from('bookings')
          .select('client_id, artisan_id, profiles_artisan:artisan_id(company_name, user_id)')
          .eq('id', msg.booking_id)
          .single()

        if (!booking?.client_id) { results.skipped++; continue }

        const { data: clientAuth } = await supabaseAdmin.auth.admin.getUserById(booking.client_id)
        if (!clientAuth?.user?.email) { results.skipped++; continue }

        const artisan = booking.profiles_artisan as any
        let artisanName = artisan?.company_name || 'Artisan'
        if (artisan?.user_id) {
          const { data: artisanAuth } = await supabaseAdmin.auth.admin.getUserById(artisan.user_id)
          if (artisanAuth?.user?.user_metadata?.full_name) artisanName = artisanAuth.user.user_metadata.full_name
        }

        const emailData = templateDevisReminder({
          clientName: clientAuth.user.user_metadata?.full_name || clientAuth.user.email.split('@')[0],
          artisanName,
          companyName: artisan?.company_name || 'Artisan',
          docNumber: meta.docNumber || '---',
          totalStr: meta.totalStr || '---',
          locale: clientAuth.user.user_metadata?.locale === 'pt' ? 'pt' : 'fr',
        })

        const result = await sendEmail({ to: clientAuth.user.email, ...emailData })
        if (!result.success) {
          results.errors++
          logger.warn('[cron/devis-reminder] Email failed:', { msgId: msg.id, error: result.error })
          continue
        }
        results.sent++

        // Relance notée sur le message : les passages suivants le sautent. Même garde que app/api/devis-sign : une
        // signature arrivée depuis la lecture n'est pas effacée.
        const { error: noteError } = await supabaseAdmin
          .from('booking_messages')
          .update({ metadata: { ...meta, relance_le: new Date().toISOString() } })
          .eq('id', msg.id)
          .is('metadata->signed', null)
        if (noteError) {
          results.errors++
          logger.error('[cron/devis-reminder] Relance envoyée mais non notée:', { msgId: msg.id, error: noteError.message })
        }
      } catch (e) {
        results.errors++
        logger.error('[cron/devis-reminder] Error:', { msgId: msg.id, error: String(e) })
      }
    }

    logger.info('[cron/devis-reminder] Completed', results)
    return NextResponse.json({ message: 'Reminders sent', results })
  } catch (e) {
    logger.error('[cron/devis-reminder] Fatal:', { error: String(e) })
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

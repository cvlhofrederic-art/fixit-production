import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { createBookingSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { sendEmail, templateBookingCreated } from '@/lib/email'
import { instantMural } from '@/lib/btp/pointage-rejeu'

// GET: Fetch future bookings for an artisan (public — only slot data, no personal info)
export async function GET(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`bookings_get_${ip}`, 60, 60_000))) return rateLimitResponse()

  const { searchParams } = new URL(request.url)
  const artisanId = searchParams.get('artisan_id')

  if (!artisanId) {
    return NextResponse.json({ error: 'artisan_id is required' }, { status: 400 })
  }

  const today = new Date().toISOString().split('T')[0]

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('id, booking_date, booking_time, duration_minutes, status')
    .eq('artisan_id', artisanId)
    .gte('booking_date', today)
    .in('status', ['confirmed', 'pending'])

  if (error) {
    logger.error('Failed to fetch bookings', { module: 'api/bookings', artisanId }, error as Error)
    return NextResponse.json({ error: 'Failed to fetch bookings' }, { status: 500 })
  }

  const response = NextResponse.json({ data })
  response.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
  return response
}

// POST: Create a new booking
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }
    const ip = getClientIP(request)
    if (!(await checkRateLimit(`bookings_post_${ip}`, 20, 60_000))) return rateLimitResponse()

    const body = await request.json()
    const validation = validateBody(createBookingSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }
    // Le statut reçu n'est pas lu : il est décidé plus bas (« pending », ou « confirmed » si la prestation
    // de la fiche est en validation automatique). Les écrans de réservation envoient toujours « pending ».
    const { artisan_id, service_id, booking_date, booking_time, duration_minutes, address, notes, price_ht, price_ttc } = validation.data
    const dur = duration_minutes

    // ── Fetch artisan profile + ensure client profile (parallel) ──────
    const [{ data: artisanProfile }, { data: existingProfile }] = await Promise.all([
      supabaseAdmin.from('profiles_artisan').select('user_id, company_name, language, kyc_market').eq('id', artisan_id).single(),
      supabaseAdmin.from('profiles_client').select('id').eq('id', user.id).single(),
    ])

    if (!existingProfile) {
      const meta = user.user_metadata || {}
      await supabaseAdmin.from('profiles_client').insert({
        id: user.id,
        first_name: meta.full_name?.split(' ')[0] || null,
        last_name: meta.full_name?.split(' ').slice(1).join(' ') || null,
        phone: meta.phone || null,
        address: meta.address || null,
      })
    }

    let isAutoAccept = false
    let serviceName = 'Intervention'
    if (service_id) {
      // Toutes les colonnes présentes, pas une liste nommée : le schéma réel peut différer des migrations, et un
      // réglage absent (validation automatique, délai minimum) vaut « non réglé » au lieu de faire échouer la
      // lecture, donc toutes les réservations avec prestation.
      const { data: svc, error: svcError } = await supabaseAdmin
        .from('services')
        .select('*')
        .eq('id', service_id)
        .maybeSingle()
      if (svcError) {
        logger.error('[bookings] lecture de la prestation impossible', { message: svcError.message })
        // Message affiché tel quel au client par les deux écrans de réservation.
        return NextResponse.json({ error: 'Réservation impossible pour le moment. Réessayez dans quelques instants.' }, { status: 500 })
      }
      const prestation = svc as { artisan_id?: unknown; validation_auto?: unknown; delai_minimum_heures?: unknown; name?: unknown } | null
      // La prestation doit être celle du professionnel réservé : ses réglages (validation automatique,
      // délai minimum, nom repris dans la notification) ne valent que pour sa fiche.
      // Comparaison sans tenir compte de la casse : la base rend les identifiants en minuscules.
      if (!prestation || String(prestation.artisan_id).toLowerCase() !== artisan_id.toLowerCase()) {
        return NextResponse.json({ error: 'Cette prestation n’est pas proposée par ce professionnel.' }, { status: 400 })
      }
      isAutoAccept = prestation.validation_auto === true
      if (typeof prestation.name === 'string' && prestation.name) serviceName = prestation.name

      // Enforce minimum delay
      const delai = Number(prestation.delai_minimum_heures) || 0
      if (delai > 0) {
        // Le créneau est à l'heure du professionnel, l'horloge du serveur en UTC. La fiche n'a pas de colonne « pays » en
        // base : au Portugal si elle est en portugais ou inscrite sur un marché KYC portugais, en France sinon.
        const auPortugal = artisanProfile?.language === 'pt' || artisanProfile?.kyc_market?.startsWith('pt_')
        const slotTs = instantMural(booking_date, booking_time, auPortugal ? 'Europe/Lisbon' : 'Europe/Paris')
        const minTs = Date.now() + delai * 60 * 60 * 1000
        // Date ou heure impossible (« 25:00 ») : refusée, au lieu de passer sans être comparée.
        if (Number.isNaN(slotTs) || slotTs < minTs) {
          return NextResponse.json(
            { error: `Ce créneau ne respecte pas le délai minimum de ${delai}h avant intervention.` },
            { status: 400 }
          )
        }
      }
    }

    // ── Build insert data ──────────────────────────────────────────────
    const insertData: Record<string, unknown> = {
      artisan_id,
      client_id: user.id,
      booking_date,
      booking_time,
      duration_minutes: dur,
      address: address ? String(address).substring(0, 500) : 'A definir',
      // Longueur admise par le schéma : une coupe perdait la fin du message du client, ou ses coordonnées après un long motif.
      notes: notes ? String(notes).substring(0, 2000) : '',
      // Avec une prestation : estimation calculée par l'écran de réservation (quantités saisies par le client).
      // Sans prestation (motif libre), l'écran n'envoie aucun prix : aucun n'est enregistré.
      price_ht: service_id ? (price_ht || 0) : 0,
      price_ttc: service_id ? (price_ttc || 0) : 0,
      status: isAutoAccept ? 'confirmed' : 'pending',
    }

    if (isAutoAccept) {
      insertData.confirmed_at = new Date().toISOString()
    }

    if (service_id) {
      insertData.service_id = service_id
    }

    const { data, error } = await supabaseAdmin
      .from('bookings')
      .insert(insertData)
      .select()
      .single()

    if (error) {
      logger.error('Error creating booking:', error)
      return NextResponse.json({ error: 'Failed to create booking' }, { status: 500 })
    }

    // ── Notify artisan of new booking ─────────────────────────────────
    try {
      if (!artisanProfile?.user_id) {
        logger.warn(`[bookings] ⚠️ Cannot notify artisan: artisan_id=${artisan_id} has no user_id or profile not found`)
      }
      if (artisanProfile?.user_id) {
        // Extract client name from notes
        const clientMatch = (notes || '').match(/Client:\s*([^|]+)/)
        const clientName = clientMatch ? clientMatch[1].trim() : 'Un client'

        // Format date for notification (locale-aware)
        const dateObj = new Date(booking_date + 'T12:00:00')
        const artisanCountry = artisanProfile?.company_name ? 'fr-FR' : 'fr-FR'
        const dateFormatted = dateObj.toLocaleDateString(artisanCountry, { weekday: 'long', day: 'numeric', month: 'long' })
        const timeFormatted = booking_time.substring(0, 5)

        const notifTitle = isAutoAccept
          ? '✅ RDV auto-confirmé'
          : '📅 Nouveau rendez-vous !'
        const notifBody = isAutoAccept
          ? `${clientName} a réservé "${serviceName}" le ${dateFormatted} à ${timeFormatted}. RDV confirmé automatiquement.`
          : `${clientName} souhaite réserver "${serviceName}" le ${dateFormatted} à ${timeFormatted}. Confirmez ou refusez dans les 48h.`

        await supabaseAdmin
          .from('artisan_notifications')
          .insert({
            artisan_id: artisanProfile.user_id,
            type: 'new_booking',
            title: notifTitle,
            body: notifBody,
            read: false,
            data_json: {
              booking_id: data.id,
              client_name: clientName,
              service_name: serviceName,
              booking_date,
              booking_time: timeFormatted,
              action_required: !isAutoAccept,
              auto_accepted: isAutoAccept,
            },
            created_at: new Date().toISOString(),
          })

        // Send email to artisan
        const { data: artisanAuthData } = await supabaseAdmin.auth.admin.getUserById(artisanProfile.user_id)
        if (artisanAuthData?.user?.email) {
          const emailData = templateBookingCreated({
            artisanName: artisanProfile.company_name || 'Artisan',
            clientName,
            serviceName,
            bookingDate: dateFormatted,
            bookingTime: timeFormatted,
            address: address || undefined,
            locale: (artisanProfile as { language?: string }).language === 'pt' ? 'pt' : 'fr',
          })
          sendEmail({ to: artisanAuthData.user.email, ...emailData }).catch(e =>
            logger.warn('[bookings] Email send failed:', { error: String(e) })
          )
        }
      }
    } catch (notifErr) {
      // Don't fail booking creation if notification fails
      logger.error('Error sending artisan notification:', notifErr)
    }

    return NextResponse.json({ data })
  } catch (e: unknown) {
    logger.error('Server error creating booking:', e)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

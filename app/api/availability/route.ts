import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { accesSousCompteAFiche } from '@/lib/btp/fiche-societe'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { validateBody, availabilityToggleSchema, availabilityUpdateSchema } from '@/lib/validation'

// Compte invité dans une société BTP (28/11/2026) : les créneaux sont ceux de la fiche de SA société, réglés dans
// l'écran Horaires. Écriture avec le module Horaires en Complet. Pour tout autre compte, le contrôle de propriétaire
// d'origine reste seul juge (lib/btp/fiche-societe.ts).
const MODULE_HORAIRES = 'horaires'

// GET: Fetch availability for an artisan (public — nécessaire pour la réservation)
export async function GET(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`availability_get_${ip}`, 30, 60_000))) return rateLimitResponse()

  const { searchParams } = new URL(request.url)
  const artisanId = searchParams.get('artisan_id')

  if (!artisanId) {
    return NextResponse.json({ error: 'artisan_id is required' }, { status: 400 })
  }

  // slot_type optionnel : si fourni, filtre. Sinon retourne les 2 plages.
  const slotType = searchParams.get('slot_type')
  let query = supabaseAdmin
    .from('availability')
    .select('id, artisan_id, day_of_week, start_time, end_time, is_available, slot_type')
    .eq('artisan_id', artisanId)
  if (slotType === 'rdv' || slotType === 'visite') {
    query = query.eq('slot_type', slotType)
  }
  const { data, error } = await query.order('day_of_week')

  if (error) {
    logger.error('Error fetching availability:', error)
    return NextResponse.json({ error: 'Failed to fetch availability' }, { status: 500 })
  }

  const response = NextResponse.json({ data })
  // Cache court côté navigateur uniquement (stale-while-revalidate pour fluidité).
  // Pas de cache CDN partagé : c'est de la donnée utilisateur qui change sur action.
  response.headers.set('Cache-Control', 'private, max-age=10, stale-while-revalidate=30')
  return response
}

// POST: Toggle day availability (create or toggle is_available)
// ⚠️ SÉCURISÉ : auth obligatoire + vérification ownership artisan
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`availability_post_${ip}`, 30, 60_000))) return rateLimitResponse()

  try {
    const body = await request.json()
    const v = validateBody(availabilityToggleSchema, body)
    if (!v.success) return NextResponse.json({ error: v.error }, { status: 400 })
    const { artisan_id, day_of_week, is_available, start_time, end_time } = v.data
    // slot_type par défaut 'rdv' (back-compat clients qui n'envoient rien)
    const slot_type = v.data.slot_type || 'rdv'

    // SÉCURITÉ : vérifier que l'utilisateur est propriétaire de cet artisan
    const { data: artisanProfile } = await supabaseAdmin
      .from('profiles_artisan')
      .select('user_id')
      .eq('id', artisan_id)
      .single()
    if (!artisanProfile || artisanProfile.user_id !== user.id) {
      const acces = await accesSousCompteAFiche(user, supabaseAdmin, artisan_id, MODULE_HORAIRES, 'ecriture', 'aucun_droit_horaires')
      if (acces instanceof NextResponse) return acces
      if (acces !== 'autorise') {
        return NextResponse.json({ error: 'Accès refusé : vous n\'êtes pas le propriétaire de ce profil' }, { status: 403 })
      }
    }

    // Plages déjà en base pour ce (artisan, day_of_week, slot_type). Un jour peut en porter deux : lu comme une ligne
    // unique, il passait pour absent, et chaque clic ajoutait une plage au lieu de changer les siennes.
    const { data: existantes, error: erreurLecture } = await supabaseAdmin
      .from('availability')
      .select('id, is_available')
      .eq('artisan_id', artisan_id)
      .eq('day_of_week', day_of_week)
      .eq('slot_type', slot_type)

    if (erreurLecture) {
      logger.error('Error reading availability:', erreurLecture)
      return NextResponse.json({ error: 'Failed to read availability' }, { status: 500 })
    }

    // Créneau par défaut demandé par l'écran : le pro en a déjà un ce jour-là, il reste tel quel.
    if (existantes.length > 0 && v.data.si_absent) return NextResponse.json({ data: existantes[0], action: 'kept' })

    if (existantes.length > 0) {
      // Si is_available fourni → idempotent (état explicite). Sinon → toggle (rétrocompat).
      const updates: Record<string, unknown> = {
        is_available: typeof is_available === 'boolean' ? is_available : !existantes.some((plage) => plage.is_available),
      }
      if (start_time) updates.start_time = start_time
      if (end_time) updates.end_time = end_time

      const { data, error } = await supabaseAdmin
        .from('availability')
        .update(updates)
        .in('id', existantes.map((plage) => plage.id))
        .select()

      if (error) {
        logger.error('Error updating availability:', error)
        return NextResponse.json({ error: 'Failed to update availability' }, { status: 500 })
      }
      return NextResponse.json({ data: data?.[0], action: typeof is_available === 'boolean' ? 'set' : 'toggled' })
    } else {
      // Insert new row — utiliser is_available fourni si présent, sinon true par défaut
      const { data, error } = await supabaseAdmin
        .from('availability')
        .insert({
          artisan_id,
          day_of_week,
          slot_type,
          start_time: start_time || '08:00',
          end_time: end_time || '17:00',
          is_available: typeof is_available === 'boolean' ? is_available : true,
        })
        .select()
        .single()

      if (error) {
        logger.error('Error creating availability:', error)
        return NextResponse.json({ error: 'Failed to create availability' }, { status: 500 })
      }
      return NextResponse.json({ data, action: 'created' })
    }
  } catch (e: unknown) {
    logger.error('Server error in availability POST:', e)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

// PUT: Update availability time for a specific day
// ⚠️ SÉCURISÉ : auth obligatoire + vérification ownership via availability row
export async function PUT(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`availability_put_${ip}`, 30, 60_000))) return rateLimitResponse()

  try {
    const body = await request.json()
    const v = validateBody(availabilityUpdateSchema, body)
    if (!v.success) return NextResponse.json({ error: v.error }, { status: 400 })
    const { availability_id, field, value } = v.data

    // SÉCURITÉ : vérifier ownership — récupérer la row availability → artisan → user_id
    const { data: availRow } = await supabaseAdmin
      .from('availability')
      .select('artisan_id')
      .eq('id', availability_id)
      .single()
    if (!availRow) {
      return NextResponse.json({ error: 'Créneau introuvable' }, { status: 404 })
    }
    const { data: artisanProfile } = await supabaseAdmin
      .from('profiles_artisan')
      .select('user_id')
      .eq('id', availRow.artisan_id)
      .single()
    if (!artisanProfile || artisanProfile.user_id !== user.id) {
      const acces = await accesSousCompteAFiche(user, supabaseAdmin, availRow.artisan_id, MODULE_HORAIRES, 'ecriture', 'aucun_droit_horaires')
      if (acces instanceof NextResponse) return acces
      if (acces !== 'autorise') return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }

    // Use explicit update instead of dynamic field
    const updateData = field === 'start_time' ? { start_time: value } : { end_time: value }

    const { data, error } = await supabaseAdmin
      .from('availability')
      .update(updateData)
      .eq('id', availability_id)
      .select()
      .single()

    if (error) {
      logger.error('Error updating availability:', error)
      return NextResponse.json({ error: 'Failed to update availability' }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (e: unknown) {
    logger.error('Server error in availability PUT:', e)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

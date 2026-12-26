import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, verifyArtisanOwnership } from '@/lib/auth-helpers'
import { accesSousCompteAFiche } from '@/lib/btp/fiche-societe'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { artisanAbsenceSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'

// Lecture publique : les dates suffisent à la prise de rendez-vous.
const COLONNES_PUBLIQUES = 'id, artisan_id, start_date, end_date'
// Le motif et le libellé (qui peut porter le nom d'un client) restent ceux du propriétaire de la fiche.
const COLONNES_PROPRIETAIRE = 'id, artisan_id, start_date, end_date, reason, label, created_at'

// Compte invité dans une société BTP (28/11/2026) : les absences sont celles de la fiche de SA société, rangées dans
// l'agenda. Lecture du détail avec le module Agenda (calendar) en Lecture ou en Complet, création et suppression en
// Complet. Pour tout autre compte, le contrôle de propriétaire d'origine reste seul juge (lib/btp/fiche-societe.ts).
const MODULE_AGENDA = 'calendar'

// GET: Fetch absences for an artisan (public — needed for client booking availability check)
// Sans session, ou pour la fiche d'un autre : dates seules. Avec la session du propriétaire : détail complet.
export async function GET(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`absences_get_${ip}`, 30, 60_000))) return rateLimitResponse()

  const { searchParams } = new URL(request.url)
  const artisanId = searchParams.get('artisan_id')

  if (!artisanId) {
    return NextResponse.json({ error: 'artisan_id is required' }, { status: 400 })
  }

  const user = await getAuthUser(request)
  const estProprietaire = !!user && (
    !!(await verifyArtisanOwnership(user.id, artisanId, supabaseAdmin))
    || (await accesSousCompteAFiche(user, supabaseAdmin, artisanId, MODULE_AGENDA, 'lecture', 'aucun_droit_agenda')) === 'autorise'
  )

  const avecJeton = request.headers.has('Authorization')
  let lecture = supabaseAdmin
    .from('artisan_absences')
    .select(estProprietaire ? COLONNES_PROPRIETAIRE : COLONNES_PUBLIQUES)
    .eq('artisan_id', artisanId)
  // Lecture publique : seules servent les absences à venir. Cent absences passées cachaient les prochaines, et la fiche
  // laissait réserver ces jours. Depuis la veille en UTC : la journée n'est peut-être pas finie chez le client.
  if (!avecJeton) lecture = lecture.gte('end_date', new Date(Date.now() - 86_400_000).toISOString().slice(0, 10))
  const { data, error } = await lecture.order('start_date').limit(100)

  if (error) {
    logger.error('Error fetching absences:', error)
    return NextResponse.json({ error: 'Failed to fetch absences' }, { status: 500 })
  }

  const response = NextResponse.json({ data })
  // Une réponse à une requête qui présente un jeton (propriétaire reconnu ou non) n'est jamais gardée par un cache :
  // une réponse « dates seules » ne doit pas être resservie au propriétaire une fois sa session reconnue.
  // Sans jeton, la réponse publique reste mise en cache comme avant.
  response.headers.set('Cache-Control', avecJeton ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600')
  response.headers.set('Vary', 'Authorization')
  return response
}

// POST: Create a new absence period
// ⚠️ SÉCURISÉ : auth obligatoire + vérification ownership artisan
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`absences_post_${ip}`, 20, 60_000))) return rateLimitResponse()

  try {
    const body = await request.json()
    const { artisan_id } = body

    if (!artisan_id) {
      return NextResponse.json({ error: 'artisan_id is required' }, { status: 400 })
    }

    // Validate body with Zod schema
    const validation = validateBody(artisanAbsenceSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }
    const { start_date, end_date, reason, label } = validation.data

    // Validate end_date >= start_date
    if (end_date < start_date) {
      return NextResponse.json({ error: 'end_date must be >= start_date' }, { status: 400 })
    }

    // SÉCURITÉ : vérifier que l'utilisateur est propriétaire de cet artisan
    const { data: artisanProfile } = await supabaseAdmin
      .from('profiles_artisan')
      .select('user_id')
      .eq('id', artisan_id)
      .single()
    if (!artisanProfile || artisanProfile.user_id !== user.id) {
      const acces = await accesSousCompteAFiche(user, supabaseAdmin, artisan_id, MODULE_AGENDA, 'ecriture', 'aucun_droit_agenda')
      if (acces instanceof NextResponse) return acces
      if (acces !== 'autorise') {
        return NextResponse.json({ error: 'Accès refusé : vous n\'êtes pas le propriétaire de ce profil' }, { status: 403 })
      }
    }

    const { data, error } = await supabaseAdmin
      .from('artisan_absences')
      .insert({
        artisan_id,
        start_date,
        end_date,
        reason: reason || '',
        label: label || '',
      })
      .select()
      .single()

    if (error) {
      logger.error('Error creating absence:', error)
      return NextResponse.json({ error: 'Failed to create absence' }, { status: 500 })
    }

    return NextResponse.json({ data })
  } catch (e: unknown) {
    logger.error('Server error in absences POST:', e)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

// DELETE: Remove an absence period
// ⚠️ SÉCURISÉ : auth obligatoire + vérification ownership via absence row → artisan → user_id
export async function DELETE(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`absences_delete_${ip}`, 20, 60_000))) return rateLimitResponse()

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')

  if (!id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 })
  }

  try {
    // Récupérer la row absence → artisan_id
    const { data: absenceRow, error: erreurLecture } = await supabaseAdmin
      .from('artisan_absences')
      .select('artisan_id')
      .eq('id', id)
      .single()
    // Une panne de lecture n'est pas une absence introuvable : l'agenda retire de l'écran ce que la base n'a pas
    // (saisie gardée dans le navigateur seul), il ne doit pas le faire pour une absence qui existe (28/11/2026).
    if (erreurLecture && erreurLecture.code !== 'PGRST116') {
      logger.error('Error reading absence before delete:', erreurLecture)
      return NextResponse.json({ error: 'Server error' }, { status: 500 })
    }
    if (!absenceRow) {
      return NextResponse.json({ error: 'Absence introuvable' }, { status: 404 })
    }

    // SÉCURITÉ : vérifier ownership artisan
    const { data: artisanProfile } = await supabaseAdmin
      .from('profiles_artisan')
      .select('user_id')
      .eq('id', absenceRow.artisan_id)
      .single()
    if (!artisanProfile || artisanProfile.user_id !== user.id) {
      const acces = await accesSousCompteAFiche(user, supabaseAdmin, absenceRow.artisan_id, MODULE_AGENDA, 'ecriture', 'aucun_droit_agenda')
      if (acces instanceof NextResponse) return acces
      if (acces !== 'autorise') return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }

    const { error } = await supabaseAdmin
      .from('artisan_absences')
      .delete()
      .eq('id', id)

    if (error) {
      logger.error('Error deleting absence:', error)
      return NextResponse.json({ error: 'Failed to delete absence' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (e: unknown) {
    logger.error('Server error in absences DELETE:', e)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

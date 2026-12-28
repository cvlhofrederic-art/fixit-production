// ══════════════════════════════════════════════════════════════════════════════
// POST /api/rapport-ia — Texte d'un rapport d'intervention, dans la langue de l'écran
// Appelé par l'appli des artisans à la fin de l'intervention (ProofOfWork)
// ══════════════════════════════════════════════════════════════════════════════

import { NextResponse, type NextRequest } from 'next/server'
import { genererTexteRapport, type DonneesChantier } from '@/lib/rapport-ia'
import { supabaseAdmin } from '@/lib/supabase-server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { validateBody, rapportIaSchema } from '@/lib/validation'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { cleDate } from '@/lib/agenda/dates'

export const maxDuration = 30

/** Écrit par la prise de rendez-vous quand le client ne donne pas son adresse. */
const ADRESSE_NON_DONNEE = /^\s*[aà] d[ée]finir\s*$/i

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request)
    if (!(await checkRateLimit(`rapport_ia_${ip}`, 10, 60_000))) return rateLimitResponse()

    // Auth check
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    const body = await request.json()
    const v = validateBody(rapportIaSchema, body)
    if (!v.success) return NextResponse.json({ error: v.error }, { status: 400 })
    const { booking_id, langue, jour, description } = v.data

    // Charger le booking
    const { data: booking, error: bErr } = await supabaseAdmin
      .from('bookings')
      .select('*')
      .eq('id', booking_id)
      .single()

    if (bErr || !booking) {
      return NextResponse.json({ error: 'Booking introuvable' }, { status: 404 })
    }

    // Vérifier que l'artisan est bien le propriétaire
    const { data: artisan } = await supabaseAdmin
      .from('profiles_artisan')
      .select('id, company_name, user_id')
      .eq('user_id', user.id)
      .maybeSingle()

    if (!artisan || booking.artisan_id !== artisan.id) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
    }

    // Le rapport est remis au client : ni les notes du rendez-vous, ni sa durée prévue n'y entrent.
    const donnees: DonneesChantier = {
      langue,
      jour: jour ?? booking.booking_date ?? cleDate(new Date()),
      adresse: ADRESSE_NON_DONNEE.test(booking.address ?? '') ? null : booking.address,
      artisan: artisan.company_name,
      note: description,
    }

    // Rédiger le texte (sans IA si elle échoue : ne plante jamais)
    const contenu = await genererTexteRapport(donnees)

    // Sauvegarder en base pour traçabilité
    await supabaseAdmin
      .from('bookings')
      .update({
        rapport_ia_source: contenu.source,
        rapport_ia_genere_le: new Date().toISOString(),
        rapport_ia_texte_brut: JSON.stringify(contenu),
      })
      .eq('id', booking_id)

    return NextResponse.json({
      success: true,
      contenu,
    })
  } catch (err) {
    console.error('[rapport-ia] Error:', err)
    return NextResponse.json(
      { error: 'Erreur lors de la génération du rapport' },
      { status: 500 }
    )
  }
}

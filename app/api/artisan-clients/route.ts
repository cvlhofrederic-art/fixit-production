import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import type { User } from '@supabase/supabase-js'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { ficheSocieteDuSousCompte, reponsePanneDeLaFiche } from '@/lib/btp/fiche-societe'
import { niveauSur } from '@/lib/btp/perimetre-compte'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'

// GET /api/artisan-clients?client_id=xxx
//   → Returns user info (name, phone, email) for a single client — used by artisan to pre-fill devis
//
// GET /api/artisan-clients?artisan_id=xxx
//   → Returns all clients for an artisan (unique client_ids from bookings)
/**
 * Compte invité dans une société BTP (sans fiche à lui) : la fiche de SA société, s'il a le module clients en lecture
 * (lib/permissions.ts : co-gérant et secrétaire). `demandee` : fiche désignée par l'écran, qui envoie `artisan.id`,
 * c'est-à-dire son propre compte — ou la fiche de la société ; rien d'autre ne la désigne. null pour tout autre compte,
 * qui garde le contrôle d'origine (règle n° 1). Droits du compte momentanément illisibles : la réponse 503 à rendre
 * (« réessayez »), pas un refus.
 */
async function ficheDeLaSocieteVisible(user: User, demandee: string | null): Promise<string | NextResponse | null> {
  if (getUserRole(user) !== 'pro_societe') return null
  const fiche = await ficheSocieteDuSousCompte(user, supabaseAdmin, (perimetre) => niveauSur(perimetre, 'clients') !== 'NONE')
  if (!fiche?.ok) return reponsePanneDeLaFiche(fiche)
  if (demandee !== null && demandee !== fiche.ficheId && demandee !== user.id) return null
  return fiche.ficheId
}

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`artisan_clients_${ip}`, 60, 60_000))) return rateLimitResponse()

  // ── Mode 1: single client lookup for devis pre-fill ──
  // SÉCURITÉ : vérifier que le client a un booking avec l'artisan connecté (anti-IDOR)
  const clientId = request.nextUrl.searchParams.get('client_id')
  if (clientId) {
    try {
      // Récupérer l'artisan_id de l'utilisateur connecté
      const { data: ficheDuCompte } = await supabaseAdmin
        .from('profiles_artisan')
        .select('id')
        .eq('user_id', user.id)
        .single()
      const idFicheSociete = ficheDuCompte ? null : await ficheDeLaSocieteVisible(user, null)
      if (idFicheSociete instanceof NextResponse) return idFicheSociete
      const artisanProfile = ficheDuCompte ?? (idFicheSociete ? { id: idFicheSociete } : null)
      if (!artisanProfile) {
        return NextResponse.json({ error: 'Profil artisan introuvable' }, { status: 403 })
      }

      // Vérifier que ce client a au moins un booking avec cet artisan
      const { data: booking } = await supabaseAdmin
        .from('bookings')
        .select('id')
        .eq('artisan_id', artisanProfile.id)
        .eq('client_id', clientId)
        .limit(1)
        .single()
      if (!booking) {
        return NextResponse.json({ error: 'Accès refusé : ce client n\'est pas dans vos bookings' }, { status: 403 })
      }

      const { data: { user: clientUser }, error } = await supabaseAdmin.auth.admin.getUserById(clientId)
      if (error || !clientUser) return NextResponse.json({ error: 'Client introuvable' }, { status: 404 })

      const meta = clientUser.user_metadata || {}
      return NextResponse.json({
        id: clientUser.id,
        email: clientUser.email || '',
        name: meta.full_name || meta.name || '',
        phone: meta.phone || '',
        address: meta.address || '',
      })
    } catch {
      return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
    }
  }

  // ── Mode 2: all clients for an artisan (from bookings) ──
  const artisanId = request.nextUrl.searchParams.get('artisan_id')
  if (!artisanId) {
    return NextResponse.json({ error: 'client_id ou artisan_id requis' }, { status: 400 })
  }

  // IDOR check: the connected user must be the artisan
  const { data: artisanRow } = await supabaseAdmin
    .from('profiles_artisan')
    .select('user_id')
    .eq('id', artisanId)
    .single()
  const ficheVerifiee = artisanRow && artisanRow.user_id === user.id
    ? artisanId
    : await ficheDeLaSocieteVisible(user, artisanId)
  if (ficheVerifiee instanceof NextResponse) return ficheVerifiee
  if (!ficheVerifiee) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  }

  try {
    // Fetch all bookings for this artisan that have a client_id
    const { data: bookings, error: bookingsError } = await supabaseAdmin
      .from('bookings')
      .select('id, client_id, booking_date, booking_time, status, address, notes, services(name), price_ttc')
      .eq('artisan_id', ficheVerifiee)
      .not('client_id', 'is', null)
      .order('booking_date', { ascending: false })
      .limit(500)

    if (bookingsError) {
      return NextResponse.json({ error: 'Erreur bookings' }, { status: 500 })
    }

    // Group bookings by client_id
    const byClient = new Map<string, any[]>()
    for (const b of bookings || []) {
      if (!b.client_id) continue
      if (!byClient.has(b.client_id)) byClient.set(b.client_id, [])
      byClient.get(b.client_id)!.push(b)
    }

    // Fetch all client user info in parallel (avoids N+1 sequential queries)
    const clientIds = Array.from(byClient.keys())
    const userResults = await Promise.all(
      clientIds.map(cId =>
        supabaseAdmin.auth.admin.getUserById(cId)
          .then(({ data }) => ({ cId, clientUser: data.user }))
          .catch(() => ({ cId, clientUser: null }))
      )
    )

    const clients: Record<string, unknown>[] = []
    for (const { cId, clientUser } of userResults) {
      if (!clientUser) continue
      const cBookings = byClient.get(cId)!
      const meta = clientUser.user_metadata || {}
      const clientBookings = cBookings.map(b => ({
        id: b.id,
        date: b.booking_date,
        service: (b.services as { name?: string } | null)?.name || 'Intervention',
        status: b.status,
        address: b.address,
        price: b.price_ttc,
      }))
      clients.push({
        id: cId,
        source: 'auth',
        name: meta.full_name || meta.name || clientUser.email?.split('@')[0] || 'Client',
        email: clientUser.email || '',
        phone: meta.phone || '',
        address: meta.address || '',
        siret: '',
        type: 'particulier',
        bookings: clientBookings,
      })
    }

    const response = NextResponse.json({ clients })
    response.headers.set('Cache-Control', 'private, max-age=0, s-maxage=30, stale-while-revalidate=60')
    return response
  } catch (err: unknown) {
    logger.error('[artisan-clients] Erreur:', err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

import { NextResponse, type NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { createSousTraitanceOffreSchema, validateBody } from '@/lib/validation'
import { getAuthUser, getUserRole, isProGerant, isProSocieteRole, societeDunAutreCompte } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { haversineDistance } from '@/lib/geo'
import { alerteSousTraitance } from '@/lib/alertes-bourse'
import { CACHE_PERSONNEL } from '@/lib/marches-public'

/**
 * Déduit le pays (FR/PT) depuis le format du code postal.
 * - FR : 5 chiffres (ex: 13000, 75001)
 * - PT : 4 chiffres optionnellement suivis d'un tiret + 3 chiffres (ex: 4000-001)
 * Note: dupliqué de app/api/marches/route.ts (extraction lib partagée à faire si une 3e route en a besoin)
 */
function inferPaysFromPostal(postal: string | null | undefined, fallback: 'FR' | 'PT' = 'FR'): 'FR' | 'PT' {
  if (!postal) return fallback
  const t = postal.trim().replace(/\s+/g, '')
  if (/^\d{4}-?\d{3}$/.test(t)) return 'PT'
  if (/^\d{4}$/.test(t)) return 'PT'
  if (/^\d{5}$/.test(t)) return 'FR'
  return fallback
}
// crypto.randomUUID() is available globally (Web Crypto API)

// ── Geocoding helper (shared with main marches route) ────────────────────────
async function geocodeLocation(city: string, postal?: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const query = postal ? `${postal} ${city}` : city
    const res = await fetch(
      `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=1`,
      { signal: AbortSignal.timeout(3000) }
    )
    if (res.ok) {
      const data = await res.json()
      if (data.features?.length > 0) {
        const [lng, lat] = data.features[0].geometry.coordinates
        return { lat, lng }
      }
    }
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,
      { signal: AbortSignal.timeout(3000), headers: { 'User-Agent': 'Vitfix/1.0' } }
    )
    if (nomRes.ok) {
      const nomData = await nomRes.json()
      if (nomData.length > 0) return { lat: parseFloat(nomData[0].lat), lng: parseFloat(nomData[0].lon) }
    }
    return null
  } catch {
    return null
  }
}

// ── GET /api/marches/sous-traitance ──────────────────────────────────────────
// Deux modes :
//   ?btp_company_id=xxx  → offres publiées par cette entreprise (avec nb candidatures)
//   ?mode=browse         → toutes les offres ouvertes (pour artisans)
export async function GET(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`st_get_${ip}`, 60, 60_000))) return rateLimitResponse()

  const url = new URL(request.url)
  const btpCompanyId = url.searchParams.get('btp_company_id')
  const mode = url.searchParams.get('mode')
  const category = url.searchParams.get('category')
  const city = url.searchParams.get('city')
  const artisanUserId = url.searchParams.get('artisan_user_id')
  const offerId = url.searchParams.get('offer_id')

  // ── Modes personnels : réservés au compte concerné (même règle que GET /api/marches) ──
  // Les offres d'une entreprise, tous statuts confondus, et les distances calculées depuis l'adresse d'un compte
  // ne sont rendues qu'à ce compte : l'identifiant passé dans l'URL ne prouve rien, seul le jeton le fait.
  const appelant = btpCompanyId || artisanUserId ? await getAuthUser(request) : null
  if ((btpCompanyId || artisanUserId) && !appelant) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  if (artisanUserId && appelant && artisanUserId !== appelant.id) return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })

  // ── Mode: candidatures for one offer (BTP company view) ──────────────────
  if (offerId && btpCompanyId) {
    const user = await getAuthUser(request)
    if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

    const { data: offer } = await supabaseAdmin
      .from('marches')
      .select('id, publisher_user_id')
      .eq('id', offerId)
      .eq('source_type', 'btp_sous_traitance')
      .single()

    if (!offer || offer.publisher_user_id !== user.id) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
    }

    // Colonnes réelles de marches_candidatures (relevé de production du 11/11/2026) : une colonne absente fait
    // échouer toute la lecture. Disponibilités, années d'expérience et téléphone n'y sont pas enregistrés.
    const { data: candidatures, error } = await supabaseAdmin
      .from('marches_candidatures')
      .select('id, artisan_id, artisan_user_id, price, timeline, description, artisan_company_name, artisan_rating, materials_included, guarantee, status, created_at')
      .eq('marche_id', offerId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      logger.error('[st] GET candidatures error', { error: error.message })
      return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
    }

    // Fiche de chaque candidat. Colonnes réelles de profiles_artisan (relevé de production du 31/10/2026) : la photo est
    // profile_photo_url et la ville company_city, rendues sous les noms que lit l'écran (photo_url, city) ; une colonne
    // absente faisait échouer la lecture, et l'écran n'affichait jamais photo, ville ni pastilles d'assurance.
    const enriched = await Promise.all(
      (candidatures || []).map(async (c: { artisan_id: string; [key: string]: unknown }) => {
        const { data: profile, error: profileError } = await supabaseAdmin
          .from('profiles_artisan')
          .select('company_name, rating_avg, photo_url:profile_photo_url, city:company_city, rc_pro_valid, decennale_valid, qualibat_valid')
          .eq('id', c.artisan_id)
          .maybeSingle()
        // Le candidat reste listé sans sa fiche ; l'échec de la lecture est journalisé.
        if (profileError) logger.error('[st] GET candidatures : fiche du candidat illisible', { error: profileError.message })
        return { ...c, profile: profile || null }
      })
    )

    // Prix et textes des candidats, réservés au publieur de l'offre : jamais gardés par un cache.
    return NextResponse.json({ candidatures: enriched }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
  }

  // ── Mode: list offers published by a BTP company ──────────────────────────
  if (btpCompanyId && appelant) {
    // Seulement les offres publiées par le compte appelant (publisher_user_id est posé par le POST ci-dessous,
    // qui exige déjà qu'il soit celui du jeton).
    const { data: offers, error } = await supabaseAdmin
      .from('marches')
      .select('id, title, description, category, mission_type, location_city, location_postal, budget_min, budget_max, start_date, duration_text, deadline, urgency, candidatures_count, max_candidatures, status, require_rc_pro, require_decennale, require_qualibat, nb_intervenants_souhaite, created_at')
      .eq('source_type', 'btp_sous_traitance')
      .eq('btp_company_id', btpCompanyId)
      .eq('publisher_user_id', appelant.id)
      .order('created_at', { ascending: false })

    if (error) {
      logger.error('[st] GET company offers error', { error: error.message })
      return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
    }

    return NextResponse.json({ offers: offers || [] }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
  }

  // ── Mode: browse all open BTP offers (artisan side) ───────────────────────
  const today = new Date().toISOString().split('T')[0]

  let query = supabaseAdmin
    .from('marches')
    .select('id, title, description, category, mission_type, publisher_name, btp_company_name, location_city, location_postal, location_lat, location_lng, budget_min, budget_max, start_date, duration_text, deadline, urgency, candidatures_count, max_candidatures, require_rc_pro, require_decennale, require_qualibat, nb_intervenants_souhaite, status, created_at')
    .eq('source_type', 'btp_sous_traitance')
    .eq('status', 'open')
    .gte('deadline', today)
    .order('created_at', { ascending: false })
    .limit(50)

  if (category) query = query.eq('category', category)
  if (city) query = query.ilike('location_city', `%${city}%`)

  const { data, error } = await query

  if (error) {
    logger.error('[st] GET browse error', { error: error.message })
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }

  let offers: Record<string, unknown>[] = (data || []) as Record<string, unknown>[]

  // Enrich with distance if artisan coords provided
  if (artisanUserId && offers.length > 0) {
    const { data: artisan } = await supabaseAdmin
      .from('profiles_artisan')
      .select('latitude, longitude')
      .eq('user_id', artisanUserId)
      .single()

    if (artisan?.latitude && artisan?.longitude) {
      offers = offers.map((o) => {
        if (o.location_lat && o.location_lng) {
          const distance_km = Math.round(
            haversineDistance(artisan.latitude, artisan.longitude, o.location_lat as number, o.location_lng as number) * 10
          ) / 10
          return { ...o, distance_km }
        }
        return { ...o, distance_km: null }
      })
    }
  }

  const response = NextResponse.json({ offers })
  // Avec artisan_user_id, la réponse porte des distances propres à un compte : jamais dans un cache partagé.
  response.headers.set('Cache-Control', artisanUserId ? CACHE_PERSONNEL : 'public, max-age=0, s-maxage=60, stale-while-revalidate=120')
  return response
}

/**
 * Compte titulaire de la fiche au nom de laquelle une offre est publiée : le compte lui-même pour le gérant (et le super
 * admin), celui de sa société pour un sous-compte, relu dans pro_team_members à chaque publication. Une panne de cette
 * lecture est rendue comme telle : resolveCompanyId la confond avec l'absence de rattachement. Sans un rattachement
 * actif unique, le compte reste son propre titulaire, comme avec resolveCompanyId.
 */
async function titulaireDeLaFiche(user: User): Promise<{ compte: string } | { panne: string }> {
  // Un co-gérant (gérant invité, société d'un autre compte) publie au nom de SA société, comme un sous-compte.
  if (getUserRole(user) !== 'pro_societe' || (isProGerant(user) && !societeDunAutreCompte(user))) return { compte: user.id }
  const { data, error } = await supabaseAdmin
    .from('pro_team_members')
    .select('company_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .limit(2)
  if (error) return { panne: error.message }
  const rattachements = (data || []) as { company_id: string | null }[]
  return { compte: (rattachements.length === 1 && rattachements[0].company_id) || user.id }
}

// ── POST /api/marches/sous-traitance — BTP company publishes an offer ────────
export async function POST(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`st_post_${ip}`, 10, 60_000))) return rateLimitResponse()

  const user = await getAuthUser(request)
  if (!user) return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  // Seule une société BTP publie une offre de sous-traitance (l'écran « Recruter sous-traitants » est le sien).
  if (!isProSocieteRole(user)) {
    return NextResponse.json({ error: 'Publication réservée aux sociétés BTP' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 })
  }

  const validation = validateBody(createSousTraitanceOffreSchema, body)
  if (!validation.success) {
    return NextResponse.json({ error: 'Données invalides', details: validation.error }, { status: 400 })
  }
  const v = validation.data

  // Vérifier que l'utilisateur authentifié correspond au publisher
  if (user.id !== v.publisher_user_id) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
  }

  // L'offre est publiée au nom de la fiche société du compte connecté, relue en base : la sienne pour le gérant, celle
  // de sa société pour un sous-compte (titulaireDeLaFiche). Le nom envoyé par le navigateur ne prouve rien ; sans fiche
  // de société, l'offre porte le nom générique « Entreprise BTP ».
  // L'identifiant envoyé n'est accepté que s'il désigne cette fiche ou le compte lui-même : un compte sans fiche à lui
  // (un sous-compte, par exemple) est identifié par son propre identifiant dans le tableau de bord, et c'est par cet
  // identifiant que l'écran retrouve ensuite ses offres (GET ?btp_company_id=…, filtré aussi sur publisher_user_id).
  const titulaire = await titulaireDeLaFiche(user)
  if ('panne' in titulaire) {
    // Une panne n'est pas une absence de société : rien n'est publié sous le nom générique.
    logger.error('[st] POST : rattachement du sous-compte à sa société illisible', { error: titulaire.panne })
    return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  }
  const { data: fiche, error: ficheError } = await supabaseAdmin
    .from('profiles_artisan')
    .select('id, company_name')
    .eq('user_id', titulaire.compte)
    .maybeSingle()
  if (ficheError) {
    // Une panne n'est pas un refus : la société n'est pas accusée de viser la fiche d'une autre.
    logger.error('[st] POST : contrôle de la fiche société impossible', { error: ficheError.message })
    return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  }
  if (v.btp_company_id !== fiche?.id && v.btp_company_id !== user.id) {
    return NextResponse.json({ error: 'Cette fiche société n\'est pas celle de votre compte' }, { status: 403 })
  }
  const nomSociete = (fiche?.company_name as string | null | undefined) || 'Entreprise BTP'

  const access_token = crypto.randomUUID()

  const { data, error } = await supabaseAdmin
    .from('marches')
    .insert({
      // Publisher
      publisher_name: nomSociete,
      publisher_email: v.publisher_email,
      publisher_phone: v.publisher_phone || null,
      publisher_type: 'entreprise',
      publisher_user_id: v.publisher_user_id,
      // BTP fields
      source_type: 'btp_sous_traitance',
      btp_company_id: v.btp_company_id,
      btp_company_name: nomSociete,
      mission_type: v.mission_type,
      start_date: v.start_date || null,
      duration_text: v.duration_text || null,
      nb_intervenants_souhaite: v.nb_intervenants_souhaite || null,
      // Marché fields
      title: v.title,
      description: v.description,
      category: v.category,
      location_city: v.location_city,
      location_postal: v.location_postal || null,
      location_address: v.location_address || null,
      budget_min: v.budget_min ?? null,
      budget_max: v.budget_max ?? null,
      deadline: v.deadline,
      urgency: v.urgency,
      photos: v.photos || [],
      require_rc_pro: v.require_rc_pro,
      require_decennale: v.require_decennale,
      require_qualibat: v.require_qualibat,
      access_token,
      status: 'open',
      candidatures_count: 0,
      // Pays — explicite ou déduit du code postal pour visibilité dans la Bourse FR/PT
      pays: v.pays || inferPaysFromPostal(v.location_postal),
    })
    .select()
    .single()

  if (error) {
    logger.error('[st] POST insert error', { error: error.message })
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }

  // Geocode + notify matching artisans (non-blocking)
  const marcheId = data.id
  try {
    const coords = await geocodeLocation(v.location_city, v.location_postal || undefined)
    if (coords) {
      await supabaseAdmin
        .from('marches')
        .update({ location_lat: coords.lat, location_lng: coords.lng })
        .eq('id', marcheId)

      // Notify artisans in the area matching the category
      const { data: artisans } = await supabaseAdmin
        .from('profiles_artisan')
        .select('id, user_id, language, latitude, longitude, zone_radius_km, marches_categories')
        .eq('marches_opt_in', true)
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)

      if (artisans && artisans.length > 0) {
        const matched = artisans
          .filter((a) => {
            const cats = a.marches_categories as string[] | null
            return !cats || cats.length === 0 || cats.includes(v.category)
          })
          .map((a) => ({
            ...a,
            distance_km: haversineDistance(coords.lat, coords.lng, a.latitude as number, a.longitude as number),
          }))
          // Ni une fiche sans compte, ni la société au nom de laquelle l'offre part : elle n'a pas à en être prévenue.
          .filter((a) => a.user_id && a.user_id !== titulaire.compte && (a.distance_km as number) <= ((a.zone_radius_km as number) || 50))

        if (matched.length > 0) {
          const offre = { titre: v.title, societe: nomSociete, categorie: v.category, ville: v.location_city }
          const { error: alerteError } = await supabaseAdmin.from('artisan_notifications').insert(matched.map((a) => alerteSousTraitance(a, offre)))
          if (alerteError) logger.error('[st] alertes de la nouvelle offre non enregistrées', { marcheId, error: alerteError.message })
        }
      }
    }
  } catch (err) {
    logger.error('[st] POST geocode/notify error (non-blocking)', {
      error: err instanceof Error ? err.message : err,
      marcheId,
    })
  }

  logger.info('[st] Offer created', { marcheId, btpCompanyId: v.btp_company_id, category: v.category, city: v.location_city })

  return NextResponse.json({ offer: data, access_token }, { status: 201 })
}

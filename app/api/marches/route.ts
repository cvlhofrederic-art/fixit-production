import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { CACHE_PERSONNEL, SELECT_PUBLIC_MARCHE } from '@/lib/marches-public'
import { cacheable } from '@/lib/cache'
import { createMarcheSchema, validateBody } from '@/lib/validation'
import { parsePagination, logger } from '@/lib/logger'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { haversineDistance } from '@/lib/geo'
import { alerteNouveauMarche } from '@/lib/alertes-bourse'
import { METIER_CPV_MAP, resolveMetierKeys } from '@/lib/marches-cpv-mapping'
// crypto.randomUUID() is available globally (Web Crypto API)

/**
 * Déduit le pays (FR/PT) depuis le format du code postal.
 * - FR : 5 chiffres (ex: 13000, 75001)
 * - PT : 4 chiffres optionnellement suivis d'un tiret + 3 chiffres (ex: 4000-001, 4000001, 1000)
 * - Fallback : 'FR' (marché historique principal)
 */
function inferPaysFromPostal(postal: string | null | undefined, fallback: 'FR' | 'PT' = 'FR'): 'FR' | 'PT' {
  if (!postal) return fallback
  const t = postal.trim().replace(/\s+/g, '')
  if (/^\d{4}-?\d{3}$/.test(t)) return 'PT'
  if (/^\d{4}$/.test(t)) return 'PT' // PT 4-chiffres seuls (ancien format)
  if (/^\d{5}$/.test(t)) return 'FR'
  return fallback
}

interface MarcheRow {
  id: string
  title: string
  location_lat: number | null
  location_lng: number | null
  status?: string
  created_at?: string
  [key: string]: unknown
}
interface ArtisanCandidate {
  id: string
  user_id: string
  language?: string | null
  latitude?: number | null
  longitude?: number | null
  category?: string
  specialties?: string[]
  rating_avg?: number
  distance?: number
  distance_km?: number
  [key: string]: unknown
}

// ── Geocoding helper ────────────────────────────────────────────────────────
async function geocodeLocation(city: string, postal?: string): Promise<{lat: number, lng: number} | null> {
  try {
    // Try French geocoder first
    const query = postal ? `${postal} ${city}` : city
    const res = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=1`, { signal: AbortSignal.timeout(3000) })
    if (res.ok) {
      const data = await res.json()
      if (data.features?.length > 0) {
        const [lng, lat] = data.features[0].geometry.coordinates
        return { lat, lng }
      }
    }
    // Fallback: Nominatim for Portugal
    const nomRes = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`, {
      signal: AbortSignal.timeout(3000),
      headers: { 'User-Agent': 'Vitfix/1.0' }
    })
    if (nomRes.ok) {
      const nomData = await nomRes.json()
      if (nomData.length > 0) return { lat: parseFloat(nomData[0].lat), lng: parseFloat(nomData[0].lon) }
    }
    return null
  } catch { return null }
}

// GET /api/marches — liste publique des appels d'offres ouverts
export async function GET(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`marches_get_${ip}`, 60, 60_000))) return rateLimitResponse()

  const url = new URL(request.url)
  const { from, to } = parsePagination(url)

  // Filtres optionnels
  const category = url.searchParams.get('category')
  const city = url.searchParams.get('city')
  const budgetMin = url.searchParams.get('budget_min')
  const budgetMax = url.searchParams.get('budget_max')
  const urgency = url.searchParams.get('urgency')
  const artisanUserId = url.searchParams.get('artisan_user_id')
  const myBids = url.searchParams.get('my_bids')
  const artisanId = url.searchParams.get('artisan_id')
  const publisherUserId = url.searchParams.get('publisher_user_id')
  const sourceType = url.searchParams.get('source_type')
  const pays = url.searchParams.get('pays')           // 'FR' | 'PT'
  const zone = url.searchParams.get('zone')            // '13-paca' | 'porto-pt'
  const district = url.searchParams.get('district')    // PT: 'Porto'
  const concelho = url.searchParams.get('concelho')    // PT: 'Vila Nova de Gaia'
  const departement = url.searchParams.get('departement') // FR: '13'
  const source = url.searchParams.get('source')        // 'decp' | 'base-gov-pt' | etc.
  // metiers : liste de corps de métier de l'artisan (clés comme 'electricien,plombier' ou
  // categoryIds comme 'electricite,plomberie' ou labels). Server résout vers les categoryIds
  // autorisés via METIER_CPV_MAP et applique un .in('category', […]) — un électricien ne voit
  // QUE les marchés d'électricité, un électricien-plombier voit les deux. Si vide, pas de filtre.
  const metiersParam = url.searchParams.get('metiers')
  // marche_type :
  //   • 'publics' / 'prives'           → utilisé par BTP Pro (sépare scraped vs hors-scrap)
  //   • 'sous_traitance'               → utilisé par Artisan ("Pro") — uniquement source_type='btp_sous_traitance'
  //   • 'client_direct'                → utilisé par Artisan ("Particulier") — clients humains directs (no source_type, no source)
  //   • 'tous' / null                  → pas de filtre
  const marcheType = url.searchParams.get('marche_type')

  // ── Modes personnels : réservés au compte concerné ─────────────────────────
  // Ces trois modes rendent des données d'un compte précis (clés de gestion de ses offres, ses candidatures avec
  // leurs prix, les marchés qui lui sont proposés et leur distance à son adresse). L'identifiant passé dans l'URL
  // ne suffit pas : la lecture se fait avec le client « service role », seul le jeton prouve qui appelle.
  if (publisherUserId || artisanUserId || (myBids === 'true' && artisanId)) {
    const user = await getAuthUser(request)
    if (!user) return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
    const autreCompte = (publisherUserId && publisherUserId !== user.id) || (artisanUserId && artisanUserId !== user.id)
    if (autreCompte) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    if (myBids === 'true' && artisanId) {
      // La fiche dont on demande les candidatures doit appartenir au compte appelant (contrôlé même quand un
      // autre mode personnel est demandé en même temps : la garde ne dépend pas de l'ordre des blocs plus bas).
      const { data: fiche, error: erreurFiche } = await supabaseAdmin
        .from('profiles_artisan')
        .select('id')
        .eq('id', artisanId)
        .eq('user_id', user.id)
        .maybeSingle()
      // Une panne pendant ce contrôle refuse l'accès (jamais d'accord par défaut), mais elle laisse une trace :
      // sans elle, rien ne la distinguerait d'un simple refus.
      if (erreurFiche) logger.error('[marches] GET my_bids : contrôle de la fiche impossible', { error: erreurFiche.message })
      if (!fiche) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }
  }

  // ── Publisher mode: return all marches published by a user ─────────────────
  if (publisherUserId) {
    const { data: publisherMarches, error: pubError } = await supabaseAdmin
      .from('marches')
      .select('id, title, description, category, location_city, budget_min, budget_max, deadline, urgency, candidatures_count, max_candidatures, status, access_token, created_at')
      .eq('publisher_user_id', publisherUserId)
      .order('created_at', { ascending: false })
      .range(from, to)

    if (pubError) {
      logger.error('[marches] GET publisher error', { error: pubError.message })
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }

    return NextResponse.json({ marches: publisherMarches || [] }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
  }

  // ── My bids mode: return all candidatures for an artisan ──────────────────
  if (myBids === 'true' && artisanId) {
    const { data: candidatures, error: candError } = await supabaseAdmin
      .from('marches_candidatures')
      .select('*, marches(id, title, category, location_city, budget_min, budget_max, deadline, urgency, status, publisher_name, publisher_type)')
      .eq('artisan_id', artisanId)
      .order('created_at', { ascending: false })
      .range(from, to)

    if (candError) {
      logger.error('[marches] GET my_bids error', { error: candError.message })
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }

    // Flatten: merge marche data into each candidature
    const enriched = (candidatures || []).map((c: Record<string, unknown>) => ({
      ...c,
      marche: c.marches,
      my_candidature_id: c.id,
    }))

    return NextResponse.json({ candidatures: enriched }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
  }

  const today = new Date().toISOString().split('T')[0]

  // Résolution des métiers de l'artisan vers les categoryIds autorisés (filtre intelligent).
  // Ex : metiers=electricien,plombier → categoryIds = ['electricite', 'plomberie']
  // → l'API ne retourne QUE les marchés dont category est dans cette liste.
  const allowedCategoryIds: string[] | null = (() => {
    if (!metiersParam) return null
    const inputs = metiersParam.split(',').map(s => s.trim()).filter(Boolean)
    if (inputs.length === 0) return null
    const allowed = new Set<string>()
    const metierKeys = resolveMetierKeys(inputs)
    for (const key of metierKeys) {
      const m = METIER_CPV_MAP[key]
      if (m) m.categoryIds.forEach(c => allowed.add(c.toLowerCase()))
    }
    // Accepter aussi des categoryIds passés directement
    for (const input of inputs) {
      const lower = input.toLowerCase()
      // On accepte n'importe quelle string non vide ; le filtre sera juste no-op si rien ne matche
      allowed.add(lower)
    }
    return allowed.size > 0 ? Array.from(allowed) : null
  })()

  // Only cache the non-personalized listing (artisanUserId triggers dynamic distance enrichment)
  const isPersonalized = !!artisanUserId
  const cacheKey = `marches:${today}:${from}:${to}:${category || 'all'}:${city || 'all'}:${budgetMin || ''}:${budgetMax || ''}:${urgency || ''}:${pays || ''}:${zone || ''}:${district || ''}:${concelho || ''}:${departement || ''}:${source || ''}:${sourceType || ''}:${marcheType || ''}:${(allowedCategoryIds || []).sort().join(',')}`

  const fetchMarches = async (): Promise<MarcheRow[]> => {
    // Liste publique : `matched_artisans` (identifiants de compte des entreprises ciblées) n'est jamais renvoyé ;
    // la colonne sert seulement au filtre `artisan_user_id` plus bas.
    let query = supabaseAdmin
      .from('marches')
      .select(SELECT_PUBLIC_MARCHE)
      .eq('status', 'open')
      .gte('deadline', today)
      .order('created_at', { ascending: false })
      .range(from, to)

    // Filtre intelligent par métier : si l'artisan a déclaré 1+ métiers, on ne lui montre QUE
    // les marchés correspondant à son scope (un électricien ne voit pas les marchés de plomberie).
    // `category` (filtre dropdown UI) est plus restrictif, il prime quand fourni.
    if (category) {
      query = query.eq('category', category)
    } else if (allowedCategoryIds && allowedCategoryIds.length > 0) {
      query = query.in('category', allowedCategoryIds)
    }
    if (city) query = query.ilike('location_city', `%${city}%`)
    if (budgetMin) query = query.gte('budget_min', parseInt(budgetMin))
    if (budgetMax) query = query.lte('budget_max', parseInt(budgetMax))
    if (urgency) query = query.eq('urgency', urgency)
    if (sourceType) query = query.eq('source_type', sourceType)
    if (pays) query = query.eq('pays', pays)
    if (zone) query = query.eq('zone_test', zone)
    if (district) query = query.eq('district', district)
    if (concelho) query = query.ilike('concelho', `%${concelho}%`)
    if (departement) query = query.eq('departement', departement)
    if (source) query = query.eq('source', source)

    // ── Filtre marche_type — sources :
    //   • scraped publics : source_type LIKE 'scan_%' OU source non-NULL (boamp, mairie-*, achatpublic, …)
    //   • sous-traitance BTP : source_type='btp_sous_traitance' (publié par un pro_societe pour ses sous-traitants)
    //   • client direct : source_type NULL ET source NULL (appel d'offres particulier publié sur Vitfix)
    //
    // Les 5 valeurs supportées :
    //   - 'publics'        (BTP Pro)  → scraped publics
    //   - 'prives'         (BTP Pro)  → sous-traitance + client direct (rétro-compat)
    //   - 'sous_traitance' (Artisan)  → sous-traitance B2B uniquement
    //   - 'client_direct'  (Artisan)  → client particulier direct uniquement
    //   - 'tous' / null               → aucun filtre
    if (marcheType === 'prives') {
      query = query
        .or('source_type.is.null,source_type.eq.btp_sous_traitance')
        .is('source', null)
    } else if (marcheType === 'publics') {
      query = query.or('source_type.like.scan_%,source.not.is.null')
    } else if (marcheType === 'sous_traitance') {
      query = query.eq('source_type', 'btp_sous_traitance').is('source', null)
    } else if (marcheType === 'client_direct') {
      query = query.is('source_type', null).is('source', null)
    }

    if (artisanUserId) {
      query = query.contains('matched_artisans', [artisanUserId])
    }

    const { data, error } = await query
    if (error) throw error
    // La liste de colonnes n'est plus une chaîne littérale : le client ne peut plus en déduire le type des lignes.
    return (data ?? []) as unknown as MarcheRow[]
  }

  let marches: MarcheRow[]
  try {
    if (isPersonalized) {
      marches = await fetchMarches()
    } else {
      marches = await cacheable(cacheKey, fetchMarches, 300) // 5 min TTL
    }
  } catch (error) {
    logger.error('[marches] GET error', { error: error instanceof Error ? error.message : error })
    return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  }

  // If artisan_user_id provided, enrich with distance calculation
  if (artisanUserId && marches.length > 0) {
    const { data: artisan } = await supabaseAdmin
      .from('profiles_artisan')
      .select('latitude, longitude')
      .eq('user_id', artisanUserId)
      .single()

    if (artisan?.latitude && artisan?.longitude) {
      marches = marches.map((m: MarcheRow) => {
        const mLat = m.location_lat as number | null
        const mLng = m.location_lng as number | null
        if (mLat && mLng) {
          const distance_km = Math.round(haversineDistance(artisan.latitude, artisan.longitude, mLat, mLng) * 10) / 10
          return { ...m, distance_km }
        }
        return { ...m, distance_km: null }
      })
    }
  }

  const response = NextResponse.json({ marches })
  // La liste filtrée pour un compte (distances depuis son adresse) n'est jamais gardée par un cache partagé.
  response.headers.set('Cache-Control', isPersonalized ? CACHE_PERSONNEL : 'public, max-age=0, s-maxage=120, stale-while-revalidate=300')
  return response
}

// POST /api/marches — créer un appel d'offres (public, pas d'auth requise)
export async function POST(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`marches_post_${ip}`, 5, 60_000))) return rateLimitResponse()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 })
  }

  const validation = validateBody(createMarcheSchema, body)
  if (!validation.success) {
    return NextResponse.json({ error: 'Données invalides', details: validation.error }, { status: 400 })
  }
  const v = validation.data

  const access_token = crypto.randomUUID()

  // Build dynamic fields object — only include fields that have values
  const dynamicFields: Record<string, unknown> = {}
  if (v.publisher_company) dynamicFields.publisher_company = v.publisher_company
  if (v.publisher_siret) dynamicFields.publisher_siret = v.publisher_siret
  if (v.immeuble_nom) dynamicFields.immeuble_nom = v.immeuble_nom
  if (v.immeuble_adresse) dynamicFields.immeuble_adresse = v.immeuble_adresse
  if (v.partie_commune !== undefined) dynamicFields.partie_commune = v.partie_commune
  if (v.nb_lots) dynamicFields.nb_lots = v.nb_lots
  if (v.type_hebergement) dynamicFields.type_hebergement = v.type_hebergement
  if (v.nb_unites) dynamicFields.nb_unites = v.nb_unites
  if (v.contrainte_calendrier) dynamicFields.contrainte_calendrier = v.contrainte_calendrier
  if (v.lot_technique) dynamicFields.lot_technique = v.lot_technique
  if (v.reference_chantier) dynamicFields.reference_chantier = v.reference_chantier
  if (v.programme_immobilier) dynamicFields.programme_immobilier = v.programme_immobilier
  if (v.phase_chantier) dynamicFields.phase_chantier = v.phase_chantier
  if (v.nb_logements) dynamicFields.nb_logements = v.nb_logements
  if (v.type_etablissement) dynamicFields.type_etablissement = v.type_etablissement
  if (v.mise_aux_normes !== undefined) dynamicFields.mise_aux_normes = v.mise_aux_normes
  if (v.numero_sinistre) dynamicFields.numero_sinistre = v.numero_sinistre
  if (v.type_sinistre) dynamicFields.type_sinistre = v.type_sinistre
  if (v.expert_referent) dynamicFields.expert_referent = v.expert_referent

  const { data, error } = await supabaseAdmin
    .from('marches')
    .insert({
      publisher_name: v.publisher_name,
      publisher_email: v.publisher_email,
      publisher_phone: v.publisher_phone || null,
      publisher_type: v.publisher_type,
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
      access_token,
      status: 'open',
      candidatures_count: 0,
      // V2 fields
      max_candidatures: v.max_candidatures,
      require_rc_pro: v.require_rc_pro,
      require_decennale: v.require_decennale,
      require_rge: v.require_rge,
      require_qualibat: v.require_qualibat,
      preferred_work_mode: v.preferred_work_mode || null,
      // Pays — explicite ou déduit du code postal pour que les artisans FR/PT voient le marché
      pays: v.pays || inferPaysFromPostal(v.location_postal),
      // V2.1 dynamic fields
      ...dynamicFields,
    })
    .select()
    .single()

  if (error) {
    logger.error('[marches] POST insert error', { error: error.message })
    return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  }

  // ── V2: Geocode location & match artisans ──────────────────────────────────
  // Run async — don't block the response if geocoding/matching fails
  const marcheId = data.id
  try {
    // 1. Geocode the marche location
    const coords = await geocodeLocation(v.location_city, v.location_postal || undefined)
    if (coords) {
      await supabaseAdmin
        .from('marches')
        .update({ location_lat: coords.lat, location_lng: coords.lng })
        .eq('id', marcheId)

      // 2. Query eligible artisans : tout compte qui a activé ses alertes. L'abonnement « artisan_pro » demandé avant n'est
      // écrit nulle part (même filtre que l'ancienne candidature) : personne n'était prévenu.
      const { data: artisans } = await supabaseAdmin
        .from('profiles_artisan')
        .select('id, user_id, language, latitude, longitude, zone_radius_km, rating_avg, rc_pro_valid, decennale_valid, rge_valid, qualibat_valid, marches_work_mode, marches_categories, company_name')
        .eq('marches_opt_in', true)
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)

      if (artisans && artisans.length > 0) {
        // 3. Filter by category
        const categoryMatched = artisans.filter((a: Record<string, unknown>) => {
          const cats = a.marches_categories as string[] | null
          if (!cats || cats.length === 0) return true // no prefs = accept all
          return cats.includes(v.category)
        })

        // 4-5. Calculate distance & filter by zone
        const withDistance = categoryMatched
          .map((a: ArtisanCandidate) => {
            const dist = haversineDistance(
              coords.lat, coords.lng,
              a.latitude as number, a.longitude as number
            )
            return { ...a, distance_km: dist }
          })
          .filter((a: ArtisanCandidate & { distance_km: number }) => {
            const radius = (a.zone_radius_km as number) || 50
            return a.distance_km <= radius
          })

        // 6. Check compliance requirements
        const compliant = withDistance.filter((a: ArtisanCandidate) => {
          if (v.require_rc_pro && !a.rc_pro_valid) return false
          if (v.require_decennale && !a.decennale_valid) return false
          if (v.require_rge && !a.rge_valid) return false
          if (v.require_qualibat && !a.qualibat_valid) return false
          return true
        })

        // 7. Sort by distance ASC, then rating_avg DESC
        compliant.sort((a: ArtisanCandidate, b: ArtisanCandidate) => {
          const distDiff = (a.distance_km ?? 0) - (b.distance_km ?? 0)
          if (Math.abs(distDiff) > 0.5) return distDiff
          return ((b.rating_avg as number) || 0) - ((a.rating_avg as number) || 0)
        })

        // 8. Store matched artisan user_ids
        const prevenues = compliant.filter((a) => a.user_id)
        const matchedUserIds = prevenues.map((a) => a.user_id)
        if (matchedUserIds.length > 0) {
          await supabaseAdmin
            .from('marches')
            .update({ matched_artisans: matchedUserIds })
            .eq('id', marcheId)

          // 9. Create notifications for matched artisans. Publier ne demande pas de compte, et une annonce prévient toute une
          // zone : au-delà de 20 annonces par heure pour tout le site, elles restent publiées mais ne préviennent plus personne.
          if (await checkRateLimit('marches_alertes', 20, 3_600_000)) {
            const { error: alerteError } = await supabaseAdmin.from('artisan_notifications')
              .insert(prevenues.map((a) => alerteNouveauMarche(a, v.category)))
            if (alerteError) logger.error('[marches] alertes du nouveau marché non enregistrées', { marcheId, error: alerteError.message })
          } else {
            logger.warn('[marches] trop d’annonces publiées en une heure : alertes non envoyées', { marcheId })
          }
        }

        logger.info('[marches] V2 matching complete', {
          marcheId,
          eligible: artisans.length,
          categoryMatch: categoryMatched.length,
          inZone: withDistance.length,
          compliant: compliant.length,
          matched: matchedUserIds.length,
        })
      }
    } else {
      logger.info('[marches] Geocoding failed, no matching performed', { marcheId, city: v.location_city })
    }
  } catch (matchErr) {
    logger.error('[marches] V2 matching error (non-blocking)', { error: matchErr instanceof Error ? matchErr.message : matchErr, marcheId })
  }

  return NextResponse.json({
    marche: data,
    access_token,
    management_url: `/marches/${data.id}?token=${access_token}`,
  }, { status: 201 })
}

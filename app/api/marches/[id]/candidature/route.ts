import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { createCandidatureSchema, validateBody, VALID_UUID } from '@/lib/validation'
import { parsePagination, logger } from '@/lib/logger'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { CACHE_PERSONNEL } from '@/lib/marches-public'

/**
 * L'offre vient-elle de la société de ce compte : publiée par lui, au nom de sa fiche, ou par un de ses employés ? Un employé sans
 * fiche publie sous son propre identifiant (tableau de bord) : sa société se lit dans pro_team_members. null si c'est illisible.
 */
async function estSaPropreOffre(
  offre: { publisher_user_id?: string | null; btp_company_id?: string | null }, compte: string, fiche: string,
): Promise<boolean | null> {
  const { publisher_user_id: auteur, btp_company_id: societe } = offre
  if (auteur === compte || societe === fiche) return true
  if (!auteur || societe !== auteur) return false
  const { data, error } = await supabaseAdmin
    .from('pro_team_members').select('company_id').eq('user_id', auteur).eq('company_id', compte).limit(1)
  if (error) {
    logger.error('[marches/candidature] société de l’auteur de l’offre illisible', { error: error.message })
    return null
  }
  return (data ?? []).length > 0
}

// POST /api/marches/[id]/candidature — soumettre une candidature : tout compte professionnel, artisan ou société, qui a sa
// fiche (décision de Frédéric du 23/12/2026). L'abonnement exigé avant n'était écrit nulle part, même après un paiement :
// la route refusait tout le monde.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`marches_candidature_post_${ip}`, 10, 60_000))) return rateLimitResponse()

  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }

  const { id: marcheId } = await params
  if (!VALID_UUID.test(marcheId)) return NextResponse.json({ error: 'ID invalide' }, { status: 400 })

  // Vérifier que le marché existe et est ouvert
  const { data: marche, error: marcheError } = await supabaseAdmin
    .from('marches')
    .select('id, status, deadline, candidatures_count, max_candidatures, require_rc_pro, require_decennale, require_rge, require_qualibat, publisher_user_id, btp_company_id')
    .eq('id', marcheId)
    .single()

  if (marcheError || !marche) {
    return NextResponse.json({ error: 'Marché non trouvé' }, { status: 404 })
  }

  if (marche.status !== 'open') {
    return NextResponse.json({ error: 'Ce marché n\'est plus ouvert aux candidatures' }, { status: 400 })
  }

  const today = new Date().toISOString().split('T')[0]
  if (marche.deadline < today) {
    return NextResponse.json({ error: 'La date limite de candidature est dépassée' }, { status: 400 })
  }

  // V2: Vérifier le nombre maximum de candidatures
  if (marche.max_candidatures && marche.candidatures_count >= marche.max_candidatures) {
    return NextResponse.json({ error: 'Nombre maximum de candidatures atteint' }, { status: 409 })
  }

  // Vérifier que l'utilisateur a une fiche professionnelle. Colonnes réelles de profiles_artisan (relevé de production du
  // 31/10/2026) : une colonne absente (city, par exemple : la ville est company_city) fait échouer toute la lecture.
  const { data: artisan, error: artisanError } = await supabaseAdmin
    .from('profiles_artisan')
    .select('id, company_name, rc_pro_valid, decennale_valid, rge_valid, qualibat_valid, latitude, longitude, marches_work_mode, marches_tarif_journalier, marches_tarif_horaire')
    .eq('user_id', user.id)
    .single()

  if (artisanError || !artisan) {
    return NextResponse.json({ error: 'Profil artisan non trouvé' }, { status: 403 })
  }

  // Une société ne répond pas à l'offre qu'elle a publiée elle-même ou par un employé : elle s'accepterait et s'évaluerait.
  const sienne = await estSaPropreOffre(marche, user.id, artisan.id)
  if (sienne === null) return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  if (sienne) return NextResponse.json({ error: 'Vous ne pouvez pas candidater à votre propre offre' }, { status: 403 })

  // V2: Vérifier la conformité de l'artisan aux exigences du marché
  if (marche.require_rc_pro && !artisan.rc_pro_valid) {
    return NextResponse.json({ error: 'RC Pro requise' }, { status: 403 })
  }
  if (marche.require_decennale && !artisan.decennale_valid) {
    return NextResponse.json({ error: 'Assurance décennale requise' }, { status: 403 })
  }
  if (marche.require_rge && !artisan.rge_valid) {
    return NextResponse.json({ error: 'Certification RGE requise' }, { status: 403 })
  }
  if (marche.require_qualibat && !artisan.qualibat_valid) {
    return NextResponse.json({ error: 'Certification QualiBAT requise' }, { status: 403 })
  }

  // Vérifier qu'il n'a pas déjà candidaté sur ce marché
  const { data: existing } = await supabaseAdmin
    .from('marches_candidatures')
    .select('id')
    .eq('marche_id', marcheId)
    .eq('artisan_id', artisan.id)
    .single()

  if (existing) {
    return NextResponse.json({ error: 'Vous avez déjà soumis une candidature pour ce marché' }, { status: 409 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 })
  }

  const validation = validateBody(createCandidatureSchema, body)
  if (!validation.success) {
    return NextResponse.json({ error: 'Données invalides', details: validation.error }, { status: 400 })
  }
  const v = validation.data

  // Insérer la candidature. Colonnes réelles de marches_candidatures : le nom de l'entreprise va dans
  // artisan_company_name (la table n'a ni artisan_name ni artisan_city, et PostgREST refuse une colonne absente).
  const { data: candidature, error: insertError } = await supabaseAdmin
    .from('marches_candidatures')
    .insert({
      marche_id: marcheId,
      artisan_id: artisan.id,
      artisan_user_id: user.id,
      artisan_company_name: artisan.company_name || null,
      price: v.price,
      timeline: v.timeline,
      description: v.description,
      materials_included: v.materials_included,
      guarantee: v.guarantee || null,
      status: 'pending',
    })
    .select()
    .single()

  if (insertError) {
    logger.error('[marches/candidature] POST insert error', { error: insertError.message, marcheId })
    return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  }

  // Incrémenter le compteur de candidatures sur le marché (il borne max_candidatures, plus haut).
  // Supabase rend l'échec d'un appel dans { error } sans rejeter la promesse : c'est lui qu'on lit pour passer à la
  // mise à jour directe (la fonction increment_counter n'est définie par aucune migration du dépôt).
  const { error: compteurError } = await supabaseAdmin.rpc('increment_counter', {
    table_name: 'marches',
    column_name: 'candidatures_count',
    row_id: marcheId,
  })
  if (compteurError) {
    const { error: miseAJourError } = await supabaseAdmin
      .from('marches')
      .update({ candidatures_count: (((marche as Record<string, unknown>).candidatures_count as number) || 0) + 1 })
      .eq('id', marcheId)
    // La candidature reste enregistrée : l'échec du compteur est seulement journalisé.
    if (miseAJourError) {
      logger.error('[marches/candidature] compteur de candidatures non mis à jour', { marcheId, error: miseAJourError.message })
    }
  }

  return NextResponse.json({ candidature }, { status: 201 })
}

// GET /api/marches/[id]/candidature — lister les candidatures
// Chaque réponse est propre à un compte (prix, délais, textes des candidatures) : aucune n'est gardée par un cache.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`marches_candidature_get_${ip}`, 30, 60_000))) return rateLimitResponse()

  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }

  const { id: marcheId } = await params
  if (!VALID_UUID.test(marcheId)) return NextResponse.json({ error: 'ID invalide' }, { status: 400 })
  const url = new URL(request.url)
  const myBids = url.searchParams.get('my') === 'true'
  const { from, to } = parsePagination(url)

  // Mode "mes candidatures" : toutes les candidatures de l'artisan à travers tous les marchés
  if (myBids) {
    const { data: artisan } = await supabaseAdmin
      .from('profiles_artisan')
      .select('id')
      .eq('user_id', user.id)
      .single()

    if (!artisan) {
      return NextResponse.json({ error: 'Profil artisan non trouvé' }, { status: 403 })
    }

    const { data: candidatures, error } = await supabaseAdmin
      .from('marches_candidatures')
      .select('*, marches!inner(id, title, category, status, location_city, deadline)')
      .eq('artisan_id', artisan.id)
      .order('created_at', { ascending: false })
      .range(from, to)

    if (error) {
      logger.error('[marches/candidature] GET my bids error', { error: error.message })
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }

    return NextResponse.json({ candidatures: candidatures || [] }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
  }

  // Vérifier si l'utilisateur est le publisher du marché (via token)
  const token = url.searchParams.get('token')
  if (token) {
    const { data: marche } = await supabaseAdmin
      .from('marches')
      .select('access_token')
      .eq('id', marcheId)
      .single()

    if (marche && token === marche.access_token) {
      // Publisher : voir toutes les candidatures
      const { data: candidatures, error } = await supabaseAdmin
        .from('marches_candidatures')
        .select('*')
        .eq('marche_id', marcheId)
        .order('created_at', { ascending: false })
        .range(from, to)

      if (error) {
        logger.error('[marches/candidature] GET publisher view error', { error: error.message })
        return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
      }

      return NextResponse.json({ candidatures: candidatures || [] }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
    }
  }

  // Artisan : voir uniquement sa propre candidature pour ce marché
  const { data: artisan } = await supabaseAdmin
    .from('profiles_artisan')
    .select('id')
    .eq('user_id', user.id)
    .single()

  if (!artisan) {
    return NextResponse.json({ error: 'Profil artisan non trouvé' }, { status: 403 })
  }

  const { data: candidatures, error } = await supabaseAdmin
    .from('marches_candidatures')
    .select('*')
    .eq('marche_id', marcheId)
    .eq('artisan_id', artisan.id)

  if (error) {
    logger.error('[marches/candidature] GET own candidature error', { error: error.message })
    return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
  }

  return NextResponse.json({ candidatures: candidatures || [] }, { headers: { 'Cache-Control': CACHE_PERSONNEL } })
}

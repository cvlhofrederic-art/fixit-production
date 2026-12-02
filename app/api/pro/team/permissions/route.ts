import { NextRequest, NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, isProSocieteRole } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { resoudreSocieteDuCompte } from '@/lib/btp/perimetre-compte'
import { ENTETES_PERIMETRE_ILLISIBLE, reponsePerimetreIllisible } from '@/lib/btp/titulaire-documents'
import { messageRefusFr } from '@/lib/documents/messages-refus'
import { logger } from '@/lib/logger'

// Une lecture en échec répondait 200 et une liste vide : le menu d'un salarié retombait alors sur les défauts de son
// rôle, rapports ouverts par le gérant compris disparus, modules fermés revenus (28/11/2026). Elle répond 503
// `perimetre_illisible`, et l'écran garde les derniers droits connus (hooks/usePermissions.ts).

/** Droits d'un membre illisibles pour le gérant qui les consulte : ce n'est pas SON accès qui est en cause. */
const reponseDroitsEquipeIllisibles = () => NextResponse.json(
  { error: messageRefusFr('droits_equipe_illisibles'), code: 'droits_equipe_illisibles' },
  { status: 503, headers: ENTETES_PERIMETRE_ILLISIBLE },
)

/** ?self=true : dérogations du compte connecté (sous-compte), bornées à la société de sa ligne d'équipe. */
async function derogationsDuCompte(userId: string): Promise<NextResponse> {
  const { data: membership, error: erreurMembre } = await supabaseAdmin
    .from('pro_team_members')
    .select('id, company_id')
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle()
  // Deux rattachements actifs (PGRST116) : état durable, réponse d'avant ; toute autre erreur est une panne.
  if (erreurMembre && erreurMembre.code !== 'PGRST116') {
    logger.warn('[PRO_PERMS] ligne d’équipe du compte illisible', { code: erreurMembre.code })
    return reponsePerimetreIllisible()
  }
  if (!membership) return NextResponse.json({ overrides: [] })

  // Bornées à la société du membre : une dérogation d'une autre company_id n'a pas été posée par le serveur
  // (migration 20261125b).
  const { data: overrides, error: erreurDerogations } = await supabaseAdmin
    .from('pro_role_permissions')
    .select('module_id, access_level')
    .eq('member_id', membership.id)
    .eq('company_id', membership.company_id)
  if (erreurDerogations) {
    logger.warn('[PRO_PERMS] dérogations du compte illisibles', { code: erreurDerogations.code })
    return reponsePerimetreIllisible()
  }
  return NextResponse.json({ overrides: overrides || [] })
}

/** ?member_id= : dérogations d'un membre de la société gérée par le compte connecté. */
async function derogationsDuMembre(user: User, memberId: string): Promise<NextResponse> {
  const resolution = await resoudreSocieteDuCompte(user, supabaseAdmin)
  if (resolution.etat === 'illisible') return reponsePerimetreIllisible()
  const companyId = resolution.etat === 'resolue' ? resolution.societeId : user.id

  // Verify member belongs to this company
  const { data: member, error: erreurMembre } = await supabaseAdmin
    .from('pro_team_members')
    .select('id')
    .eq('id', memberId)
    .eq('company_id', companyId)
    .maybeSingle()
  if (erreurMembre) {
    logger.warn('[PRO_PERMS] membre illisible', { code: erreurMembre.code })
    return reponseDroitsEquipeIllisibles()
  }
  if (!member) return NextResponse.json({ error: 'Membre introuvable' }, { status: 404 })

  const { data: overrides, error: erreurDerogations } = await supabaseAdmin
    .from('pro_role_permissions')
    .select('module_id, access_level')
    .eq('member_id', memberId)
    .eq('company_id', companyId)
  if (erreurDerogations) {
    logger.warn('[PRO_PERMS] dérogations du membre illisibles', { code: erreurDerogations.code })
    return reponseDroitsEquipeIllisibles()
  }
  return NextResponse.json({ overrides: overrides || [] })
}

// ── GET /api/pro/team/permissions?self=true ──────────────────────────────────
// Fetch permission overrides for the authenticated user (sub-account)
// Or for a specific member_id (gérant only)
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user || !isProSocieteRole(user)) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  const ip = getClientIP(request)
  if (!(await checkRateLimit(`pro_perms_get_${ip}`, 30, 60_000))) return rateLimitResponse()

  const { searchParams } = new URL(request.url)
  if (searchParams.get('self') === 'true') return derogationsDuCompte(user.id)
  const memberId = searchParams.get('member_id')
  if (memberId) return derogationsDuMembre(user, memberId)

  return NextResponse.json({ error: 'Paramètre self=true ou member_id requis' }, { status: 400 })
}

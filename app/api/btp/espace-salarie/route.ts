import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import { comparerDocuments, documentPourEcran, heuresParMois, type PointageHeures } from '@/lib/btp/documents-salaries'
import {
  erreurServeur,
  ficheDuSalarie,
  lireAccesDocuments,
  lireDocumentsDeLaFiche,
  refus,
  type MembreEspace,
} from '@/lib/btp/documents-salaries-serveur'
import type { EspaceSalarie } from '@/lib/btp/espace-salarie'

// ═══════════════════════════════════════════════════════════════════════════════
// GET /api/btp/espace-salarie — « Mon espace salarié » du compte connecté (04/12/2026)
// Pour un employé invité dans une société BTP : sa fiche (catégorie, contrat, horaires), ses documents (fiches de paie,
// contrat, attestations, justificatifs envoyés), les documents de l'entreprise (pour tous ses salariés, même avant que
// son compte soit relié à sa fiche), ses heures pointées des 12 derniers mois et le pays de la société
// (ses droits sont ceux du droit du travail de ce pays). Jamais le salaire ni le coût horaire saisis par le gérant pour
// ses calculs de rentabilité : la fiche de paie fait foi.
// ?resume=1 : seulement le nombre de documents qu'il n'a pas encore ouverts (pastille du menu).
// ═══════════════════════════════════════════════════════════════════════════════

const SANS_CACHE = { 'Cache-Control': 'private, no-store' }

/** Premier jour du mois, `mois` mois avant celui de `aujourdhui` (AAAA-MM-01). */
function debutDuMois(aujourdhui: Date, mois: number): string {
  const d = new Date(Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth() - mois, 1))
  return d.toISOString().slice(0, 10)
}

async function lireSociete(societeId: string): Promise<{ nom: string; pays: 'PT' | 'FR' | null }> {
  const { data, error } = await supabaseAdmin.from('profiles_artisan').select('*').eq('user_id', societeId).limit(2)
  if (error) {
    logger.warn('[btp/espace-salarie] fiche de la société illisible', { error: error.message })
    return { nom: '', pays: null }
  }
  const fiches = (data ?? []) as Record<string, unknown>[]
  // user_id n'est pas unique : deux fiches, aucune n'est choisie au hasard.
  if (fiches.length !== 1) return { nom: '', pays: null }
  const nom = typeof fiches[0].company_name === 'string' ? fiches[0].company_name.trim() : ''
  return { nom, pays: paysFicheBtp(fiches[0]) }
}

async function lireCategorie(userId: string, societeId: string): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from('pro_team_members').select('job_title').eq('user_id', userId).eq('company_id', societeId).eq('is_active', true)
    .maybeSingle()
  if (error) {
    if (error.code !== '42703') logger.warn('[btp/espace-salarie] catégorie illisible', { code: error.code })
    return ''
  }
  const titre = (data as { job_title?: unknown } | null)?.job_title
  return typeof titre === 'string' ? titre : ''
}

async function lireHeures(societeId: string, membreId: string): Promise<PointageHeures[]> {
  const { data, error } = await supabaseAdmin
    .from('pointages_btp').select('date, heures_travaillees, heure_depart')
    .eq('owner_id', societeId).eq('membre_id', membreId).gte('date', debutDuMois(new Date(), 11))
    .limit(2000)
  if (error) throw new Error(`pointages illisibles : ${error.message}`)
  return (data ?? []) as PointageHeures[]
}

function fichePourEcran(membre: MembreEspace, categorie: string): EspaceSalarie['fiche'] {
  const heures = Number(membre.heures_hebdo)
  return {
    id: membre.id,
    prenom: membre.prenom ?? '',
    nom: membre.nom ?? '',
    typeCompte: membre.type_compte ?? '',
    rolePerso: membre.role_perso ?? '',
    typeContrat: membre.type_contrat ?? '',
    heuresHebdo: Number.isFinite(heures) && heures > 0 ? heures : null,
    categorie,
  }
}

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_espace_salarie_${user.id}`, 60, 60_000))) return rateLimitResponse()
  const resume = request.nextUrl.searchParams.get('resume') === '1'

  try {
    const acces = await lireAccesDocuments(user)
    if (acces instanceof NextResponse) return acces
    // Le compte de la société lui-même n'a pas d'espace salarié : il gère les documents depuis Équipes.
    if (!acces.salarie) return resume ? NextResponse.json({ nouveaux: 0 }, { headers: SANS_CACHE }) : refus(403, 'reserve_salaries')

    const fiche = ficheDuSalarie(acces)
    if (resume) {
      if (!fiche) return NextResponse.json({ nouveaux: 0 }, { headers: SANS_CACHE })
      const lignes = await lireDocumentsDeLaFiche(acces.societeId, fiche.id)
      const nouveaux = (lignes ?? []).filter(l => !l.depose_par_salarie && !l.consulte_le).length
      return NextResponse.json({ nouveaux }, { headers: SANS_CACHE })
    }

    const [societe, lignesEntreprise] = await Promise.all([
      lireSociete(acces.societeId),
      lireDocumentsDeLaFiche(acces.societeId, null),
    ])
    const email = typeof user.email === 'string' ? user.email : ''
    const documentsEntreprise = (lignesEntreprise ?? []).map(documentPourEcran).sort(comparerDocuments)
    if (!fiche) {
      const corps: EspaceSalarie = {
        rattachement: acces.resolution.statut === 'ambigu' ? 'ambigu' : 'aucun',
        email, societe, fiche: null, documents: [], documentsEntreprise,
        documentsDisponibles: lignesEntreprise !== null, heures: [],
      }
      return NextResponse.json(corps, { headers: SANS_CACHE })
    }

    const [lignes, categorie, pointages] = await Promise.all([
      lireDocumentsDeLaFiche(acces.societeId, fiche.id),
      lireCategorie(user.id, acces.societeId),
      lireHeures(acces.societeId, fiche.id),
    ])
    const corps: EspaceSalarie = {
      rattachement: 'relie',
      email,
      societe,
      fiche: fichePourEcran(fiche, categorie),
      documents: (lignes ?? []).map(documentPourEcran).sort(comparerDocuments),
      documentsEntreprise,
      documentsDisponibles: lignes !== null && lignesEntreprise !== null,
      heures: heuresParMois(pointages),
    }
    return NextResponse.json(corps, { headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('espace GET', err)
  }
}

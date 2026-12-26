import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import type { User } from '@supabase/supabase-js'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { ficheSocieteDuSousCompte, reponsePanneDeLaFiche } from '@/lib/btp/fiche-societe'
import { niveauSur } from '@/lib/btp/perimetre-compte'
import { famillesLisibles } from '@/lib/btp/titulaire-documents'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { formatSiegeAddress } from '@/lib/sirene-address'

// Map nature_juridique codes to labels
const NATURE_JURIDIQUE_MAP: Record<string, string> = {
  '1000': 'Entrepreneur individuel',
  '5499': 'SARL',
  '5498': 'EURL',
  '5710': 'SAS',
  '5720': 'SASU',
  '5599': 'SA à conseil d\'administration',
  '5699': 'SA à directoire',
  '6599': 'SNC',
  '6220': 'SCI',
  '6316': 'SCP',
  '5306': 'SELURL',
  '5307': 'SELARL',
  '5308': 'SELAS',
  '5309': 'SELAFA',
  '9220': 'Association déclarée',
  '9300': 'Fondation',
  '3120': 'Auto-Entrepreneur',
}

function getNatureJuridiqueLabel(code: string): string {
  if (!code) return ''
  // Exact match
  if (NATURE_JURIDIQUE_MAP[code]) return NATURE_JURIDIQUE_MAP[code]
  // Check if code 1000 (EI) — covers all 1xxx codes
  if (code.startsWith('1')) return 'Entrepreneur individuel'
  // SARL variants (54xx)
  if (code.startsWith('54')) return 'SARL'
  // SAS variants (57xx)
  if (code.startsWith('57')) return 'SAS'
  // SA variants (55xx, 56xx)
  if (code.startsWith('55') || code.startsWith('56')) return 'SA'
  return `Forme juridique ${code}`
}

/**
 * Compte invité dans une société BTP (sans fiche à lui) : peut-il lire `ficheId`, la fiche de SA société, pour imprimer
 * un rapport de chantier, un devis ou une facture ? false pour tout autre compte (règle n° 1). Ligne d'équipe ou droits
 * du compte momentanément illisibles : la réponse 503 à rendre (« réessayez »), pas « accès refusé ».
 */
async function lecteurDeLaFicheSociete(user: User, ficheId: string): Promise<boolean | NextResponse> {
  if (getUserRole(user) !== 'pro_societe') return false
  const fiche = await ficheSocieteDuSousCompte(user, supabaseAdmin, (perimetre) =>
    niveauSur(perimetre, 'rapports') !== 'NONE' || famillesLisibles(perimetre).length > 0)
  return reponsePanneDeLaFiche(fiche) ?? (!!fiche?.ok && fiche.ficheId === ficheId)
}

// Fetches the verified company data for an artisan (from profiles_artisan + SIRET API)
// Used by DevisFactureForm to auto-fill and lock legal fields
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`artisan_company_${ip}`, 30, 60_000))) return rateLimitResponse()

  const artisanId = request.nextUrl.searchParams.get('artisan_id')

  if (!artisanId) {
    return NextResponse.json({ error: 'artisan_id requis' }, { status: 400 })
  }

  // Get artisan profile
  const { data: artisan, error } = await supabaseAdmin
    .from('profiles_artisan')
    .select('id, user_id, company_name, siret, siren, legal_form, naf_code, naf_label, company_address, company_city, company_postal_code, phone, email')
    .eq('id', artisanId)
    .single()

  if (error || !artisan) {
    return NextResponse.json({ error: 'Artisan introuvable' }, { status: 404 })
  }

  // SÉCURITÉ : vérifier que l'utilisateur connecté est le propriétaire du profil artisan. Compte invité dans une
  // société BTP (sans fiche à lui) : la fiche de SA société, s'il imprime un document qui porte son identité — un
  // rapport de chantier (module rapports, que le gérant accorde employé par employé depuis le 26/11/2026), un devis
  // ou une facture.
  // Il ne fait que la lire : la mise à jour de la fiche plus bas est réservée au propriétaire.
  const lecteurDeLaSociete = artisan.user_id !== user.id && await lecteurDeLaFicheSociete(user, artisan.id)
  if (lecteurDeLaSociete instanceof NextResponse) return lecteurDeLaSociete
  if (artisan.user_id !== user.id && !lecteurDeLaSociete) {
    return NextResponse.json({ error: 'Accès refusé : vous n\'êtes pas le propriétaire de ce profil' }, { status: 403 })
  }

  // Récupérer les user_metadata pour les infos d'assurance + email auth
  let userMeta: Record<string, unknown> = {}
  let authEmail = ''
  if (artisan.user_id) {
    try {
      const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(artisan.user_id)
      userMeta = user?.user_metadata || {}
      authEmail = user?.email || ''
    } catch (authErr) {
      logger.warn('[artisan-company] getUserById failed:', authErr instanceof Error ? authErr.message : authErr)
    }
  }

  // If we already have legal_form stored in the profile, use it
  if (artisan.legal_form && artisan.company_address) {
    return NextResponse.json({
      verified: true,
      source: 'database',
      company: {
        name: artisan.company_name,
        siret: artisan.siret,
        siren: artisan.siren || artisan.siret?.substring(0, 9) || '',
        legalForm: artisan.legal_form,
        nafCode: artisan.naf_code || '',
        nafLabel: artisan.naf_label || '',
        address: artisan.company_address,
        city: artisan.company_city || '',
        postalCode: artisan.company_postal_code || '',
        // Coordonnées de « Mon profil » d'abord. Les valeurs du compte (téléphone saisi à l'inscription, adresse de
        // connexion) ne servent que si le profil n'en a pas : elles ne suivent pas les changements faits dans le profil.
        phone: artisan.phone || userMeta.phone || '',
        email: artisan.email || authEmail || '',
        insuranceNumber: userMeta.insurance_number || '',
        insuranceName: userMeta.insurance_name || '',
      }
    })
  }

  // Otherwise, fetch live from SIRET API
  if (!artisan.siret) {
    return NextResponse.json({
      verified: false,
      error: 'Pas de SIRET enregistré pour cet artisan',
    })
  }

  try {
    const cleanSiret = artisan.siret.replace(/\s/g, '')
    const response = await fetch(
      `https://recherche-entreprises.api.gouv.fr/search?q=${cleanSiret}&mtm_campaign=vitfix`,
      {
        headers: { 'Accept': 'application/json' },
        next: { revalidate: 86400 } // cache 24h
      }
    )

    if (!response.ok) {
      return NextResponse.json({
        verified: false,
        error: 'Service de vérification temporairement indisponible',
        company: {
          name: artisan.company_name,
          siret: artisan.siret,
          siren: artisan.siret?.substring(0, 9) || '',
          legalForm: '',
          nafCode: '',
          nafLabel: '',
          address: '',
          city: '',
          postalCode: '',
          phone: artisan.phone || '',
          email: artisan.email || '',
        }
      })
    }

    const data = await response.json()

    if (!data.results || data.results.length === 0) {
      return NextResponse.json({
        verified: false,
        error: 'SIRET introuvable',
        company: {
          name: artisan.company_name,
          siret: artisan.siret,
          siren: artisan.siret?.substring(0, 9) || '',
          legalForm: '',
          address: '',
          city: '',
          postalCode: '',
          phone: artisan.phone || '',
          email: artisan.email || '',
        }
      })
    }

    const entreprise = data.results.find((r: Record<string, unknown>) => {
      if ((r.siege as Record<string, unknown>)?.siret === cleanSiret) return true
      if ((r.matching_etablissements as { siret?: string }[] | undefined)?.some((e) => e.siret === cleanSiret)) return true
      return false
    }) || data.results[0]

    // Get legal form from code (nature_juridique_label is often missing)
    const legalFormLabel = entreprise.nature_juridique_label
      || getNatureJuridiqueLabel(entreprise.nature_juridique || '')

    // Get NAF label from API or from siege
    const nafLabel = entreprise.activite_principale_label
      || entreprise.siege?.activite_principale_label
      || ''

    const companyData = {
      name: entreprise.nom_complet || entreprise.nom_raison_sociale || artisan.company_name,
      siret: cleanSiret,
      siren: entreprise.siren || cleanSiret.substring(0, 9),
      legalForm: legalFormLabel,
      nafCode: entreprise.activite_principale || '',
      nafLabel: nafLabel,
      address: formatSiegeAddress(entreprise.siege),
      city: entreprise.siege?.libelle_commune || '',
      postalCode: entreprise.siege?.code_postal || '',
      phone: artisan.phone || userMeta.phone || '',
      email: artisan.email || authEmail || '',
    }

    // Try to update the artisan profile with verified data (best effort). Pas pour un compte invité, qui ne fait que lire
    // la fiche de sa société.
    if (!lecteurDeLaSociete) {
      try {
        await supabaseAdmin
          .from('profiles_artisan')
          .update({
            legal_form: companyData.legalForm,
            siren: companyData.siren,
            naf_code: companyData.nafCode,
            naf_label: companyData.nafLabel,
            company_address: companyData.address,
            company_city: companyData.city,
            company_postal_code: companyData.postalCode,
          })
          .eq('id', artisanId)
      } catch (updateErr) {
        logger.warn('[artisan-company] Profile update failed (columns may not exist):', updateErr instanceof Error ? updateErr.message : updateErr)
      }
    }

    // Ajouter les infos d'assurance depuis user_metadata
    const companyDataWithInsurance = {
      ...companyData,
      insuranceNumber: userMeta.insurance_number || '',
      insuranceName: userMeta.insurance_name || '',
    }

    return NextResponse.json({
      verified: entreprise.etat_administratif === 'A',
      source: 'api_gouv',
      company: companyDataWithInsurance,
    })

  } catch (err: unknown) {
    return NextResponse.json({
      verified: false,
      error: 'Erreur de vérification',
      company: {
        name: artisan.company_name,
        siret: artisan.siret,
        siren: artisan.siret?.substring(0, 9) || '',
        legalForm: '',
        address: '',
        city: '',
        postalCode: '',
        phone: artisan.phone || '',
        email: artisan.email || '',
      }
    })
  }
}

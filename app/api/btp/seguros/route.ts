import { NextResponse, type NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { lirePerimetreBtp, niveauSur } from '@/lib/btp/perimetre-compte'
import { ENTETES_PERIMETRE_ILLISIBLE } from '@/lib/btp/titulaire-documents'
import { fuseauValide, heureLocale } from '@/lib/btp/pointage-regles'
import { TABLE_ABSENTE, type Ligne } from '@/lib/btp/pointage-serveur'
import {
  LIMITES_SEGURO,
  colonnesDuSeguro,
  renouvellementSchema,
  seguroPourEcran,
  seguroSchema,
  type ContexteSeguros,
  type RenouvellementSaisi,
  type SeguroEcran,
  type SeguroSaisi,
  type ViaturaSeguro,
} from '@/lib/btp/seguros-regles'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/seguros — assurances d'une société BTP et leur date de renouvellement (04/12/2026).
//
// Deux catégories, les deux boutons de l'écran : « Viaturas » (l'assurance d'un véhicule du répertoire Ferramentas e
// viaturas, ou d'un véhicule écrit en clair) et « Empresa » (accidents du travail, responsabilité civile, chantier…).
//
// Selon le niveau du compte sur le module `seguros` (lib/permissions.ts) :
//   - FULL (gérant, co-gérant, secrétaire, ou tout compte à qui le gérant l'a ouvert) : lire et tenir la liste ;
//   - READ (par défaut le comptable) : la lire ;
//   - NONE (par défaut les salariés de terrain) : 403.
//
// GET  ?fuseau= : ContexteSeguros (lib/btp/seguros-regles.ts). Aucune écriture.
// POST (FULL) { action: 'creer', seguro } · { action: 'modifier', id, seguro } ·
//      { action: 'renouveler', id, echeance, prime? } · { action: 'supprimer', id }.
//
// Toujours la société résolue côté serveur (lirePerimetreBtp), jamais une société désignée par l'écran : la viatura
// choisie est relue sous la société du compte (un véhicule, pas un outil ; pas une viatura retirée, sauf si
// l'assurance la citait déjà). Table de la migration 20261204s ; sans elle, GET rend `disponible: false` et toute
// écriture 409 migration_requise.
// ═══════════════════════════════════════════════════════════════════════════════

const MAX_VIATURAS = 1000

const uuid = z.string().uuid()

const corpsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('creer'), seguro: seguroSchema }),
  z.object({ action: z.literal('modifier'), id: uuid, seguro: seguroSchema }),
  renouvellementSchema.extend({ action: z.literal('renouveler'), id: uuid }),
  z.object({ action: z.literal('supprimer'), id: uuid }),
])

const refus = (status: number, error: string) => NextResponse.json({ error }, { status })
const SANS_CACHE = { 'Cache-Control': 'private, no-store' }

class MigrationRequise extends Error {}

/** Erreur de lecture ou d'écriture : table absente (migration 20261204s non appliquée) ou autre panne. */
function echec(error: { code?: unknown; message?: string }, quoi: string): Error {
  if (TABLE_ABSENTE.has(String(error.code))) return new MigrationRequise(quoi)
  return new Error(`${quoi} : ${error.message ?? 'erreur inconnue'}`)
}

interface Acces {
  societeId: string
  gestion: boolean
}

/** Société et niveau du compte ; une réponse de refus si le module lui est fermé. */
async function lireAcces(user: User): Promise<Acces | NextResponse> {
  const role = getUserRole(user)
  if (role !== 'pro_societe' && role !== 'super_admin') return refus(403, 'reserve_btp')
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
  // Droits illisibles (panne) : à réessayer, jamais « vous n'avez pas accès à ce module ».
  if (perimetre.illisible) {
    return NextResponse.json({ error: 'perimetre_illisible' }, { status: 503, headers: ENTETES_PERIMETRE_ILLISIBLE })
  }
  const niveau = niveauSur(perimetre, 'seguros')
  if (niveau === 'NONE') return refus(403, 'acces_refuse')
  return { societeId: perimetre.societeId, gestion: niveau === 'FULL' }
}

async function lireSeguros(societeId: string): Promise<SeguroEcran[]> {
  const { data, error } = await supabaseAdmin.from('seguros_btp').select('*').eq('owner_id', societeId)
    .order('echeance', { ascending: true }).limit(LIMITES_SEGURO.parSociete)
  if (error) throw echec(error, 'lecture des assurances')
  return ((data ?? []) as Ligne[]).map(seguroPourEcran).filter((s): s is SeguroEcran => s !== null)
}

const viaturaPourEcran = (l: Ligne): ViaturaSeguro => ({
  id: String(l.id),
  nom: typeof l.nom === 'string' ? l.nom : '',
  reference: typeof l.reference === 'string' && l.reference ? l.reference : null,
  // Retirée du répertoire, ou passée depuis en « outil » (la route de l'outillage le permet) : plus une viatura active.
  retiree: l.retire_le != null || l.type !== 'vehicule',
})

/**
 * Viaturas de la société : celles du répertoire, et celles qui en ont été retirées mais qu'une assurance cite encore.
 * Le répertoire absent (migration 20261126) ou illisible ne bloque pas l'écran : les assurances s'affichent sans le nom
 * de leur viatura.
 */
async function lireViaturas(societeId: string, citees: readonly string[]): Promise<ViaturaSeguro[]> {
  const { data, error } = await supabaseAdmin.from('outillage_btp').select('id, nom, reference, type, retire_le')
    .eq('owner_id', societeId).eq('type', 'vehicule').is('retire_le', null)
    .order('nom', { ascending: true }).limit(MAX_VIATURAS)
  if (error) {
    logger.warn('[btp/seguros] viaturas illisibles', { error: error.message })
    return []
  }
  const actives = ((data ?? []) as Ligne[]).map(viaturaPourEcran)
  const manquantes = [...new Set(citees)].filter(id => !actives.some(v => v.id === id))
  if (manquantes.length === 0) return actives
  // Sans filtre sur le type : une viatura citée puis passée en « outil » garde son nom à l'écran.
  const { data: retirees, error: erreur } = await supabaseAdmin.from('outillage_btp').select('id, nom, reference, type, retire_le')
    .eq('owner_id', societeId).in('id', manquantes)
  if (erreur) logger.warn('[btp/seguros] viaturas retirées illisibles', { error: erreur.message })
  return [...actives, ...((retirees ?? []) as Ligne[]).map(viaturaPourEcran)]
}

const aujourdhuiDans = (fuseau: unknown) => heureLocale(Date.now(), fuseauValide(fuseau)).date

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'Non autorisé')
  if (!(await checkRateLimit(`btp_seguros_get_${user.id}`, 60, 60_000))) return rateLimitResponse()

  try {
    const acces = await lireAcces(user)
    if (acces instanceof NextResponse) return acces
    const aujourdhui = aujourdhuiDans(request.nextUrl.searchParams.get('fuseau'))
    let seguros: SeguroEcran[]
    try {
      seguros = await lireSeguros(acces.societeId)
    } catch (err) {
      if (err instanceof MigrationRequise) {
        const vide: ContexteSeguros = { disponible: false, gestion: acces.gestion, aujourdhui, viaturas: [], seguros: [] }
        return NextResponse.json(vide, { headers: SANS_CACHE })
      }
      throw err
    }
    const citees = seguros.flatMap(s => (s.viaturaId ? [s.viaturaId] : []))
    const corps: ContexteSeguros = {
      disponible: true, gestion: acces.gestion, aujourdhui, viaturas: await lireViaturas(acces.societeId, citees), seguros,
    }
    return NextResponse.json(corps, { headers: SANS_CACHE })
  } catch (err) {
    logger.error('[btp/seguros] GET', { error: err instanceof Error ? err.message : err })
    return refus(500, 'Erreur serveur')
  }
}

// ── Écritures ──────────────────────────────────────────────────────────────────

/** Assurance de la société (ligne complète), ou null. */
async function seguroDeLaSociete(societeId: string, id: string): Promise<Ligne | null> {
  const { data, error } = await supabaseAdmin.from('seguros_btp').select('*').eq('id', id).eq('owner_id', societeId).maybeSingle()
  if (error) throw echec(error, 'lecture de l’assurance')
  return (data as Ligne | null) ?? null
}

/**
 * La viatura choisie est-elle un véhicule de la société, encore au répertoire ? Une viatura retirée depuis reste
 * acceptée si l'assurance la citait déjà (sinon l'assurance ne s'enregistrerait plus du tout).
 */
async function refusDeLaViatura(societeId: string, seguro: SeguroSaisi, actuel: Ligne | null): Promise<string | null> {
  if (seguro.categorie !== 'vehicule' || seguro.viaturaId === null) return null
  if (actuel?.viatura_id === seguro.viaturaId) return null
  const { data, error } = await supabaseAdmin.from('outillage_btp').select('id, type, retire_le')
    .eq('id', seguro.viaturaId).eq('owner_id', societeId).maybeSingle()
  if (error && TABLE_ABSENTE.has(String(error.code))) return 'viatura_inconnue'
  if (error) throw new Error(`lecture de la viatura : ${error.message}`)
  const ligne = data as Ligne | null
  return ligne && ligne.type === 'vehicule' && ligne.retire_le == null ? null : 'viatura_inconnue'
}

async function compterSeguros(societeId: string): Promise<number> {
  const { data, error } = await supabaseAdmin.from('seguros_btp').select('id').eq('owner_id', societeId).limit(LIMITES_SEGURO.parSociete)
  if (error) throw echec(error, 'comptage des assurances')
  return (data ?? []).length
}

async function enregistrer(acces: Acces, seguro: SeguroSaisi, id: string | null): Promise<NextResponse> {
  const actuel = id === null ? null : await seguroDeLaSociete(acces.societeId, id)
  if (id !== null && !actuel) return refus(404, 'seguro_introuvable')
  if (id === null && (await compterSeguros(acces.societeId)) >= LIMITES_SEGURO.parSociete) return refus(422, 'trop_de_seguros')
  const motif = await refusDeLaViatura(acces.societeId, seguro, actuel)
  if (motif) return refus(422, motif)

  const colonnes = colonnesDuSeguro(seguro)
  const requete = id === null
    ? supabaseAdmin.from('seguros_btp').insert({ owner_id: acces.societeId, ...colonnes })
    : supabaseAdmin.from('seguros_btp').update({ ...colonnes, updated_at: new Date().toISOString() }).eq('id', id).eq('owner_id', acces.societeId)
  const { data, error } = await requete.select('*')
  if (error) throw echec(error, 'enregistrement de l’assurance')
  const ligne = ((data ?? []) as Ligne[])[0]
  if (!ligne) return refus(404, 'seguro_introuvable')
  return NextResponse.json({ seguro: seguroPourEcran(ligne) }, { status: id === null ? 201 : 200 })
}

/**
 * « Renovar » : l'échéance passe à la date donnée, qui doit être après l'actuelle ; la période qui s'ouvre commence à
 * l'ancienne échéance (date de début). La prime change seulement si elle est donnée.
 */
async function renouveler(acces: Acces, id: string, saisie: RenouvellementSaisi): Promise<NextResponse> {
  const actuel = await seguroDeLaSociete(acces.societeId, id)
  if (!actuel) return refus(404, 'seguro_introuvable')
  const avant = seguroPourEcran(actuel)
  if (!avant) return refus(404, 'seguro_introuvable')
  if (saisie.echeance <= avant.echeance) return refus(422, 'echeance_non_repoussee')
  const maintenant = new Date().toISOString()
  const { data, error } = await supabaseAdmin.from('seguros_btp').update({
    date_debut: avant.echeance,
    echeance: saisie.echeance,
    ...(saisie.prime === undefined ? {} : { prime: saisie.prime }),
    renouvele_le: maintenant,
    updated_at: maintenant,
  }).eq('id', id).eq('owner_id', acces.societeId).select('*')
  if (error) throw echec(error, 'renouvellement de l’assurance')
  const ligne = ((data ?? []) as Ligne[])[0]
  if (!ligne) return refus(404, 'seguro_introuvable')
  return NextResponse.json({ seguro: seguroPourEcran(ligne) })
}

async function supprimer(acces: Acces, id: string): Promise<NextResponse> {
  const { data, error } = await supabaseAdmin.from('seguros_btp').delete().eq('id', id).eq('owner_id', acces.societeId).select('id')
  if (error) throw echec(error, 'suppression de l’assurance')
  if ((data ?? []).length === 0) return refus(404, 'seguro_introuvable')
  return NextResponse.json({ supprime: id })
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'Non autorisé')
  if (!(await checkRateLimit(`btp_seguros_post_${user.id}`, 30, 60_000))) return rateLimitResponse()

  let brut: unknown
  try { brut = await request.json() } catch {
    return refus(400, 'Corps invalide')
  }
  const lu = corpsSchema.safeParse(brut)
  if (!lu.success) return refus(400, 'Données invalides')
  const corps = lu.data

  try {
    const acces = await lireAcces(user)
    if (acces instanceof NextResponse) return acces
    if (!acces.gestion) return refus(403, 'reserve_a_la_gestion')
    switch (corps.action) {
      case 'creer': return await enregistrer(acces, corps.seguro, null)
      case 'modifier': return await enregistrer(acces, corps.seguro, corps.id)
      case 'renouveler': return await renouveler(acces, corps.id, corps)
      default: return await supprimer(acces, corps.id)
    }
  } catch (err) {
    if (err instanceof MigrationRequise) return refus(409, 'migration_requise')
    logger.error('[btp/seguros] POST', { action: corps.action, error: err instanceof Error ? err.message : err })
    return refus(500, 'Erreur serveur')
  }
}

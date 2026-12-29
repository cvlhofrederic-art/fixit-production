// Documents d'une obra pour l'équipe et fiche Obra de l'appli Vitfix Equipa (18/12/2026 ; lib/btp/documents-obra.ts).
// Module serveur : client service role, jamais importé par un composant.
//
//   gestion : compte de la société qui modifie les obras (écriture sur chantiers_btp, peutEcrireTable) : le compte de
//             la société, le co-gérant, ou l'employé à qui le gérant a ouvert Obras en « Complet ». Il dépose, lit et
//             retire les documents de toute obra de la société, depuis l'écran Obras du site.
//   salarié : compte relié à une fiche employé de la société, avec la règle du pointage (lireContexteDuCompte,
//             membreDuCompte) : il ne lit que les documents des obras « En cours » qui lui sont affectées ce jour-là,
//             dans le fuseau de son téléphone (chantiersAffectes) ; ce sont celles que l'onglet Obras de l'appli
//             montre. Les droits par module du site ne jouent pas ici : ils règlent le tableau de bord, pas l'appli.
// Tout autre cas : 403, 404 ou 409, sans dire si un document existe. Droits illisibles (panne) : 503 « réessayez ».
// Chaque réponse, refus compris, porte son code dans `error` et n'est jamais mise en cache.

import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getUserRole } from '@/lib/auth-helpers'
import { logger } from '@/lib/logger'
import { lirePerimetreBtp, peutEcrireTable } from '@/lib/btp/perimetre-compte'
import { ENTETES_PERIMETRE_ILLISIBLE, PerimetreIllisible, refusDuPerimetre } from '@/lib/btp/titulaire-documents'
import { chantiersAffectes, fuseauValide, heureLocale, type ChantierBtp, type MembreBtp } from '@/lib/btp/pointage-regles'
import { TABLE_ABSENTE } from '@/lib/btp/pointage-serveur'
import { lireContexteDuCompte, type ContexteDuCompte } from '@/lib/btp/contexte-compte-serveur'
import { TABLE_DOCUMENTS_OBRA, type LigneDocumentObra } from '@/lib/btp/documents-obra'

export const SANS_CACHE = { 'Cache-Control': 'private, no-store' } as const

export const refus = (status: number, error: string, entetes: Record<string, string> = {}): NextResponse =>
  NextResponse.json({ error }, { status, headers: { ...SANS_CACHE, ...entetes } })

/** Débit dépassé : 429 avec un code stable (l'appli décide sur le statut, le site traduit le code). */
export const tropDeDemandes = (): NextResponse => refus(429, 'trop_de_demandes', { 'Retry-After': '60' })

/** Fiche employé du compte momentanément illisible (panne) : 503, à réessayer, comme le pointage. */
const refusPerimetreIllisible = (): NextResponse => refus(503, 'perimetre_illisible', ENTETES_PERIMETRE_ILLISIBLE)

/** Société du compte et droit de gérer ses obras, ou le refus du périmètre (panne, société non résolue). */
async function gestionDuCompte(user: User): Promise<{ societeId: string; gestion: boolean } | NextResponse> {
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
  const refusPerimetre = refusDuPerimetre(user, perimetre)
  if (refusPerimetre) return refus(refusPerimetre.status, refusPerimetre.code, refusPerimetre.status === 503 ? ENTETES_PERIMETRE_ILLISIBLE : {})
  return { societeId: perimetre.societeId, gestion: peutEcrireTable(perimetre, 'chantiers_btp') }
}

/** Compte qui gère les documents d'obra de sa société (écran Obras), ou la réponse de refus. */
export async function lireGestionObras(user: User): Promise<{ societeId: string } | NextResponse> {
  if (getUserRole(user) !== 'pro_societe') return refus(403, 'reserve_btp')
  const droits = await gestionDuCompte(user)
  if (droits instanceof NextResponse) return droits
  return droits.gestion ? { societeId: droits.societeId } : refus(403, 'acces_refuse')
}

/** Contexte du compte (règle du pointage), ou la réponse de refus : 503 en cas de panne, 403 hors société BTP. */
async function contexteDuCompte(user: User): Promise<ContexteDuCompte | NextResponse> {
  let ctx: ContexteDuCompte | null
  try {
    ctx = await lireContexteDuCompte(user)
  } catch (err) {
    if (err instanceof PerimetreIllisible) return refusPerimetreIllisible()
    throw err
  }
  return ctx ?? refus(403, 'reserve_btp')
}

/** Obras « En cours » affectées à la fiche ce jour-là, dans le fuseau du téléphone : celles de l'onglet Obras de l'appli. */
function obrasDuJour(ctx: ContexteDuCompte, membre: MembreBtp, fuseau: unknown): { jour: string; obras: ChantierBtp[] } {
  const jour = heureLocale(Date.now(), fuseauValide(fuseau)).date
  return { jour, obras: chantiersAffectes(membre, ctx.chantiersEnCours, ctx.equipes, jour) }
}

export interface ObrasDuSalarie {
  ctx: ContexteDuCompte
  membre: MembreBtp
  /** Jour local du téléphone (« AAAA-MM-JJ »). */
  jour: string
  /** Obras « En cours » affectées au salarié ce jour-là : celles de l'onglet Obras de l'appli. */
  obras: ChantierBtp[]
}

/** Fiche employé du compte et ses obras du jour (règle du pointage), ou la réponse de refus. */
export async function obrasDuSalarie(user: User, fuseau: unknown): Promise<ObrasDuSalarie | NextResponse> {
  const ctx = await contexteDuCompte(user)
  if (ctx instanceof NextResponse) return ctx
  if (ctx.resolution.statut !== 'relie') return refus(409, ctx.resolution.statut === 'ambigu' ? 'fiche_ambigue' : 'fiche_absente')
  const membre = ctx.resolution.membre
  return { ctx, membre, ...obrasDuJour(ctx, membre, fuseau) }
}

/**
 * Document d'obra que le compte peut ouvrir, ou la réponse de refus. Le document est lu dans la société du compte. Le
 * salarié d'abord : document d'une obra qui lui est affectée ce jour-là, sans lire les droits par module du site (une
 * panne de ces droits ne lui ferme pas un document que sa fiche Obra montre) ; sinon la gestion de la société du
 * document. Hors de ces cas : 404, sans dire s'il existe.
 */
export async function documentOuvrable(user: User, fuseau: unknown, id: string): Promise<LigneDocumentObra | NextResponse> {
  const ctx = await contexteDuCompte(user)
  if (ctx instanceof NextResponse) return ctx
  const document = await lireDocumentObra(ctx.societeId, id)
  if (document === 'table_absente') return refus(503, 'migration_requise')
  if (!document) return refus(404, 'introuvable')
  if (ctx.resolution.statut === 'relie' && obrasDuJour(ctx, ctx.resolution.membre, fuseau).obras.some(o => o.id === document.chantier_id)) {
    return document
  }
  if (getUserRole(user) === 'pro_societe') {
    const droits = await gestionDuCompte(user)
    if (droits instanceof NextResponse) return droits
    if (droits.gestion && droits.societeId === document.owner_id) return document
  }
  return refus(404, 'introuvable')
}

/** Documents d'une obra de la société, du plus récent au plus ancien ; null si la table n'existe pas encore. */
export async function lireDocumentsDeLObra(societeId: string, chantierId: string): Promise<LigneDocumentObra[] | null> {
  const { data, error } = await supabaseAdmin
    .from(TABLE_DOCUMENTS_OBRA).select('*').eq('owner_id', societeId).eq('chantier_id', chantierId)
    .order('created_at', { ascending: false }).limit(200)
  if (error) {
    if (TABLE_ABSENTE.has(String(error.code))) return null
    throw new Error(`documents d'obra illisibles : ${error.message}`)
  }
  return (data ?? []) as LigneDocumentObra[]
}

/** Un document d'obra de la société, ou null ; 'table_absente' si la migration n'est pas appliquée. */
export async function lireDocumentObra(societeId: string, id: string): Promise<LigneDocumentObra | null | 'table_absente'> {
  const { data, error } = await supabaseAdmin
    .from(TABLE_DOCUMENTS_OBRA).select('*').eq('owner_id', societeId).eq('id', id).maybeSingle()
  if (error) {
    if (TABLE_ABSENTE.has(String(error.code))) return 'table_absente'
    throw new Error(`document d'obra illisible : ${error.message}`)
  }
  return (data as LigneDocumentObra | null) ?? null
}

/** Journalise une erreur serveur sans détail personnel et rend la réponse générique. */
export function erreurServeur(contexte: string, err: unknown): NextResponse {
  logger.error(`[btp/documents-obra] ${contexte}`, { error: err instanceof Error ? err.message : String(err) })
  return refus(500, 'erreur_serveur')
}

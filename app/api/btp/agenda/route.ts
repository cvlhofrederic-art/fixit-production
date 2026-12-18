import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import {
  COULEURS_AGENDA,
  LIMITES_AGENDA,
  STATUTS_EVENEMENT,
  agendaPourEcran,
  agendaSchema,
  colonnesEvenement,
  dateValide,
  evenementPourEcran,
  evenementSchema,
  joursEntre,
  type EvenementSaisi,
  type StatutEvenement,
} from '@/lib/btp/agenda-regles'
import {
  AgendaIndisponible,
  echecAgenda,
  lireAccesAgenda,
  lireAgendas,
  lireContexteAgenda,
  type AccesAgenda,
  type RefusAgenda,
} from '@/lib/btp/agenda-serveur'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/agenda — agendas d'une société BTP et leurs réunions et rendez-vous (29/11/2026).
//
// Droits : module `calendar` (lib/permissions.ts). READ : lire. FULL (gérant, co-gérant, secrétaire, ou tout compte à
// qui le gérant l'a ouvert) : créer, modifier, supprimer. NONE (par défaut les salariés de terrain et le comptable) :
// 403. Les débuts et fins de chantier ne sont rendus qu'avec `chantiers` en FULL (ils portent le client).
//
// GET  ?du=AAAA-MM-JJ&au=AAAA-MM-JJ : ContexteAgenda (lib/btp/agenda-regles.ts). Aucune écriture.
// POST { action: 'creer_agenda', agenda } · { action: 'modifier_agenda', id, agenda } · { action: 'retirer_agenda', id }
//      { action: 'creer', evenement, isPt? } · { action: 'modifier', id, evenement } · { action: 'statut', id, statut }
//      { action: 'supprimer', id }
//
// Toujours la société résolue côté serveur (lirePerimetreBtp). Un agenda retiré garde sa ligne (archive_le) et ses
// événements, qui ne sont plus montrés. Tables de la migration 20261129 ; sans elle, GET rend `disponible: false` et
// toute écriture 409 migration_requise.
// ═══════════════════════════════════════════════════════════════════════════════

const refus = (status: number, error: string, enTetes?: Record<string, string>) =>
  NextResponse.json({ error }, { status, headers: enTetes })
const SANS_CACHE = { 'Cache-Control': 'private, no-store' }

const corpsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('creer_agenda'), agenda: agendaSchema }),
  z.object({ action: z.literal('modifier_agenda'), id: z.string().uuid(), agenda: agendaSchema }),
  z.object({ action: z.literal('retirer_agenda'), id: z.string().uuid() }),
  z.object({ action: z.literal('creer'), evenement: evenementSchema, isPt: z.boolean().optional() }),
  z.object({ action: z.literal('modifier'), id: z.string().uuid(), evenement: evenementSchema }),
  z.object({ action: z.literal('statut'), id: z.string().uuid(), statut: z.enum(STATUTS_EVENEMENT) }),
  z.object({ action: z.literal('supprimer'), id: z.string().uuid() }),
])

function reponseRefus(r: RefusAgenda): NextResponse {
  if (r.refus === 'equipe_illisible') return refus(503, 'equipe_illisible', { 'Retry-After': '5' })
  return refus(403, r.refus)
}

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'Non autorisé')
  if (!(await checkRateLimit(`btp_agenda_get_${user.id}`, 60, 60_000))) return rateLimitResponse()

  const params = new URL(request.url).searchParams
  const du = params.get('du') ?? ''
  const au = params.get('au') ?? ''
  if (!dateValide(du) || !dateValide(au) || au < du || joursEntre(du, au) > LIMITES_AGENDA.joursLus) {
    return refus(400, 'periode_invalide')
  }

  try {
    const acces = await lireAccesAgenda(user)
    if ('refus' in acces) return reponseRefus(acces)
    return NextResponse.json(await lireContexteAgenda(acces, du, au), { headers: SANS_CACHE })
  } catch (err) {
    logger.error('[btp/agenda] GET', { error: err instanceof Error ? err.message : err })
    return refus(500, 'Erreur serveur')
  }
}

/** Le chantier désigné appartient-il à la société ? */
async function chantierDeLaSociete(societeId: string, chantierId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('chantiers_btp').select('id').eq('id', chantierId).eq('owner_id', societeId).maybeSingle()
  if (error) throw new Error(`lecture du chantier : ${error.message}`)
  return data !== null
}

/** L'employé désigné est-il une fiche employé de la société ? */
async function membreDeLaSociete(societeId: string, membreId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('membres_btp').select('id').eq('id', membreId).eq('owner_id', societeId).maybeSingle()
  if (error) throw new Error(`lecture de l’employé : ${error.message}`)
  return data !== null
}

/** Agenda actif de la société, ou null. */
async function agendaActif(societeId: string, agendaId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('agendas_btp').select('id').eq('id', agendaId).eq('owner_id', societeId)
    .is('archive_le', null).maybeSingle()
  if (error) throw echecAgenda(error, 'lecture de l’agenda')
  return data !== null
}

/** Premier agenda de la société ; créé (« Agenda de la société ») s'il n'y en a aucun. */
async function agendaParDefaut(societeId: string, isPt: boolean): Promise<string> {
  const existants = await lireAgendas(societeId)
  if (existants[0]) return existants[0].id
  const { data, error } = await supabaseAdmin.from('agendas_btp').insert({
    owner_id: societeId, nom: isPt ? 'Agenda da empresa' : 'Agenda de la société', couleur: COULEURS_AGENDA[0], position: 0,
  }).select('*')
  if (error) throw echecAgenda(error, 'création de l’agenda par défaut')
  const cree = agendaPourEcran(((data ?? []) as Record<string, unknown>[])[0] ?? {})
  if (!cree) throw new Error('création de l’agenda par défaut : réponse vide')
  return cree.id
}

async function enregistrerAgenda(acces: AccesAgenda, agenda: z.infer<typeof agendaSchema>, id: string | null): Promise<NextResponse> {
  if (agenda.membreId && !(await membreDeLaSociete(acces.societeId, agenda.membreId))) return refus(422, 'employe_inconnu')
  const colonnes = { nom: agenda.nom, couleur: agenda.couleur, membre_id: agenda.membreId }
  let requete
  if (id === null) {
    const existants = await lireAgendas(acces.societeId)
    if (existants.length >= LIMITES_AGENDA.agendas) return refus(422, 'trop_d_agendas')
    const position = existants.reduce((max, a) => Math.max(max, a.position + 1), 0)
    requete = supabaseAdmin.from('agendas_btp').insert({ owner_id: acces.societeId, ...colonnes, position: Math.min(position, 999) })
  } else {
    requete = supabaseAdmin.from('agendas_btp').update({ ...colonnes, updated_at: new Date().toISOString() })
      .eq('id', id).eq('owner_id', acces.societeId).is('archive_le', null)
  }
  const { data, error } = await requete.select('*')
  if (error) throw echecAgenda(error, 'enregistrement de l’agenda')
  const ligne = ((data ?? []) as Record<string, unknown>[])[0]
  if (!ligne) return refus(404, 'agenda_introuvable')
  return NextResponse.json({ agenda: agendaPourEcran(ligne) }, { status: id === null ? 201 : 200 })
}

async function retirerAgenda(acces: AccesAgenda, id: string): Promise<NextResponse> {
  const maintenant = new Date().toISOString()
  const { data, error } = await supabaseAdmin.from('agendas_btp').update({ archive_le: maintenant, updated_at: maintenant })
    .eq('id', id).eq('owner_id', acces.societeId).is('archive_le', null).select('id')
  if (error) throw echecAgenda(error, 'retrait de l’agenda')
  if ((data ?? []).length === 0) return refus(404, 'agenda_introuvable')
  return NextResponse.json({ retire: id })
}

async function enregistrerEvenement(acces: AccesAgenda, e: EvenementSaisi, id: string | null, isPt: boolean): Promise<NextResponse> {
  if (e.chantierId && !(await chantierDeLaSociete(acces.societeId, e.chantierId))) return refus(422, 'chantier_inconnu')
  let agendaId = e.agendaId
  if (agendaId === null) {
    // Modifier sans agenda : refusé (l'écran envoie toujours celui de l'événement).
    if (id !== null) return refus(422, 'agenda_requis')
    agendaId = await agendaParDefaut(acces.societeId, isPt)
  } else if (!(await agendaActif(acces.societeId, agendaId))) {
    return refus(422, 'agenda_inconnu')
  }
  const colonnes = { ...colonnesEvenement(e), agenda_id: agendaId }
  let requete
  if (id === null) {
    requete = supabaseAdmin.from('evenements_agenda_btp').insert({ owner_id: acces.societeId, cree_par: acces.user.id, ...colonnes })
  } else {
    requete = supabaseAdmin.from('evenements_agenda_btp').update({ ...colonnes, updated_at: new Date().toISOString() })
      .eq('id', id).eq('owner_id', acces.societeId)
  }
  const { data, error } = await requete.select('*')
  if (error) throw echecAgenda(error, 'enregistrement de l’événement')
  const ligne = ((data ?? []) as Record<string, unknown>[])[0]
  if (!ligne) return refus(404, 'evenement_introuvable')
  return NextResponse.json({ evenement: evenementPourEcran(ligne) }, { status: id === null ? 201 : 200 })
}

async function changerStatut(acces: AccesAgenda, id: string, statut: StatutEvenement): Promise<NextResponse> {
  const { data, error } = await supabaseAdmin.from('evenements_agenda_btp')
    .update({ statut, updated_at: new Date().toISOString() })
    .eq('id', id).eq('owner_id', acces.societeId).select('*')
  if (error) throw echecAgenda(error, 'changement de statut')
  const ligne = ((data ?? []) as Record<string, unknown>[])[0]
  if (!ligne) return refus(404, 'evenement_introuvable')
  return NextResponse.json({ evenement: evenementPourEcran(ligne) })
}

async function supprimerEvenement(acces: AccesAgenda, id: string): Promise<NextResponse> {
  const { data, error } = await supabaseAdmin.from('evenements_agenda_btp').delete()
    .eq('id', id).eq('owner_id', acces.societeId).select('id')
  if (error) throw echecAgenda(error, 'suppression de l’événement')
  if ((data ?? []).length === 0) return refus(404, 'evenement_introuvable')
  return NextResponse.json({ supprime: id })
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'Non autorisé')
  if (!(await checkRateLimit(`btp_agenda_post_${user.id}`, 40, 60_000))) return rateLimitResponse()

  let brut: unknown
  try { brut = await request.json() } catch {
    return refus(400, 'Corps invalide')
  }
  const lu = corpsSchema.safeParse(brut)
  if (!lu.success) return refus(400, 'Données invalides')
  const corps = lu.data

  try {
    const acces = await lireAccesAgenda(user)
    if ('refus' in acces) return reponseRefus(acces)
    if (!acces.ecriture) return refus(403, 'lecture_seule')
    switch (corps.action) {
      case 'creer_agenda': return await enregistrerAgenda(acces, corps.agenda, null)
      case 'modifier_agenda': return await enregistrerAgenda(acces, corps.agenda, corps.id)
      case 'retirer_agenda': return await retirerAgenda(acces, corps.id)
      case 'creer': return await enregistrerEvenement(acces, corps.evenement, null, corps.isPt === true)
      case 'modifier': return await enregistrerEvenement(acces, corps.evenement, corps.id, false)
      case 'statut': return await changerStatut(acces, corps.id, corps.statut)
      case 'supprimer': return await supprimerEvenement(acces, corps.id)
    }
  } catch (err) {
    if (err instanceof AgendaIndisponible) return refus(409, 'migration_requise')
    logger.error('[btp/agenda] POST', { action: corps.action, error: err instanceof Error ? err.message : err })
    return refus(500, 'Erreur serveur')
  }
}

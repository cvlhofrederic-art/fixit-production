/**
 * Agendas BTP (29/11/2026) — lectures en base, côté serveur (service role) : la route /api/btp/agenda et Fixy
 * (/api/fixy-ai) lisent par ici. La société est toujours celle résolue par lirePerimetreBtp, jamais une société
 * désignée par l'écran. Tables de la migration 20261129 ; sans elle, `disponible: false` (les débuts et fins de
 * chantier restent lus : ils viennent de chantiers_btp).
 */

import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getUserRole } from '@/lib/auth-helpers'
import { lirePerimetreBtp, niveauSur, type PerimetreBtp } from '@/lib/btp/perimetre-compte'
import { TABLE_ABSENTE } from '@/lib/btp/pointage-serveur'
import {
  LIMITES_AGENDA,
  agendaPourEcran,
  ajouterJours,
  elementsDuJour,
  evenementPourEcran,
  jalonPourEcran,
  lignesDuJour,
  type AgendaEcran,
  type ContexteAgenda,
  type EvenementEcran,
  type JalonChantier,
  type ReservationAgenda,
} from '@/lib/btp/agenda-regles'

type Ligne = Record<string, unknown>

/** Plafond des chantiers lus pour les débuts, fins et le chronogramme. */
const MAX_CHANTIERS = 500

/** Migration 20261129 non appliquée (table absente). */
export class AgendaIndisponible extends Error {}

export function echecAgenda(error: { code?: unknown; message?: string }, quoi: string): Error {
  if (TABLE_ABSENTE.has(String(error.code))) return new AgendaIndisponible(quoi)
  return new Error(`${quoi} : ${error.message ?? 'erreur inconnue'}`)
}

export interface AccesAgenda {
  user: User
  perimetre: PerimetreBtp
  societeId: string
  /** Module `calendar` en FULL : créer, modifier, supprimer. READ : lire seulement. */
  ecriture: boolean
  /** Module `chantiers` en FULL : tous les chantiers de la société, avec leur client. Sinon : aucun. */
  chantiers: boolean
}

export type RefusAgenda = { refus: 'reserve_btp' | 'acces_refuse' | 'equipe_illisible' }

/**
 * Société et droits du compte sur l'agenda ; un refus si l'agenda lui est fermé. `perimetreLu` : le périmètre que
 * l'appelant a déjà lu pour ce compte (pas de seconde lecture).
 */
export async function lireAccesAgenda(user: User, perimetreLu?: PerimetreBtp): Promise<AccesAgenda | RefusAgenda> {
  const role = getUserRole(user)
  if (role !== 'pro_societe' && role !== 'super_admin') return { refus: 'reserve_btp' }
  const perimetre = perimetreLu ?? await lirePerimetreBtp(user, supabaseAdmin)
  // Ligne d'équipe illisible (panne) : à réessayer, ce n'est pas un refus.
  if (perimetre.illisible) return { refus: 'equipe_illisible' }
  const niveau = niveauSur(perimetre, 'calendar')
  if (niveau === 'NONE') return { refus: 'acces_refuse' }
  return {
    user,
    perimetre,
    societeId: perimetre.societeId,
    ecriture: niveau === 'FULL',
    chantiers: niveauSur(perimetre, 'chantiers') === 'FULL',
  }
}

export async function lireAgendas(societeId: string): Promise<AgendaEcran[]> {
  const { data, error } = await supabaseAdmin.from('agendas_btp').select('*').eq('owner_id', societeId)
    .is('archive_le', null).order('position', { ascending: true }).order('created_at', { ascending: true })
    .limit(LIMITES_AGENDA.agendas)
  if (error) throw echecAgenda(error, 'lecture des agendas')
  return ((data ?? []) as Ligne[]).map(agendaPourEcran).filter((a): a is AgendaEcran => a !== null)
}

/** Événements des agendas donnés entre deux dates incluses. */
export async function lireEvenements(societeId: string, agendaIds: readonly string[], du: string, au: string): Promise<EvenementEcran[]> {
  if (agendaIds.length === 0) return []
  const { data, error } = await supabaseAdmin.from('evenements_agenda_btp').select('*').eq('owner_id', societeId)
    .in('agenda_id', [...agendaIds]).gte('date', du).lte('date', au)
    .order('date', { ascending: true }).order('heure_debut', { ascending: true })
    .limit(LIMITES_AGENDA.evenementsLus)
  if (error) throw echecAgenda(error, 'lecture des événements')
  return ((data ?? []) as Ligne[]).map(evenementPourEcran).filter((e): e is EvenementEcran => e !== null)
}

/**
 * Débuts et fins des chantiers de la société (tous statuts : l'écran et Fixy écartent les annulés, le chronogramme les
 * terminés). Toutes les colonnes : le schéma réel peut différer des migrations, et une colonne nommée absente ferait
 * échouer toute la lecture.
 */
export async function lireJalonsChantiers(societeId: string): Promise<JalonChantier[]> {
  const { data, error } = await supabaseAdmin.from('chantiers_btp').select('*').eq('owner_id', societeId)
    .order('created_at', { ascending: false }).limit(MAX_CHANTIERS)
  if (error) throw new Error(`lecture des chantiers : ${error.message}`)
  return ((data ?? []) as Ligne[]).map(l => jalonPourEcran(l, true)).filter((j): j is JalonChantier => j !== null)
}

/** Ce que l'écran Agenda reçoit, entre deux dates incluses. */
export async function lireContexteAgenda(acces: AccesAgenda, du: string, au: string): Promise<ContexteAgenda> {
  const chantiers = acces.chantiers ? await lireJalonsChantiers(acces.societeId) : []
  try {
    const agendas = await lireAgendas(acces.societeId)
    const evenements = await lireEvenements(acces.societeId, agendas.map(a => a.id), du, au)
    return { disponible: true, ecriture: acces.ecriture, agendas, evenements, chantiers }
  } catch (err) {
    if (err instanceof AgendaIndisponible) return { disponible: false, ecriture: false, agendas: [], evenements: [], chantiers }
    throw err
  }
}

/**
 * Fiche (profiles_artisan) de la société : les réservations clients y sont rattachées par artisan_id. Si le compte en a
 * plusieurs (user_id n'est pas unique), toujours la même d'une lecture à l'autre (tri par id, colonne toujours présente).
 */
async function ficheDeLaSociete(societeId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from('profiles_artisan').select('id').eq('user_id', societeId)
    .order('id', { ascending: true }).limit(1)
  if (error) throw new Error(`lecture de la fiche : ${error.message}`)
  const id = (data as Ligne[] | null)?.[0]?.id
  return typeof id === 'string' ? id : null
}

/**
 * Réservations clients de la fiche entre deux dates. Toutes les colonnes, comme le tableau de bord
 * (lib/bookings-fetch.ts) : une colonne nommée absente du schéma réel ferait échouer la lecture ; une réservation
 * retirée (deleted_at, si la colonne existe) est écartée après lecture.
 */
async function lireReservations(ficheId: string, du: string, au: string): Promise<ReservationAgenda[]> {
  const { data, error } = await supabaseAdmin.from('bookings').select('*, services(name)')
    .eq('artisan_id', ficheId).gte('booking_date', du).lte('booking_date', au)
    .order('booking_date', { ascending: true }).limit(200)
  if (error) throw new Error(`lecture des réservations : ${error.message}`)
  return ((data ?? []) as Ligne[]).filter(r => !r.deleted_at) as unknown as ReservationAgenda[]
}

/**
 * Section « AGENDA » du prompt de Fixy pour un compte de société BTP : aujourd'hui, demain et les cinq jours suivants,
 * une ligne par élément qui dit ce que c'est (lignesDuJour). Null hors BTP, sans accès à l'agenda ou si la lecture
 * échoue (Fixy répond alors avec ce qu'il a, sans cette section, plutôt que pas du tout).
 * `aujourdhui` : date du jour de l'utilisateur (« AAAA-MM-JJ »), envoyée par son navigateur. `ficheVerifiee` : la fiche
 * dont l'appelant a vérifié qu'elle appartient au compte (/api/fixy-ai) ; sinon, la première fiche du compte (tri par id).
 */
export async function agendaPourFixy(
  user: User, aujourdhui: string, isPt: boolean, perimetreLu?: PerimetreBtp, ficheVerifiee?: string,
): Promise<string | null> {
  const acces = await lireAccesAgenda(user, perimetreLu)
  if ('refus' in acces) return null
  const au = ajouterJours(aujourdhui, 6)
  const [contexte, fiche] = await Promise.all([
    lireContexteAgenda(acces, aujourdhui, au),
    ficheVerifiee ? Promise.resolve(ficheVerifiee) : ficheDeLaSociete(acces.societeId),
  ])
  const reservations = fiche ? await lireReservations(fiche, aujourdhui, au) : []
  const jours: string[] = []
  for (let i = 0; i < 7; i++) {
    const date = ajouterJours(aujourdhui, i)
    const lignes = lignesDuJour(elementsDuJour(date, { ...contexte, reservations }), isPt)
    const titre = i === 0 ? (isPt ? 'HOJE' : 'AUJOURD’HUI') : i === 1 ? (isPt ? 'AMANHÃ' : 'DEMAIN') : null
    jours.push(`${titre ? `${titre} ` : ''}(${date}) :\n${lignes.length > 0 ? lignes.join('\n') : (isPt ? '- nada previsto' : '- rien de prévu')}`)
  }
  if (!contexte.disponible) {
    jours.push(isPt
      ? '(As agendas da empresa ainda não estão ativadas na base de dados: só aparecem as marcações de clientes e as obras.)'
      : '(Les agendas de la société ne sont pas encore activés en base : seules les réservations clients et les chantiers figurent.)')
  }
  return jours.join('\n\n')
}

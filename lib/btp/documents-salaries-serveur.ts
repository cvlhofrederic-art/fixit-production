// Accès d'un compte aux documents des salariés de sa société (lib/btp/documents-salaries.ts). Module serveur : client
// service role, jamais importé par un composant.
//
//   gestion  : Complet (FULL) sur le module Équipes — compte de la société, co-gérant, secrétaire, ou tout employé à qui
//              le gérant l'a ouvert. Il dépose, lit et retire les documents de toute fiche de la société.
//   salarié  : sous-compte rattaché à la société, tout rôle d'équipe sauf co-gérant (comme le compte de la société, le
//              co-gérant gère les documents depuis Équipes et n'a pas d'espace salarié, comme dans le menu). Il ne lit
//              que les documents de SA fiche, reliée à son compte par l'adresse e-mail (membreDuCompte, la règle du
//              pointage), et n'y envoie que des justificatifs. Une fiche inactive ou deux fiches à la même adresse :
//              aucun document de fiche.
//   Documents de l'entreprise (sans fiche) : la gestion les dépose et les retire ; tout salarié de la société les lit,
//              que son compte soit relié à une fiche ou non (ils concernent toute l'entreprise).
// Tout autre compte : 403. Droits illisibles (panne) : 503 « réessayez », jamais « aucun document ».

import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getUserRole } from '@/lib/auth-helpers'
import { logger } from '@/lib/logger'
import { lirePerimetreBtp, niveauSur, type PerimetreBtp } from '@/lib/btp/perimetre-compte'
import { refusDuPerimetre, reponseRefusPerimetre } from '@/lib/btp/titulaire-documents'
import { membreDuCompte, type MembreBtp, type ResolutionMembre } from '@/lib/btp/pointage-regles'
import { TABLE_DOCUMENTS_SALARIES, type LigneDocumentSalarie } from '@/lib/btp/documents-salaries'

/** Table ou seau absents : la migration 20261204 n'est pas appliquée. */
export const TABLE_ABSENTE_CODES: ReadonlySet<string> = new Set(['42P01', 'PGRST205'])

/** Fiche employé, réduite à ce que l'espace salarié et le contrôle d'accès lisent (colonnes relevées en production). */
export interface MembreEspace extends MembreBtp {
  role_perso?: string | null
  type_contrat?: string | null
  heures_hebdo?: number | string | null
}

const texteOuNul = (valeur: unknown): string | null => (typeof valeur === 'string' ? valeur : null)

/**
 * Fiche lue par `select('*')` (le schéma de production n'est pas celui des migrations : une colonne absente ne fait
 * pas tomber l'accès), réduite à la liste blanche de l'espace salarié — jamais un salaire ni un coût horaire.
 */
export function membreEspace(ligne: Record<string, unknown>): MembreEspace {
  const heures = ligne.heures_hebdo
  return {
    id: String(ligne.id),
    prenom: texteOuNul(ligne.prenom),
    nom: texteOuNul(ligne.nom),
    email: texteOuNul(ligne.email),
    actif: typeof ligne.actif === 'boolean' ? ligne.actif : null,
    type_compte: texteOuNul(ligne.type_compte),
    role_perso: texteOuNul(ligne.role_perso),
    type_contrat: texteOuNul(ligne.type_contrat),
    heures_hebdo: typeof heures === 'number' || typeof heures === 'string' ? heures : null,
  }
}

export interface AccesDocuments {
  user: User
  perimetre: PerimetreBtp
  societeId: string
  /** Complet sur Équipes : tous les documents de la société. */
  gestion: boolean
  /** Sous-compte rattaché à la société : son propre espace salarié. */
  salarie: boolean
  membres: MembreEspace[]
  /** Fiche du compte connecté (pour un salarié). */
  resolution: ResolutionMembre
}

export const refus = (status: number, error: string): NextResponse =>
  NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store' } })

/** Société, rôle et fiche du compte ; une réponse de refus s'il n'a rien à voir ici. */
export async function lireAccesDocuments(user: User): Promise<AccesDocuments | NextResponse> {
  if (getUserRole(user) !== 'pro_societe') return refus(403, 'reserve_btp')
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
  const refusPerimetre = refusDuPerimetre(user, perimetre)
  if (refusPerimetre) return reponseRefusPerimetre(refusPerimetre)

  const gestion = niveauSur(perimetre, 'equipes') === 'FULL'
  const salarie = !perimetre.titulaire && perimetre.roleEquipe !== null && perimetre.roleEquipe !== 'GERANT'
    && perimetre.societeId !== user.id
  if (!gestion && !salarie) return refus(403, 'acces_refuse')

  const { data, error } = await supabaseAdmin
    .from('membres_btp').select('*').eq('owner_id', perimetre.societeId).limit(500)
  if (error) throw new Error(`fiches employé illisibles : ${error.message}`)
  const membres = ((data ?? []) as Record<string, unknown>[]).map(membreEspace)
  return {
    user, perimetre, societeId: perimetre.societeId, gestion, salarie, membres,
    resolution: salarie ? membreDuCompte(membres, user.email) : { statut: 'aucun' },
  }
}

/** Fiche du salarié connecté, si son compte est relié à une seule fiche active. */
export function ficheDuSalarie(acces: AccesDocuments): MembreEspace | null {
  return acces.salarie && acces.resolution.statut === 'relie' ? (acces.resolution.membre as MembreEspace) : null
}

/**
 * Le compte peut-il lire les documents de cette fiche ? La gestion : toute fiche de la société ; un salarié : la sienne.
 * membreId null (documents de l'entreprise) : tout compte admis ici (gestion ou salarié de la société).
 */
export function peutLireFiche(acces: AccesDocuments, membreId: string | null): boolean {
  if (membreId === null) return acces.gestion || acces.salarie
  if (acces.gestion) return acces.membres.some(m => m.id === membreId)
  return ficheDuSalarie(acces)?.id === membreId
}

/**
 * Documents d'une fiche (membreId null : documents de l'entreprise), ou null si la table n'existe pas encore (migration
 * non appliquée).
 */
export async function lireDocumentsDeLaFiche(societeId: string, membreId: string | null): Promise<LigneDocumentSalarie[] | null> {
  const requete = supabaseAdmin.from(TABLE_DOCUMENTS_SALARIES).select('*').eq('owner_id', societeId)
  const { data, error } = await (membreId === null ? requete.is('membre_id', null) : requete.eq('membre_id', membreId))
    .order('created_at', { ascending: false }).limit(500)
  if (error) {
    if (TABLE_ABSENTE_CODES.has(String(error.code))) return null
    throw new Error(`documents illisibles : ${error.message}`)
  }
  return (data ?? []) as LigneDocumentSalarie[]
}

/** Un document de la société, ou null. */
export async function lireDocument(societeId: string, id: string): Promise<LigneDocumentSalarie | null | 'table_absente'> {
  const { data, error } = await supabaseAdmin
    .from(TABLE_DOCUMENTS_SALARIES).select('*').eq('owner_id', societeId).eq('id', id).maybeSingle()
  if (error) {
    if (TABLE_ABSENTE_CODES.has(String(error.code))) return 'table_absente'
    throw new Error(`document illisible : ${error.message}`)
  }
  return (data as LigneDocumentSalarie | null) ?? null
}

/**
 * Accusé de lecture : première ouverture, par le salarié lui-même, de documents que son employeur a déposés dans SA fiche
 * (jamais un document de l'entreprise ni un justificatif qu'il a envoyé). Un échec est journalisé, sans bloquer l'ouverture.
 */
export async function noterLecture(societeId: string, membreId: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabaseAdmin
    .from(TABLE_DOCUMENTS_SALARIES).update({ consulte_le: new Date().toISOString() })
    .eq('owner_id', societeId).eq('membre_id', membreId).eq('depose_par_salarie', false).is('consulte_le', null)
    .in('id', [...ids])
  if (error) logger.warn('[btp/documents-salaries] accusé de lecture non enregistré', { error: error.message })
}

/** Journalise une erreur serveur sans détail personnel et rend la réponse générique. */
export function erreurServeur(contexte: string, err: unknown): NextResponse {
  logger.error(`[btp/documents-salaries] ${contexte}`, { error: err instanceof Error ? err.message : String(err) })
  return refus(500, 'erreur_serveur')
}

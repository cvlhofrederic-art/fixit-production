// ── Vitfix Signal, côté serveur — constat amiable dégât des eaux : réglage d'un cabinet (migration 20261207d) ────
//
// Lectures avec la clé service (supabaseAdmin), jamais depuis un composant client :
//   - lireConstatDdePageQr : ce que la page publique du QR code reçoit quand le cabinet a activé la proposition (nom et
//     adresse du cabinet, accord pour le logo), sinon null. Page en portugais : null SANS lecture (la proposition
//     n'existe qu'en français). Ne lève jamais : la proposition ne casse aucune page ;
//   - lireReglageConstatDdeQr : le réglage complet d'un cabinet, pour la route du super admin.
// Migration absente (colonnes inconnues 42703 ou PGRST204) : aucune proposition, repli journalisé une fois par isolat ;
// toute autre erreur est journalisée avec son code seul. Rien n'est écrit par ces lectures, et rien n'est enregistré
// sur l'usage de l'outil (ni affichage, ni clic, ni document créé).

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { TABLE_CABINETS_QR, structureAbsenteQr, type ErreurBase } from '@/lib/vitfixsignal/serveur'
import {
  COLONNES_CONSTAT_DDE_QR, reglageConstatDdeDepuisLigneQr, type ConstatDdePageQr, type ReglageConstatDdeQr,
} from '@/lib/vitfixsignal/constat-dde/reglage'

const CONTEXTE = '[VITFIX SIGNAL]'
export const MIGRATION_CONSTAT_DDE_QR = '20261207d_signalements_qr_constat_dde.sql'

const replisJournalises = new Set<string>()

/** Migration du 07/12/2026 absente : un avertissement par opération et par isolat, le code seul. */
export function journaliserRepliConstatDdeQr(operation: string, erreur: ErreurBase | null | undefined): void {
  if (replisJournalises.has(operation)) return
  replisJournalises.add(operation)
  logger.warn(`${CONTEXTE} migration du 07/12/2026 absente : repli (${operation})`, { migration: MIGRATION_CONSTAT_DDE_QR, code: erreur?.code })
}

/** Tests : chaque cas repart d'un isolat « neuf ». */
export const reinitialiserReplisConstatDdeQr = (): void => replisJournalises.clear()

export type LectureReglageConstatDdeQr =
  | { ok: true; reglage: ReglageConstatDdeQr | null }
  | { ok: false; erreur: ErreurBase }

/** Réglage d'un cabinet ; { ok: true, reglage: null } : cabinet inconnu ; { ok: false } : erreur de la base, rendue. */
export async function lireReglageConstatDdeQr(cabinetId: string): Promise<LectureReglageConstatDdeQr> {
  const { data, error } = await supabaseAdmin.from(TABLE_CABINETS_QR).select(`id, ${COLONNES_CONSTAT_DDE_QR}`).eq('id', cabinetId).maybeSingle()
  if (error) return { ok: false, erreur: error }
  return { ok: true, reglage: data ? reglageConstatDdeDepuisLigneQr(data as Record<string, unknown>) : null }
}

/**
 * Page publique du QR code : la proposition du constat pour ce cabinet, ou null — page qui n'est pas en français (sans
 * lecture), proposition inactive, cabinet sans nom, migration absente (repli journalisé une fois), erreur de la base
 * (code seul) ou exception (nom seul). Ne lève jamais.
 */
export async function lireConstatDdePageQr(cabinet: Readonly<{ id: string; nom: string | null }>, langue: string): Promise<ConstatDdePageQr | null> {
  if (langue !== 'fr') return null
  const operation = 'constat dégât des eaux de la page publique'
  try {
    const lecture = await lireReglageConstatDdeQr(cabinet.id)
    if (!lecture.ok) {
      if (structureAbsenteQr(lecture.erreur)) journaliserRepliConstatDdeQr(operation, lecture.erreur)
      else logger.error(`${CONTEXTE} ${operation} non lu`, { code: lecture.erreur.code })
      return null
    }
    const nom = (cabinet.nom ?? '').trim()
    if (!lecture.reglage?.active || !nom) return null
    return { cabinetNom: nom, cabinetAdresse: lecture.reglage.adresse, logo: lecture.reglage.logo }
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} ${operation} non lu (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return null
  }
}

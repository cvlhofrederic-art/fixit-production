// ── Vitfix Signal, côté serveur — constat amiable dégât des eaux : réglage d'un cabinet (migration 20261207d) ────
//
// Lectures avec la clé service (supabaseAdmin), jamais depuis un composant client :
//   - lireConstatDdePageQr : ce que la page publique du QR code reçoit quand le cabinet a activé la proposition (nom et
//     adresse du cabinet, accord pour le logo, couleurs de l'outil, lien d'invitation), sinon null. Page en portugais : null SANS lecture (la proposition
//     n'existe qu'en français). Ne lève jamais : la proposition ne casse aucune page ;
//   - lireReglageConstatDdeQr : le réglage complet d'un cabinet (route du super admin, dépôt d'un signalement, création
//     d'un lien d'invitation).
// Migration absente (colonnes inconnues 42703 ou PGRST204) : aucune proposition, repli journalisé une fois par isolat ;
// toute autre erreur est journalisée avec son code seul. Rien n'est écrit par ces lectures, et rien n'est enregistré
// sur l'usage de l'outil (ni affichage, ni clic, ni document créé).
// Plan Signal'Eau du 09/12/2026 (tâche 3) : le réglage porte aussi les couleurs de l'outil et le lien d'invitation de
// l'autre partie (migration 20261209). Ces colonnes absentes : réglage relu sans elles (couleurs par défaut, lien
// éteint), repli journalisé une fois, absence retenue dix minutes par isolat. Seule la page publique se sert de cette
// mémoire (aucun essai voué à l'échec à chaque page) : la lecture du super admin, celle qui précède une écriture et celle
// qui fabrique la réponse d'une écriture font toujours l'essai complet, pour ne jamais prendre des couleurs et un lien
// réglés pour absents (correction de la tâche 8 : la fenêtre renverrait couleurs par défaut et lien éteint).

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { TABLE_CABINETS_QR, colonneInconnue, structureAbsenteQr, type ErreurBase } from '@/lib/vitfixsignal/serveur'
import { devisConstatActifQr } from '@/lib/vitfixsignal/variables'
import {
  COLONNES_CONSTAT_DDE_QR, COLONNES_CONTACT_CABINET_QR, COLONNES_SIGNALEAU_QR, contactCabinetDepuisLigneQr, manqueLienConstatQr,
  reglageConstatDdeDepuisLigneQr, type ConstatDdePageQr, type ManqueLienConstatQr, type ReglageConstatDdeQr,
} from '@/lib/vitfixsignal/constat-dde/reglage'

const CONTEXTE = '[VITFIX SIGNAL]'
export const MIGRATION_CONSTAT_DDE_QR = '20261207d_signalements_qr_constat_dde.sql'
/** Migration du 09/12/2026 : couleurs et lien du réglage, table signalements_qr_constat_liens. */
export const MIGRATION_LIENS_CONSTAT_QR = '20261209_signalements_qr_constat_liens.sql'
/**
 * Colonnes du 09/12/2026 connues ABSENTES : retenu par isolat pendant dix minutes (réglage lu sans elles). Le délai
 * passé, l'essai complet reprend : la migration appliquée entre-temps est vue au plus dix minutes plus tard.
 */
export const MEMOIRE_COLONNES_SIGNALEAU_ABSENTES_MS = 10 * 60 * 1000
let colonnesSignalEauAbsentesJusqua = 0

const replisJournalises = new Set<string>()

/** Migration du 07/12/2026 absente : un avertissement par opération et par isolat, le code seul. */
export function journaliserRepliConstatDdeQr(operation: string, erreur: ErreurBase | null | undefined): void {
  if (replisJournalises.has(operation)) return
  replisJournalises.add(operation)
  logger.warn(`${CONTEXTE} migration du 07/12/2026 absente : repli (${operation})`, { migration: MIGRATION_CONSTAT_DDE_QR, code: erreur?.code })
}

/** Migration du 09/12/2026 absente (colonnes du réglage, table des liens) : un avertissement par opération et par isolat. */
export function journaliserRepliSignalEauQr(operation: string, erreur: ErreurBase | null | undefined): void {
  const cle = `signaleau:${operation}`
  if (replisJournalises.has(cle)) return
  replisJournalises.add(cle)
  logger.warn(`${CONTEXTE} migration du 09/12/2026 absente : repli (${operation})`, { migration: MIGRATION_LIENS_CONSTAT_QR, code: erreur?.code })
}

/**
 * Fonction SQL du 09/12/2026 absente (migration 20261209 non appliquée) : inconnue de PostgreSQL (42883, quand le
 * cache de PostgREST la connaît encore) ou de PostgREST (PGRST202), ou toute autre structure absente. Seule copie de la
 * règle : réglage des couleurs et du lien, purge des liens.
 */
export const fonctionSignalEauAbsenteQr = (erreur: ErreurBase | null | undefined): boolean =>
  erreur?.code === '42883' || structureAbsenteQr(erreur)

/** Tests : chaque cas repart d'un isolat « neuf ». */
export const reinitialiserReplisConstatDdeQr = (): void => {
  replisJournalises.clear()
  colonnesSignalEauAbsentesJusqua = 0
}

export type LectureReglageConstatDdeQr =
  | { ok: true; reglage: ReglageConstatDdeQr | null }
  | { ok: false; erreur: ErreurBase }

const lireColonnesCabinet = (cabinetId: string, colonnes: string) =>
  supabaseAdmin.from(TABLE_CABINETS_QR).select(`id, ${colonnes}`).eq('id', cabinetId).maybeSingle()

function lectureReglage({ data, error }: { data: unknown; error: ErreurBase | null }): LectureReglageConstatDdeQr {
  if (error) return { ok: false, erreur: error }
  return { ok: true, reglage: data ? reglageConstatDdeDepuisLigneQr(data as Record<string, unknown>) : null }
}

/**
 * Réglage d'un cabinet ; { ok: true, reglage: null } : cabinet inconnu ; { ok: false } : erreur de la base, rendue.
 * Colonnes du 09/12/2026 absentes (42703 ou PGRST204) : relu sans elles ; si cette seconde lecture réussit, absence
 * journalisée une fois et retenue dix minutes ; sinon son erreur est rendue (migration du 07/12/2026 absente aussi,
 * journalisée par l'appelant comme avant), rien n'est retenu. memoire : absence retenue lue (page publique seulement) ;
 * par défaut, toujours l'essai complet.
 */
export async function lireReglageConstatDdeQr(
  cabinetId: string, options: Readonly<{ memoire?: boolean }> = {},
): Promise<LectureReglageConstatDdeQr> {
  if (options.memoire === true && Date.now() < colonnesSignalEauAbsentesJusqua) {
    return lectureReglage(await lireColonnesCabinet(cabinetId, COLONNES_CONSTAT_DDE_QR))
  }
  const complet = await lireColonnesCabinet(cabinetId, `${COLONNES_CONSTAT_DDE_QR}, ${COLONNES_SIGNALEAU_QR}`)
  if (!complet.error || !colonneInconnue(complet.error)) return lectureReglage(complet)
  const sansSignalEau = await lireColonnesCabinet(cabinetId, COLONNES_CONSTAT_DDE_QR)
  if (!sansSignalEau.error) {
    colonnesSignalEauAbsentesJusqua = Date.now() + MEMOIRE_COLONNES_SIGNALEAU_ABSENTES_MS
    journaliserRepliSignalEauQr('réglage du constat', complet.error)
  }
  return lectureReglage(sansSignalEau)
}

/**
 * Ce qui manque au cabinet pour activer le lien d'invitation : son adresse de contact et sa politique de confidentialité
 * (réglages de diffusion), que la page de la personne invitée lui donne (RGPD, art. 13 ; relecture juridique de la
 * tâche 16). Colonnes absentes (migration de la diffusion non appliquée) : les deux manquent. Cabinet inconnu : rien ne
 * manque ici (l'appelant a déjà rendu 404). Toute autre erreur de la base est rendue.
 */
export async function lireManqueLienConstatDdeQr(
  cabinetId: string,
): Promise<{ ok: true; manque: ManqueLienConstatQr[] } | { ok: false; erreur: ErreurBase }> {
  const { data, error }: { data: unknown; error: ErreurBase | null } = await lireColonnesCabinet(cabinetId, COLONNES_CONTACT_CABINET_QR)
  if (error) return structureAbsenteQr(error) ? { ok: true, manque: ['contact', 'politique'] } : { ok: false, erreur: error }
  return { ok: true, manque: data ? manqueLienConstatQr(contactCabinetDepuisLigneQr(data as Record<string, unknown>)) : [] }
}

/**
 * Page publique du QR code : la proposition du constat pour ce cabinet, ou null — page qui n'est pas en français (sans
 * lecture), proposition inactive, cabinet sans nom, migration absente (repli journalisé une fois), erreur de la base
 * (code seul) ou exception (nom seul). Ne lève jamais.
 * `devis` n'est pas un réglage du cabinet : c'est l'interrupteur du service, lu ici à chaque page (la page du QR code
 * est rendue à la requête), hors de la mémoire du réglage.
 */
export async function lireConstatDdePageQr(cabinet: Readonly<{ id: string; nom: string | null }>, langue: string): Promise<ConstatDdePageQr | null> {
  if (langue !== 'fr') return null
  const operation = 'constat dégât des eaux de la page publique'
  try {
    const lecture = await lireReglageConstatDdeQr(cabinet.id, { memoire: true })
    if (!lecture.ok) {
      if (structureAbsenteQr(lecture.erreur)) journaliserRepliConstatDdeQr(operation, lecture.erreur)
      else logger.error(`${CONTEXTE} ${operation} non lu`, { code: lecture.erreur.code })
      return null
    }
    const nom = (cabinet.nom ?? '').trim()
    if (!lecture.reglage?.active || !nom) return null
    const { adresse, logo, couleurPrincipale, couleurAccent, lien } = lecture.reglage
    return { cabinetNom: nom, cabinetAdresse: adresse, logo, couleurPrincipale, couleurAccent, lien, devis: devisConstatActifQr() }
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} ${operation} non lu (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return null
  }
}

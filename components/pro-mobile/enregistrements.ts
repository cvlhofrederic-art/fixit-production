// Écritures de l'écran mobile du pro (app/(commun)/pro/mobile/page.tsx, que l'appli Vitfix Pro affiche aussi) : réglages
// de l'onglet Compte, statut d'un rendez-vous, jours travaillés.
//
// Jusqu'au 07/12/2026, aucune des trois ne lisait son résultat : l'écran affichait les réglages comme enregistrés, le
// rendez-vous comme confirmé (rappel de la veille programmé) ou recalait les jours sur une relecture même quand rien
// n'avait été écrit, et l'échec passait en silence. Chacune dit maintenant si l'écriture a eu lieu ; sinon elle affiche
// le motif dans la langue de l'écran (lib/agenda/echec-enregistrement.ts : session expirée, réseau, limite de débit,
// refus codé, sinon le texte de repli de l'écriture ; jamais le texte brut du serveur ou de la base). L'écran ne change
// que sur une écriture faite, comme pour l'interrupteur « Validation automatique des RDV ».

import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { messageEchecEnregistrement, type TexteDeRepli } from '@/lib/agenda/echec-enregistrement'
import type { Availability } from '@/lib/types'
import type { InterventionProof } from '@/components/pro-mobile/conformite'

export const ECHEC_REGLAGES: TexteDeRepli = {
  fr: "Les réglages n'ont pas été enregistrés. Réessayez.",
  pt: 'As definições não foram guardadas. Tente novamente.',
}

export const ECHEC_STATUT_RDV: TexteDeRepli = {
  fr: "Le rendez-vous n'a pas été mis à jour. Réessayez.",
  pt: 'A marcação não foi atualizada. Tente novamente.',
}

export const ECHEC_JOURS_TRAVAILLES: TexteDeRepli = {
  fr: "Les jours travaillés n'ont pas été enregistrés. Réessayez.",
  pt: 'Os dias de trabalho não foram guardados. Tente novamente.',
}

export const ECHEC_PREUVE_APPAREIL: TexteDeRepli = {
  fr: "La preuve d'intervention n'a pas pu être archivée sur cet appareil.",
  pt: 'A prova de intervenção não pôde ser arquivada neste dispositivo.',
}

/** Réglages que l'onglet Compte écrit sur la fiche (`profiles_artisan`). */
export type ReglagesCompte = {
  company_name: string
  phone: string
  auto_reply_message: string
  auto_block_duration_minutes: number
  zone_radius_km: number
}

/**
 * Met à jour la ligne `id` de `table` avec la session de l'artisan : rend true si elle est écrite, sinon dit l'échec et
 * rend false. Jamais d'exception. `.select('id')` : une mise à jour que la RLS filtre ne renvoie pas d'erreur, seulement
 * aucune ligne. postgrest-js rend une panne du réseau sans la lever, avec `status` 0 (motif « réseau »).
 */
async function mettreAJour(
  table: 'profiles_artisan' | 'bookings',
  id: string,
  valeurs: Record<string, unknown>,
  estPt: boolean,
  repli: TexteDeRepli,
): Promise<boolean> {
  let statut: number | null = null
  try {
    const { data, error, status } = await supabase.from(table).update(valeurs).eq('id', id).select('id')
    if (!error && data && data.length > 0) return true
    console.error(`[écran mobile] ${table} non modifiée :`, status, error?.message ?? 'aucune ligne modifiée')
    statut = status > 0 ? status : null
  } catch (e) {
    console.error(`[écran mobile] ${table} : écriture impossible :`, e)
  }
  toast.error(messageEchecEnregistrement(statut, {}, estPt, repli))
  return false
}

/** Réglages de l'onglet Compte, écrits sur la fiche `fiche`. */
export function enregistrerReglages(fiche: string, reglages: ReglagesCompte, estPt: boolean): Promise<boolean> {
  return mettreAJour('profiles_artisan', fiche, reglages, estPt, ECHEC_REGLAGES)
}

/** Nouveau statut d'un rendez-vous, avec sa date de confirmation, d'annulation ou de fin. */
export function enregistrerStatutRdv(rdv: string, valeurs: Record<string, unknown>, estPt: boolean): Promise<boolean> {
  return mettreAJour('bookings', rdv, valeurs, estPt, ECHEC_STATUT_RDV)
}

/** Preuves d'intervention gardées sur l'appareil (lues par l'onglet Documents et par lib/cil-utils.ts). */
const CLE_PREUVES = 'fixit_proofs'

/**
 * Archive la preuve d'intervention sur l'appareil, en remplaçant celle du même passage (même rendez-vous, même début)
 * au lieu de la doubler. Rend true si elle est archivée. Un stockage plein (photos en data URL) ou une liste illisible,
 * laissée telle quelle, ne lève pas : l'échec se dit et rend false, sans empêcher la fin de l'intervention.
 */
export function garderPreuveSurAppareil(preuve: InterventionProof, estPt: boolean): boolean {
  try {
    const gardees: unknown = JSON.parse(localStorage.getItem(CLE_PREUVES) || '[]')
    if (!Array.isArray(gardees)) throw new TypeError(`${CLE_PREUVES} n'est pas une liste`)
    const autres = (gardees as InterventionProof[]).filter(p => p.bookingId !== preuve.bookingId || p.startedAt !== preuve.startedAt)
    localStorage.setItem(CLE_PREUVES, JSON.stringify([...autres, preuve]))
    return true
  } catch (e) {
    console.error('[écran mobile] preuve d’intervention non archivée sur l’appareil :', e)
    toast.error(estPt ? ECHEC_PREUVE_APPAREIL.pt : ECHEC_PREUVE_APPAREIL.fr)
    return false
  }
}

/**
 * Un jour est travaillé s'il a une ligne ouverte : la route ferme un jour en passant `is_available` à false, sans retirer
 * sa ligne. Même lecture que la fiche publique, où le client réserve.
 */
export function jourOuvert(jours: ReadonlyArray<{ day_of_week: number; is_available: boolean }>, jour: number): boolean {
  return jours.some(a => a.day_of_week === jour && a.is_available)
}

/**
 * Ouvre ou ferme un jour de la plage RDV directe de la fiche : POST /api/availability avec l'état voulu (`ouvert`), que
 * la route écrit tel quel, ou crée la ligne. Un nouvel essai après une réponse perdue redonne donc le même état au lieu
 * de rebasculer le jour. Rend la ligne écrite ; sinon dit l'échec (sans session lisible : « session expirée ») et rend
 * null. Jamais d'exception. `base` : préfixe des routes de l'écran (son API_BASE).
 */
export async function enregistrerJourTravaille(base: string, fiche: string, jour: number, ouvert: boolean, estPt: boolean): Promise<Availability | null> {
  let statut: number | null = null
  let corps: unknown = {}
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token
    if (token) {
      const res = await fetch(`${base}/api/availability`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ artisan_id: fiche, day_of_week: jour, slot_type: 'rdv', is_available: ouvert }),
      })
      statut = res.status
      corps = (await res.json().catch(() => null)) ?? {}
      const ligne = (corps as { data?: unknown }).data
      if (res.ok && ligne && typeof ligne === 'object') return ligne as Availability
      console.error('[écran mobile] jour travaillé non enregistré :', res.status)
    } else {
      statut = 401
    }
  } catch (e) {
    console.error('[écran mobile] jour travaillé : écriture impossible :', e)
  }
  toast.error(messageEchecEnregistrement(statut, corps, estPt, ECHEC_JOURS_TRAVAILLES))
  return null
}

/** Jours de la plage RDV directe, relus sans cache (la route répond `max-age=10`) ; null si la relecture échoue. */
export async function relireJoursTravailles(base: string, fiche: string): Promise<Availability[] | null> {
  try {
    const res = await fetch(`${base}/api/availability?artisan_id=${fiche}&slot_type=rdv`, { cache: 'no-store' })
    const corps = (await res.json().catch(() => null)) as { data?: unknown } | null
    const jours = corps?.data
    if (res.ok && Array.isArray(jours)) return jours as Availability[]
    console.error('[écran mobile] relecture des jours travaillés en échec :', res.status)
  } catch (e) {
    console.error('[écran mobile] relecture des jours travaillés impossible :', e)
  }
  return null
}

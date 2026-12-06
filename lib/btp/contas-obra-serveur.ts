// Contas rattachées à une obra, lues pour la liste des dépenses (GET /api/btp, table=depenses ou all) et pour le contexte
// des agents IA du BTP (lib/btp/agents/lecture-contexte.ts). Règles et raisons : lib/btp/contas-obra.ts. Module
// serveur : le client service role est passé par l'appelant ; jamais importé par un composant.

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { getUserRole } from '@/lib/auth-helpers'
import { logger } from '@/lib/logger'
import { CODES_TABLE_ABSENTE, TABLE_CONTAS } from '@/lib/btp/contas'
import { niveauSur, type PerimetreBtp } from '@/lib/btp/perimetre-compte'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import {
  COLONNES_CONTA_OBRA, depenseDeLaConta, type DepenseDeConta, type LigneContaObra, type PaysIvaConta,
} from '@/lib/btp/contas-obra'

/** Contas d'obra lues au plus (au-delà, la liste des dépenses est dite incomplète). */
export const PLAFOND_CONTAS_OBRAS = 5000

/** Lignes par page : PostgREST n'en rend jamais plus de 1000 par requête (max-rows de production). */
const PAGE = 1000

/** Lecture des contas d'obra avec les dépenses : leur détail (employé, fournisseur, description) montré ou non. */
export interface LectureDesContas { detail: boolean }

/**
 * Contas d'obra lues avec les dépenses : seulement pour un compte de société BTP (le module Contas n'existe pas côté
 * artisan, règle n° 1) ; leur détail seulement avec le module Contas en Complet (lib/btp/contas-obra.ts). null : la
 * liste des dépenses reste celle de depenses_btp.
 */
export function lectureDesContas(user: User, perimetre: PerimetreBtp): LectureDesContas | null {
  return getUserRole(user) === 'pro_societe' ? { detail: niveauSur(perimetre, 'contas') === 'FULL' } : null
}

/** Pays de la fiche de la société (ses règles d'IVA) ; null si la fiche est illisible, absente ou en double. */
async function paysDeLaSociete(admin: SupabaseClient, societeId: string): Promise<PaysIvaConta> {
  const { data, error } = await admin.from('profiles_artisan').select('language').eq('user_id', societeId).limit(2)
  if (error) {
    logger.warn('[btp] contas des obras : fiche de la société illisible, IVA comptée en entier', { code: error.code })
    return null
  }
  const fiches = (data ?? []) as Record<string, unknown>[]
  // user_id n'est pas unique : deux fiches, aucune n'est choisie au hasard.
  return fiches.length === 1 ? paysFicheBtp(fiches[0]) : null
}

/**
 * La société récupère-t-elle l'IVA ? Non en « franchise » (franchise en base en France, isenção de l'art. 53.º au
 * Portugal : réglage du module Contabilidade, settings_btp.regime_tva). Réglages illisibles : non (prudence, la valeur
 * payée compte en entier) ; jamais enregistrés : oui, le régime normal.
 */
async function recupereIva(admin: SupabaseClient, societeId: string): Promise<boolean> {
  const { data, error } = await admin.from('settings_btp').select('regime_tva').eq('owner_id', societeId).maybeSingle()
  if (error) {
    logger.warn('[btp] contas des obras : réglages de la société illisibles, IVA comptée en entier', { code: error.code })
    return false
  }
  return (data as { regime_tva?: unknown } | null)?.regime_tva !== 'franchise'
}

/**
 * Contas de la société rattachées à une obra (ou à l'obra demandée), par pages, la plus récente d'abord ; une ligne de
 * plus que le plafond au plus, pour dire la liste coupée. Une conta enregistrée ou retirée entre deux pages décale la
 * suivante : une ligne reprise deux fois n'est gardée qu'une fois (identifiant).
 */
async function lireContasObras(
  admin: SupabaseClient, societeId: string, chantierId: string | null,
): Promise<LigneContaObra[] | 'absente'> {
  const lignes: LigneContaObra[] = []
  for (let de = 0; de <= PLAFOND_CONTAS_OBRAS; de += PAGE) {
    let requete = admin.from(TABLE_CONTAS).select(COLONNES_CONTA_OBRA).eq('owner_id', societeId)
    requete = chantierId ? requete.eq('chantier_id', chantierId) : requete.not('chantier_id', 'is', null)
    // Tri stable (date, enregistrement, identifiant) : une page ne reprend ni ne saute une ligne de la précédente.
    const { data, error } = await requete
      .order('date_depense', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(de, Math.min(de + PAGE - 1, PLAFOND_CONTAS_OBRAS))
    if (error && CODES_TABLE_ABSENTE.has(String(error.code ?? ''))) return 'absente'
    if (error) throw new Error(`contas des obras illisibles (${error.code ?? 'sans code'})`)
    const page = (data ?? []) as unknown as LigneContaObra[]
    lignes.push(...page)
    if (page.length < PAGE) break
  }
  const vues = new Set<string>()
  return lignes.filter(l => !vues.has(l.id) && vues.add(l.id))
}

/**
 * Contas d'obra de la société en dépenses d'obra hors IVA récupérable, la plus récente d'abord. `detail` faux (module
 * Contas pas en Complet) : ni employé, ni fournisseur, ni description. Table absente : aucune. Toute autre erreur de
 * lecture lève : la liste des dépenses n'est jamais rendue amputée sans le dire.
 */
export async function depensesDesContas(
  admin: SupabaseClient,
  societeId: string,
  chantierId: string | null,
  lecture: LectureDesContas,
): Promise<{ lignes: DepenseDeConta[]; coupee: boolean }> {
  const brutes = await lireContasObras(admin, societeId, chantierId)
  // Aucune conta d'obra (le cas de la plupart des lectures) : ni la fiche ni les réglages de la société ne sont lus.
  if (brutes === 'absente' || brutes.length === 0) return { lignes: [], coupee: false }
  const [pays, recupere] = await Promise.all([paysDeLaSociete(admin, societeId), recupereIva(admin, societeId)])
  const options = { pays, recupereIva: recupere, detail: lecture.detail }
  const lignes = brutes.slice(0, PLAFOND_CONTAS_OBRAS).flatMap(l => {
    const depense = depenseDeLaConta(l, options)
    return depense ? [depense] : []
  })
  return { lignes, coupee: brutes.length > PLAFOND_CONTAS_OBRAS }
}

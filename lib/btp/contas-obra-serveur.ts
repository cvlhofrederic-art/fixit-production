// Contas rattachées à une obra, lues pour la liste des dépenses (GET /api/btp, table=depenses ou all). Règles et
// raisons : lib/btp/contas-obra.ts. Module serveur : client service role, jamais importé par un composant.

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { TABLE_CONTAS } from '@/lib/btp/contas'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import {
  COLONNES_CONTA_OBRA, depenseDeLaConta, type DepenseDeConta, type LigneContaObra, type PaysIvaConta,
} from '@/lib/btp/contas-obra'

/** Contas d'obra lues au plus en une fois (au-delà, la liste des dépenses est dite incomplète). */
export const PLAFOND_CONTAS_OBRAS = 1000

/** Table absente : migration 20261204c pas appliquée, il n'y a simplement aucune conta. */
const CODES_TABLE_ABSENTE: ReadonlySet<string> = new Set(['42P01', 'PGRST205'])

/** Pays de la fiche de la société (ses règles d'IVA) ; null si la fiche est illisible, absente ou en double. */
async function paysDeLaSociete(societeId: string): Promise<PaysIvaConta> {
  const { data, error } = await supabaseAdmin.from('profiles_artisan').select('language').eq('user_id', societeId).limit(2)
  if (error) {
    logger.warn('[btp] contas des obras : fiche de la société illisible, IVA comptée en entier', { code: error.code })
    return null
  }
  const fiches = (data ?? []) as Record<string, unknown>[]
  // user_id n'est pas unique : deux fiches, aucune n'est choisie au hasard.
  return fiches.length === 1 ? paysFicheBtp(fiches[0]) : null
}

/**
 * Contas de la société rattachées à une obra (ou à l'obra demandée), en dépenses d'obra hors IVA récupérable, la plus
 * récente d'abord. Table absente : aucune. Toute autre erreur de lecture lève : la liste des dépenses n'est jamais
 * rendue amputée sans le dire.
 */
export async function depensesDesContas(
  societeId: string,
  chantierId: string | null,
): Promise<{ lignes: DepenseDeConta[]; coupee: boolean }> {
  let requete = supabaseAdmin.from(TABLE_CONTAS).select(COLONNES_CONTA_OBRA).eq('owner_id', societeId)
  requete = chantierId ? requete.eq('chantier_id', chantierId) : requete.not('chantier_id', 'is', null)
  const lecture = requete
    .order('date_depense', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(PLAFOND_CONTAS_OBRAS + 1)
  const [{ data, error }, pays] = await Promise.all([lecture, paysDeLaSociete(societeId)])
  if (error && CODES_TABLE_ABSENTE.has(String(error.code ?? ''))) return { lignes: [], coupee: false }
  if (error) throw new Error(`contas des obras illisibles (${error.code ?? 'sans code'})`)
  const brutes = (data ?? []) as unknown as LigneContaObra[]
  const coupee = brutes.length > PLAFOND_CONTAS_OBRAS
  const lignes = brutes.slice(0, PLAFOND_CONTAS_OBRAS).flatMap(l => {
    const depense = depenseDeLaConta(l, pays)
    return depense ? [depense] : []
  })
  return { lignes, coupee }
}

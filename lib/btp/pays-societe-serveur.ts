// Pays de la fiche d'une société BTP, lu en base (serveur seulement : le client service role est passé par l'appelant).
// La règle elle-même est dans lib/btp/pays-societe.ts, partagée avec les écrans.

import type { SupabaseClient } from '@supabase/supabase-js'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { logger } from '@/lib/logger'

/**
 * Pays de la fiche de la société ; null si la fiche est illisible, absente ou en double : l'appelant garde alors son repli
 * (la langue de l'écran, ou la règle la plus prudente).
 */
export async function lirePaysDeLaSociete(admin: SupabaseClient, societeId: string): Promise<Country | null> {
  try {
    const { data, error } = await admin.from('profiles_artisan').select('language').eq('user_id', societeId).limit(2)
    if (error) {
      logger.warn('[btp] pays de la société illisible', { code: error.code })
      return null
    }
    const fiches = (data ?? []) as Record<string, unknown>[]
    // user_id n'est pas unique : deux fiches, aucune n'est choisie au hasard.
    return fiches.length === 1 ? paysFicheBtp(fiches[0]) : null
  } catch (err) {
    logger.warn('[btp] pays de la société impossible à lire', { error: err instanceof Error ? err.message : String(err) })
    return null
  }
}

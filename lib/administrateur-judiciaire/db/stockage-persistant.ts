import type { Mode } from '@/lib/administrateur-judiciaire/mode'

/**
 * Stockage persistant demandé au navigateur en mode données réelles (décision du 16/12/2026 du responsable du projet ;
 * note de sécurité du 20/11/2026, point 5 C). Il vaut pour tout le site (même origine) et réduit le risque que le
 * navigateur efface la base locale quand la place manque, sans le supprimer : la sauvegarde reste nécessaire.
 */

export type EtatStockagePersistant = 'accorde' | 'refuse' | 'indisponible'

export type StockageNavigateur = Pick<StorageManager, 'persist' | 'persisted'>

function stockageDuNavigateur(): StockageNavigateur | undefined {
  if (typeof navigator === 'undefined') return undefined
  const stockage = navigator.storage
  return stockage && typeof stockage.persist === 'function' && typeof stockage.persisted === 'function' ? stockage : undefined
}

/** État actuel, sans rien demander au navigateur. */
export async function lireStockagePersistant(
  stockage: StockageNavigateur | undefined = stockageDuNavigateur(),
): Promise<EtatStockagePersistant> {
  if (!stockage) return 'indisponible'
  try {
    return (await stockage.persisted()) ? 'accorde' : 'refuse'
  } catch {
    // Navigateur qui refuse la lecture (contexte privé, stratégie du poste) : l'écran Sauvegarde affiche « indisponible ».
    return 'indisponible'
  }
}

/** Demande le stockage persistant, en mode réel seulement (null en démonstration : rien n'est demandé). */
export async function demanderStockagePersistant(
  mode: Mode,
  stockage: StockageNavigateur | undefined = stockageDuNavigateur(),
): Promise<EtatStockagePersistant | null> {
  if (mode !== 'reel') return null
  if (!stockage) return 'indisponible'
  try {
    if (await stockage.persisted()) return 'accorde'
    return (await stockage.persist()) ? 'accorde' : 'refuse'
  } catch {
    // Même cas que ci-dessus : l'état « indisponible » est affiché dans l'écran Sauvegarde, avec la conduite à tenir.
    return 'indisponible'
  }
}

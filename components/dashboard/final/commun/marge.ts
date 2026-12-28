import { somme } from '@/lib/btp/painel'
import type { TonIndicateur } from './Indicateurs'
import { estManque, type Manque } from './manque'

/** Marge à partir de laquelle un pourcentage passe au vert. */
export const BONNE_MARGE = 25

/** Ce que les dépenses laissent du facturé, hors taxes. Ce qui manque à l'un des deux manque aussi au résultat. */
export interface Marge {
  montant: number | Manque
  /** En % du facturé ; null si rien n'est facturé. */
  part: number | Manque | null
  ton: TonIndicateur
}

export function margeSur(facture: number | Manque, depenses: number | Manque): Marge {
  if (estManque(facture)) return { montant: facture, part: facture, ton: 'n' }
  if (estManque(depenses)) return { montant: depenses, part: depenses, ton: 'n' }
  const montant = somme([facture, -depenses])
  if (facture <= 0) return { montant, part: null, ton: 'n' }
  const part = (montant / facture) * 100
  return { montant, part, ton: part >= BONNE_MARGE ? 'ok' : 'warn' }
}

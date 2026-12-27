/**
 * Langue et tables lues par l'écran Contabilidade, pour ses essais. À part de l'aide qui le monte : un module simulé qui
 * importerait l'écran attendrait sans fin l'écran qui l'attend.
 */
import { vi } from 'vitest'

export const etat = {
  locale: 'pt',
  tables: {} as Record<string, unknown[]>,
  enEchec: new Set<string>(),
  coupees: new Set<string>(),
  /** Appelée avec le nom de la table relue. */
  relire: vi.fn(),
}
const VIDE: unknown[] = []
const relectures = new Map<string, () => void>()
/** La même fonction à chaque rendu, comme `useBTPData`. */
function relireLaTable(table: string): () => void {
  const connue = relectures.get(table) ?? (() => { etat.relire(table) })
  relectures.set(table, connue)
  return connue
}
/** À la place de `useBTPData`. */
export const lireLaTable = ({ table }: { table: string }) => ({
  items: etat.enEchec.has(table) ? VIDE : etat.tables[table] ?? VIDE, loading: false, error: etat.enEchec.has(table) ? 'Erreur de chargement' : null, coupee: etat.coupees.has(table), refresh: relireLaTable(table),
})

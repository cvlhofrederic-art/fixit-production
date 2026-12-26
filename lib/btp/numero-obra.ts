/**
 * Numéro affiché d'un chantier (« CH-001 ») : son rang de création dans la société, le même sur tous les écrans du design
 * final (décision de Frédéric du 23/12/2026). Il n'est pas enregistré : supprimer un ancien chantier décale les suivants.
 */

interface ObraDatee {
  id: string
  /** Horodatage posé par la base ; absent pour une obra ajoutée hors connexion : elle passe après les autres. */
  created_at?: string | null
}

const instantDe = (obra: ObraDatee): number => {
  const instant = Date.parse(obra.created_at ?? '')
  return Number.isNaN(instant) ? Number.POSITIVE_INFINITY : instant
}

/** Numéro de chaque chantier de la liste complète de la société, par identifiant. */
export function numerosDesObras(obras: readonly ObraDatee[]): Map<string, string> {
  const parCreation = [...obras].sort((a, b) => {
    const [ia, ib] = [instantDe(a), instantDe(b)]
    return ia === ib ? a.id.localeCompare(b.id) : ia - ib
  })
  return new Map(parCreation.map((obra, i) => [obra.id, `CH-${String(i + 1).padStart(3, '0')}`]))
}

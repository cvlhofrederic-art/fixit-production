/**
 * Étapes du cycle de la rémunération (stepper de l'écran Honoraires & rémunération). Étapes 3 et 4 sans « taxation » :
 * réponses du référent métier du 14/12/2026 (#1001 · c1 B).
 */
export const ETAPES_TAXATION = [
  'Diligences',
  'État de frais',
  'Demande au président',
  'Ordonnance du président',
  'Recouvrement',
] as const

export type EtapeTaxation = (typeof ETAPES_TAXATION)[number]

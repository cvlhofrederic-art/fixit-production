/** Ce que vaut un taux d'encaissement, de 0 à 100 : le ton de l'étiquette et son mot. */
export interface NiveauDEncaissement {
  ton: 'ok' | 'warn' | 'bad'
  pt: string
  fr: string
}

export function niveauDEncaissement(taux: number): NiveauDEncaissement {
  if (taux >= 80) return { ton: 'ok', pt: 'Bom', fr: 'Bon' }
  if (taux >= 60) return { ton: 'warn', pt: 'Médio', fr: 'Moyen' }
  return { ton: 'bad', pt: 'Baixo', fr: 'Faible' }
}

const TROIS_JOURS = 3 * 24 * 60 * 60 * 1000

/** Annonces dont le délai tombe dans les trois jours. Compte des écrans d'origine : une annonce du jour, déjà passée minuit, n'y est pas. */
export function annoncesQuiExpirent(annonces: { deadline?: string | null }[], maintenant: Date = new Date()): number {
  const fin = maintenant.getTime() + TROIS_JOURS
  return annonces.filter(({ deadline }) => {
    if (!deadline) return false
    const jour = new Date(deadline).getTime()
    return jour >= maintenant.getTime() && jour <= fin
  }).length
}

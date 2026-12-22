/**
 * Rechargement complet de la page : seul moyen de changer de base locale (le nom de la base, le mode et les dates du
 * module sont fixés au chargement). Isolé ici pour être remplacé dans les tests.
 */
export const rechargerPage = (): void => {
  window.location.reload()
}

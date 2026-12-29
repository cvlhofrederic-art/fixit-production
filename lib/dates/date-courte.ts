/**
 * « 2026-09-12 » (ou date ISO complète) → « 12/09/2026 » ; chaîne vide si la date est absente.
 *
 * Module sans dépendance (03/12/2026) : le hook des réservations (hooks/dashboard/useBookings.ts), chargé d'emblée par
 * le tableau de bord pro, l'importe d'ici plutôt que de lib/acompte-par-taux.ts, qui tirerait avec lui la TVA, les
 * remises et le dictionnaire du formulaire BTP dans le premier chargement de la page (artisan compris).
 */
export function formaterDateCourte(date: unknown): string {
  const correspondance = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || ''))
  return correspondance ? `${correspondance[3]}/${correspondance[2]}/${correspondance[1]}` : ''
}

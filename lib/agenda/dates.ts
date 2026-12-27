/**
 * Dates « AAAA-MM-JJ » de l'agenda (artisan et société BTP), 29/11/2026, toujours en heure LOCALE : toISOString
 * donne la veille d'une date locale à 0 h en France (UTC+1, UTC+2 l'été) et au Portugal l'été.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Date « AAAA-MM-JJ » qui existe vraiment (pas de 31 février). */
export function dateValide(valeur: string): boolean {
  if (!DATE.test(valeur)) return false
  const [a, m, j] = valeur.split('-').map(Number)
  const d = new Date(a, m - 1, j)
  return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === j
}

/** « AAAA-MM-JJ » d'une date, en heure LOCALE. */
export function cleDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Date locale à 0 h d'une clé « AAAA-MM-JJ ». */
export function dateDeCle(cle: string): Date {
  const [a, m, j] = cle.split('-').map(Number)
  return new Date(a, m - 1, j)
}

/**
 * Date enregistrée, relue en heure LOCALE. `new Date('2026-12-31')` vaut minuit UTC : la veille aux Antilles, en Guyane et,
 * l'hiver, aux Açores. Un horodatage complet se lit tel quel.
 */
export function lireDateLocale(valeur: string): Date {
  return DATE.test(valeur) ? dateDeCle(valeur) : new Date(valeur)
}

/**
 * Date « AAAA-MM-JJ » écrite pour l'écran, selon la règle retenue par Frédéric le 18/12/2026 pour l'agenda (PR #1035) :
 * l'année seulement si la date n'est pas de l'année en cours, et « 1er » en français pour le premier du mois
 * (« vendredi 1er janvier 2027 » ; le portugais garde « 1 de janeiro »). Lue en UTC : le même jour quel que soit le
 * fuseau de l'appareil. Par défaut : jour de la semaine, quantième et mois en toutes lettres.
 */
export function dateLisible(
  cle: string,
  locale: string,
  format: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' },
): string {
  const date = new Date(`${cle.slice(0, 10)}T00:00:00Z`)
  const autreAnnee = date.getUTCFullYear() !== new Date().getFullYear()
  const texte = date.toLocaleDateString(locale, { ...format, ...(autreAnnee ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  return locale.startsWith('fr') ? texte.replace(/(^|\s)1 /, (_, avant: string) => `${avant}1er `) : texte
}

/** Nombre de jours de `de` à `a` (dates « AAAA-MM-JJ »), sans souci d'heure d'été. */
export function joursEntre(de: string, a: string): number {
  const [a1, m1, j1] = de.split('-').map(Number)
  const [a2, m2, j2] = a.split('-').map(Number)
  return Math.round((Date.UTC(a2, m2 - 1, j2) - Date.UTC(a1, m1 - 1, j1)) / 86_400_000)
}

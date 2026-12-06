// Date de paiement d'une facture ou d'un acompte (demande de Frédéric du 01/12/2026 : « chaque acompte payé apparaît en
// vert à la date du jour, que je peux modifier si jamais j'ai oublié de noter le jour même »).
//
// Une date de paiement est un JOUR (AAAA-MM-JJ), sans heure : celui que le gérant voit sur son relevé. Elle est rangée
// telle quelle dans le document (`paidAt`, raw_data) et, en base, dans la colonne `paid_at` (timestamptz) à midi UTC,
// pour qu'aucun fuseau d'Europe ne la fasse glisser au jour d'avant ou d'après.
//
// Ce fichier n'importe rien : il est lu par la route serveur comme par l'écran.

const FORMAT_JOUR = /^(\d{4})-(\d{2})-(\d{2})$/

/** Premier jour accepté : en deçà, c'est une faute de frappe (année à deux chiffres, champ mal rempli). */
const PREMIER_JOUR = '2000-01-01'

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')

/** Jour AAAA-MM-JJ d'une date, à l'heure du poste (pas en UTC : entre minuit et deux heures, l'UTC donne la veille). */
export function dateDuJourLocale(maintenant: Date = new Date()): string {
  return `${maintenant.getFullYear()}-${deuxChiffres(maintenant.getMonth() + 1)}-${deuxChiffres(maintenant.getDate())}`
}

/**
 * Dernier jour qu'un serveur peut accepter comme « aujourd'hui » d'un utilisateur en Europe : le lendemain en UTC
 * (à 23 h UTC, il est déjà le lendemain à Paris l'été).
 */
export function dernierJourAccepteServeur(maintenant: Date = new Date()): string {
  const demain = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate() + 1))
  return demain.toISOString().slice(0, 10)
}

/**
 * Jour de paiement valide : format AAAA-MM-JJ, jour du calendrier réel (pas de 31/02), ni avant l'an 2000, ni après
 * `dernierJour` (un paiement n'est pas encore reçu demain).
 */
export function dateDePaiementValide(valeur: unknown, dernierJour: string): valeur is string {
  if (typeof valeur !== 'string') return false
  const morceaux = FORMAT_JOUR.exec(valeur)
  if (!morceaux) return false
  const [annee, mois, jour] = [Number(morceaux[1]), Number(morceaux[2]), Number(morceaux[3])]
  const date = new Date(Date.UTC(annee, mois - 1, jour))
  const reelle = date.getUTCFullYear() === annee && date.getUTCMonth() === mois - 1 && date.getUTCDate() === jour
  return reelle && valeur >= PREMIER_JOUR && valeur <= dernierJour
}

/** Valeur de la colonne `paid_at` pour ce jour : midi UTC, le même jour partout en Europe. */
export function horodatagePaiement(jour: string): string {
  return `${jour}T12:00:00.000Z`
}

/** JJ/MM/AAAA, l'écriture des dates en France comme au Portugal. Rend la valeur telle quelle si elle n'est pas un jour. */
export function formaterDatePaiement(jour: string): string {
  const morceaux = FORMAT_JOUR.exec(jour)
  return morceaux ? `${morceaux[3]}/${morceaux[2]}/${morceaux[1]}` : jour
}

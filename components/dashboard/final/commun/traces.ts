import { euros, INSECABLE, nombre } from './formats'

/** Couleurs de la feuille du design, là où une classe ne suffit pas : bon, à surveiller, mauvais, jaune, information. */
export const COULEURS = { g: '#22A050', a: '#F59E0B', r: '#E5484D', y: '#FFD200', b: '#3B82F6' } as const
/** Trait d'une jauge ou d'une échelle au-delà de la valeur. */
export const ETEINT = '#E3E3DD'

/** Point d'une courbe, en pixels : [horizontal, vertical]. */
export type PointDeCourbe = readonly [x: number, y: number]

/** Axe d'un graphique : graduations rondes (1, 2, 2,5 ou 5 × 10ⁿ), cinq intervalles au plus. */
export interface Echelle {
  pas: number
  maximum: number
}

const PAS_RONDS = [1, 2, 2.5, 5]

/** Axe qui contient `maximum`. Rien à montrer (0, ou valeur illisible) : un axe de 0 à 1, sans graduation utile. */
export function echelle(maximum: number): Echelle {
  if (!(maximum > 0) || !Number.isFinite(maximum)) return { pas: 1, maximum: 1 }
  for (let puissance = Math.floor(Math.log10(maximum)) - 1; ; puissance++) {
    for (const rond of PAS_RONDS) {
      const pas = rond * 10 ** puissance
      const intervalles = Math.ceil(maximum / pas)
      if (intervalles <= 5) return { pas, maximum: intervalles * pas }
    }
  }
}

/** Graduations d'un axe, de 0 à son maximum. */
export const graduations = ({ pas, maximum }: Echelle): number[] =>
  Array.from({ length: Math.round(maximum / pas) + 1 }, (_, i) => i * pas)

/** Graduation d'un axe en euros : « 0 », « 10 k€ », « 2,5 k€ », « 1,25 k€ » ; « 200 € » quand tout l'axe tient sous 1 000 €. */
export function graduationEnEuros(valeur: number, maximum: number): string {
  if (!valeur) return '0'
  if (maximum < 1000) return euros(valeur)
  const decimales = [1000, 100].findIndex((unite) => valeur % unite === 0)
  return `${nombre(valeur / 1000, decimales === -1 ? 2 : decimales)}${INSECABLE}k€`
}

/**
 * Tracé SVG d'une courbe monotone : elle passe par chaque point sans jamais dépasser les valeurs (une courbe lissée
 * ordinaire descend sous zéro entre deux mois).
 */
export function courbeMonotone(points: readonly PointDeCourbe[]): string {
  const n = points.length
  const premier = points[0]
  if (!premier) return ''
  const ecrire = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`
  let trace = `M${ecrire(premier[0], premier[1])}`
  if (n < 2) return trace

  const pentes: number[] = []
  for (let i = 0; i < n - 1; i++) pentes.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]))
  // Pente en chaque point : moyenne harmonique des deux segments voisins, nulle au sommet et au creux.
  const tangentes = points.map((_, i) => {
    if (i === 0) return pentes[0]
    if (i === n - 1) return pentes[n - 2]
    const [avant, apres] = [pentes[i - 1], pentes[i]]
    return avant * apres <= 0 ? 0 : (2 * avant * apres) / (avant + apres)
  })
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const tiers = (x1 - x0) / 3
    trace += `C${ecrire(x0 + tiers, y0 + tangentes[i] * tiers)} ${ecrire(x1 - tiers, y1 - tangentes[i + 1] * tiers)} ${ecrire(x1, y1)}`
  }
  return trace
}

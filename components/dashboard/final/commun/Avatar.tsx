import { classes } from './classes'

/** Fond et texte d'une pastille ; un nom garde la même partout. */
const TEINTES = [
  ['#E8EFFD', '#1D4ED8'], ['#FFF0DE', '#B45309'], ['#E6F4EA', '#15803D'], ['#F1EBFD', '#6D28D9'],
  ['#FCE8F1', '#BE185D'], ['#E1F3F0', '#0F766E'], ['#FFF4C2', '#6B5200'], ['#F1F1EE', '#4D4D4A'],
] as const
/** Petits mots d'un nom, sans initiale : « Ana et Rui de Sousa » donne « AR ». */
const LIAISONS = new Set(['e', 'et', 'de', 'da', 'do', 'dos', 'das', 'du', 'des', 'la', 'le', 'les'])

/** Deux initiales au plus. */
export function initiales(nom: string): string {
  const mots = nom.split(/\s+/).filter((mot) => !LIAISONS.has(mot))
  return mots.map((mot) => /[\p{L}\p{N}]/u.exec(mot)?.[0] ?? '').join('').slice(0, 2).toUpperCase()
}

/** Pastille aux initiales d'une personne ou d'une société, devant son nom. */
export function Avatar({ nom, className }: Readonly<{ nom: string; className?: string }>) {
  const [background, color] = TEINTES[Array.from(nom).reduce((somme, lettre) => somme + (lettre.codePointAt(0) ?? 0), 0) % TEINTES.length]
  return <span className={classes('av', className)} style={{ background, color }} aria-hidden="true">{initiales(nom)}</span>
}

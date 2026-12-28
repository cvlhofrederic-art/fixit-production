import type { Dictionnaire, Materiau, Situation } from '@/lib/dictionnaire-materiaux'
import { apparenceDeLaFamille, type Teinte } from './apparences'

/** Un matériau est polyvalent dès qu'il sert dans autant de situations. */
export const SITUATIONS_D_UN_POLYVALENT = 3
/** Au-delà, les barres d'un indicateur ne se distinguent plus. */
const POLYVALENTS_MONTRES = 24

/** Outils, consommables d'outils et protections servent partout : sans cela, lunettes et gants passeraient devant tous les matériaux. */
const FAMILLES_D_OUTILS: ReadonlySet<string> = new Set(['espatulas-talochas', 'ferramentas-pintura', 'ferramentas-gerais', 'abrasivos-limpeza', 'protecao-epi'])

interface Usage { materiau: Materiau; situations: number }

export interface BilanDuDictionnaire {
  situations: number
  materiaux: number
  /** Domaines et familles qui ont un contenu, dans l'ordre du dictionnaire. */
  domaines: { id: string; nom: string; situations: Situation[] }[]
  familles: { id: string; nom: string; materiaux: Materiau[] }[]
  /** Matériaux utiles dans trois situations ou plus, outils compris. */
  polyvalents: number
  /** Les plus utilisés, sans les outils ni les protections. */
  plusUtilises: Usage[]
}

/** Matériaux d'une situation, une fois chacun, dans l'ordre du travail. */
export const materiauxDe = ({ etapes }: Pick<Situation, 'etapes'>): string[] => [...new Set(etapes.flatMap(({ materiaux }) => materiaux.map(({ id }) => id)))]

export function bilanDuDictionnaire({ situations, materiaux, domaines, familles }: Dictionnaire): BilanDuDictionnaire {
  const emplois = new Map<string, number>()
  for (const id of situations.flatMap(materiauxDe)) emplois.set(id, (emplois.get(id) ?? 0) + 1)
  const usages = materiaux.map((materiau): Usage => ({ materiau, situations: emplois.get(materiau.id) ?? 0 })).sort((a, b) => b.situations - a.situations)
  return {
    situations: situations.length,
    materiaux: materiaux.length,
    domaines: domaines.map(({ id, nom }) => ({ id, nom, situations: situations.filter(({ domaine }) => domaine === id) })).filter((d) => d.situations.length > 0),
    familles: familles.map(({ id, nom }) => ({ id, nom, materiaux: materiaux.filter(({ famille }) => famille === id) })).filter((f) => f.materiaux.length > 0),
    polyvalents: usages.filter((usage) => usage.situations >= SITUATIONS_D_UN_POLYVALENT).length,
    plusUtilises: usages.filter((usage) => usage.situations > 0 && !FAMILLES_D_OUTILS.has(usage.materiau.famille)).slice(0, POLYVALENTS_MONTRES),
  }
}

/** Couleurs des matériaux d'une situation, une fois chacune, dans l'ordre du travail. */
export function teintesDe(situation: Situation, materiauxParId: ReadonlyMap<string, Materiau>): Teinte[] {
  return [...new Set(materiauxDe(situation).flatMap((id) => {
    const materiau = materiauxParId.get(id)
    return materiau ? [apparenceDeLaFamille(materiau.famille).teinte] : []
  }))]
}

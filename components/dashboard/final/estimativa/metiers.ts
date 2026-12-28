import { Building, DoorOpen, Droplets, Fan, Fence, Flame, Grid3x3, Shovel, Trees, Waves, Wrench, type LucideIcon } from 'lucide-react'
import { ALL_TRADES_LIST, TRADE_LABEL_FR, TRADE_LABEL_PT, type Trade } from '@/lib/btp/estimation-materiaux'
import type { TeinteTuile } from '../commun/Etiquettes'
import { FAMILLES } from '../commun/metiers'

type Famille = Exclude<TeinteTuile, 'r'>

/** Famille de couleur de chaque corps d'état, celle des autres modules ; `icone` quand il a la sienne. */
const REPERES: Readonly<Record<Trade, { famille: Famille; icone?: LucideIcon }>> = {
  maconnerie: { famille: 'a' },
  facade: { famille: 'a', icone: Building },
  vrd: { famille: 'a', icone: Shovel },
  terrasse_ext: { famille: 'a' },
  charpente: { famille: 't' },
  couverture: { famille: 't' },
  zinguerie: { famille: 't' },
  etancheite: { famille: 'g' },
  jardin: { famille: 'g', icone: Trees },
  placo: { famille: 'v' },
  isolation: { famille: 'v' },
  menuiserie: { famille: 'v', icone: DoorOpen },
  menuiserie_ext: { famille: 'v', icone: DoorOpen },
  menuiserie_int: { famille: 'v', icone: DoorOpen },
  revetement_sol: { famille: 'v', icone: DoorOpen },
  revetements_sols: { famille: 'v', icone: DoorOpen },
  peinture: { famille: 'p' },
  revetement_mural: { famille: 'p' },
  carrelage: { famille: 'p', icone: Grid3x3 },
  plomberie: { famille: 'b' },
  assainissement: { famille: 'b', icone: Droplets },
  chauffage: { famille: 'b', icone: Flame },
  ventilation: { famille: 'b', icone: Fan },
  climatisation: { famille: 'b', icone: Fan },
  piscine: { famille: 'b', icone: Waves },
  electricite: { famille: 'y' },
  electricite_cfa: { famille: 'y' },
  cloture: { famille: 'm', icone: Fence },
  metallerie: { famille: 'm', icone: Wrench },
}

export const nomDuMetier = (metier: Trade, isPt: boolean): string => (isPt ? TRADE_LABEL_PT : TRADE_LABEL_FR)[metier]

/** Icône et teinte d'un corps d'état ; celles de la rénovation générale pour un ouvrage sorti du catalogue. */
export function reperesDuMetier(metier: Trade | undefined): { icone: LucideIcon; teinte: Famille } {
  const { famille, icone } = metier ? REPERES[metier] : { famille: 'm' as const, icone: undefined }
  return { icone: icone ?? FAMILLES[famille].icone, teinte: famille }
}

/** Part de la couleur de la famille gardée par son premier corps d'état présent, puis par les suivants. */
const FORCES = [100, 62, 38]

/** Une couleur par corps d'état d'un graphique : deux métiers d'une même famille y auraient sinon la même. */
export function couleursDesMetiers(metiers: readonly Trade[]): ReadonlyMap<Trade, string> {
  const dejaVues = new Map<Famille, number>()
  return new Map(metiers.map((metier) => {
    const { famille } = REPERES[metier]
    const rang = dejaVues.get(famille) ?? 0
    dejaVues.set(famille, rang + 1)
    const force = FORCES[Math.min(rang, FORCES.length - 1)]
    const { couleur } = FAMILLES[famille]
    return [metier, force === 100 ? couleur : `color-mix(in srgb, ${couleur} ${force}%, #fff)`]
  }))
}

/** L'analyse d'une description refuse toute la demande si un seul de ces corps d'état y est nommé. */
const INCONNUS_DE_L_ANALYSE = new Set<Trade>(['menuiserie', 'metallerie', 'revetements_sols'])

/** Corps d'état à envoyer à l'analyse, parmi ceux qui ont un ouvrage dans le pays ; rien si tout le catalogue est permis. */
export const metiersPourLAnalyse = (metiers: readonly Trade[] | undefined, avecOuvrages: readonly Trade[]): Trade[] | undefined =>
  metiers?.filter((metier) => avecOuvrages.includes(metier) && !INCONNUS_DE_L_ANALYSE.has(metier))

/** Dans l'ordre du logiciel, les corps d'état permis qui ont au moins un ouvrage dans le catalogue du pays. */
export function metiersAvecOuvrages(permis: readonly Trade[], recettes: readonly { trade: Trade }[]): Trade[] {
  const presents = new Set(recettes.map(({ trade }) => trade))
  return ALL_TRADES_LIST.filter((metier) => permis.includes(metier) && presents.has(metier))
}

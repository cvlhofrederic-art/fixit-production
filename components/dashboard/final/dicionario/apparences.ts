import {
  Bath, BrickWall, BrushCleaning, Building, CloudDrizzle, DoorOpen, Drill, Droplets, FlaskConical, Grid3x3, Hammer, HardHat, House, Layers, LayoutGrid,
  Package, PaintBucket, PaintRoller, Paintbrush, Pipette, Shovel, Sofa, Umbrella, Wrench, Zap, type LucideIcon,
} from 'lucide-react'
import type { ComponentProps } from 'react'
import type { Categorie } from '../commun/Etiquettes'
import type { Filtre } from '../commun/BarreOutils'

/** Teinte d'une famille : celle de ses tuiles, de ses étiquettes et de ses points. */
export type Teinte = NonNullable<Filtre<string>['teinte']>

export interface Apparence { icone: LucideIcon; teinte: Teinte }

/** Un domaine ou une famille ajoutés au dictionnaire sans avoir encore leur icône. */
const AUTRE: Apparence = { icone: Package, teinte: 'm' }

const DOMAINES: Readonly<Record<string, Apparence>> = {
  fachadas: { icone: Building, teinte: 'a' },
  coberturas: { icone: House, teinte: 't' },
  'humidade-interior': { icone: CloudDrizzle, teinte: 'g' },
  'casas-de-banho-cozinhas': { icone: Bath, teinte: 'p' },
  canalizacao: { icone: Droplets, teinte: 'b' },
  'paredes-tetos': { icone: Sofa, teinte: 'v' },
  pavimentos: { icone: LayoutGrid, teinte: 'p' },
  'janelas-portas': { icone: DoorOpen, teinte: 'v' },
  alvenaria: { icone: BrickWall, teinte: 'a' },
  'madeira-metal': { icone: Hammer, teinte: 'm' },
  eletricidade: { icone: Zap, teinte: 'y' },
  'pladur-isolamento': { icone: Layers, teinte: 'v' },
}

const FAMILLES: Readonly<Record<string, Apparence>> = {
  'silicones-mastiques': { icone: Pipette, teinte: 'y' },
  'espatulas-talochas': { icone: Shovel, teinte: 'm' },
  'ferramentas-pintura': { icone: Paintbrush, teinte: 'p' },
  'cimentos-argamassas': { icone: BrickWall, teinte: 'a' },
  'massas-reparacao': { icone: PaintBucket, teinte: 'a' },
  impermeabilizacao: { icone: Umbrella, teinte: 'g' },
  'primarios-tratamentos': { icone: FlaskConical, teinte: 'g' },
  'tintas-vernizes': { icone: PaintRoller, teinte: 'p' },
  'abrasivos-limpeza': { icone: BrushCleaning, teinte: 'm' },
  'ceramica-colas-juntas': { icone: Grid3x3, teinte: 'p' },
  'pavimentos-acessorios': { icone: LayoutGrid, teinte: 'p' },
  canalizacao: { icone: Droplets, teinte: 'b' },
  eletricidade: { icone: Zap, teinte: 'y' },
  fixacoes: { icone: Drill, teinte: 'm' },
  'pladur-isolamento': { icone: Layers, teinte: 'v' },
  'coberturas-caleiras': { icone: House, teinte: 't' },
  'colas-adesivos': { icone: Pipette, teinte: 'y' },
  'protecao-epi': { icone: HardHat, teinte: 'm' },
  'ferramentas-gerais': { icone: Wrench, teinte: 'm' },
}

export const apparenceDuDomaine = (id: string): Apparence => DOMAINES[id] ?? AUTRE
export const apparenceDeLaFamille = (id: string): Apparence => FAMILLES[id] ?? AUTRE

/** Étiquette d'un domaine ou d'une famille, dans la même couleur que sa tuile. */
export const ETIQUETTES: Readonly<Record<Teinte, ComponentProps<typeof Categorie>['teinte']>> = {
  a: 'amber', t: 'teal', b: 'blue', y: 'yellow', v: 'violet', p: 'pink', g: 'green', m: 'grey',
}

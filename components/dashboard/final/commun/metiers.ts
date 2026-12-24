import { Bath, BrickWall, Building, DoorOpen, Droplets, Hammer, HardHat, House, Layers, PaintRoller, Umbrella, Zap, type LucideIcon } from 'lucide-react'
import type { TeinteTuile } from './Etiquettes'

/** Famille d'un métier, par sa teinte ; `autres` quand l'intitulé ne dit pas le métier. */
export type FamilleDeMetier = Exclude<TeinteTuile, 'r'> | 'autres'

export interface Metier {
  icone: LucideIcon
  teinte: TeinteTuile
  famille: FamilleDeMetier
}

/**
 * Un métier se reconnaît aux mots de l'intitulé, en portugais puis en français, sans accents. Le premier trouvé
 * l'emporte : « peinture de façade » est de la peinture. Une espace marque le bord d'un mot.
 */
const METIERS: readonly { icone: LucideIcon; teinte: Exclude<TeinteTuile, 'r'>; mots: readonly string[] }[] = [
  { icone: Umbrella, teinte: 'g', mots: ['impermeab', 'infiltra', 'humidade', 'bolor', 'etanche', 'humidite', 'moisi'] },
  { icone: Layers, teinte: 'v', mots: ['capoto', 'etics', 'isolamento', ' eps ', 'malha', 'isolation', ' ite '] },
  { icone: Bath, teinte: 'p', mots: ['casa de banho', 'casas de banho', 'duche', 'balnear', 'loica', 'sanitari', 'salle de bain', 'salles de bain', 'salle d eau', 'douche', 'sanitaire'] },
  { icone: PaintRoller, teinte: 'p', mots: ['pintura', 'tinta', 'esmalte', 'peinture'] },
  { icone: House, teinte: 't', mots: ['caleira', 'cobertura', 'telha', 'beirad', 'tela asf', 'sandwich', 'gouttiere', 'couverture', 'toiture', 'tuile', 'zinguerie', 'bac acier'] },
  { icone: Building, teinte: 'a', mots: ['fachada', 'facade', 'varanda', 'ravalement', 'balcon'] },
  { icone: Layers, teinte: 'v', mots: ['pladur', ' teto', 'divisori', 'placo', 'plafond', 'cloison'] },
  { icone: DoorOpen, teinte: 'v', mots: ['pavimento ', 'soalho', 'caixilh', 'carpint', 'cozinha', ' porta', 'janela', ' estore', 'persiana', 'fechadura', 'parquet', 'plancher', 'menuiserie', 'cuisine', ' porte ', ' portes ', 'fenetre', ' volet', 'serrure'] },
  { icone: Zap, teinte: 'y', mots: ['eletric', 'tomada', 'quadro', 'ilumina', 'electri', 'eclairage'] },
  { icone: Droplets, teinte: 'b', mots: ['canaliz', ' agua', 'esgoto', 'torneira', 'plomberie', 'canalisation', 'assainissement', 'robinet'] },
  { icone: BrickWall, teinte: 'a', mots: ['muro', 'alvenaria', 'estrutura', 'betao', 'tijolo', 'calceta', ' laje', ' patio', 'pavimentacao', 'logradouro', ' mur ', ' murs ', 'muret', 'maconnerie', 'structure', 'beton', 'brique', 'parpaing', ' dalle', 'terrasse', 'pavage', 'fondation'] },
  { icone: Hammer, teinte: 'm', mots: ['remodela', 'reabilita', 'apartamento', ' loja', 'requalifica', 'renovation', 'rehabilitation', 'amenagement', 'appartement', 'boutique', 'magasin'] },
]

/** Minuscules sans accents, un mot séparé des autres par une seule espace. */
const enMots = (texte: string): string =>
  ` ${texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('œ', 'oe').replace(/[^a-z0-9]+/g, ' ')} `

/** Métier d'un chantier, d'un devis ou d'un lot, d'après son intitulé : une icône et une teinte. */
export function metierDe(intitule: string): Metier {
  const texte = enMots(intitule)
  const metier = METIERS.find(({ mots }) => mots.some((mot) => texte.includes(mot)))
  return metier ? { icone: metier.icone, teinte: metier.teinte, famille: metier.teinte } : { icone: HardHat, teinte: 'y', famille: 'autres' }
}

import {
  Bath, BrickWall, Building, Construction, DoorOpen, Droplets, Fan, Hammer, HardHat, House, Layers, PaintRoller, ShieldCheck, Truck,
  Umbrella, Warehouse, Wrench, Zap, type LucideIcon,
} from 'lucide-react'
import type { TeinteTuile } from './Etiquettes'

/** Famille d'un métier, par sa teinte ; `autres` quand l'intitulé ne dit pas le métier. */
export type FamilleDeMetier = Exclude<TeinteTuile, 'r'> | 'autres'

/** Nom, icône et couleurs de chaque famille. `couleur` : celle de ses barres et de sa part d'un anneau. */
export const FAMILLES: Readonly<Record<FamilleDeMetier, { icone: LucideIcon; teinte: TeinteTuile; couleur: string; pt: string; fr: string }>> = {
  a: { icone: BrickWall, teinte: 'a', couleur: '#F08A24', pt: 'Alvenaria e fachadas', fr: 'Maçonnerie et façades' },
  t: { icone: House, teinte: 't', couleur: '#14A697', pt: 'Cobertura', fr: 'Couverture' },
  b: { icone: Droplets, teinte: 'b', couleur: '#3B82F6', pt: 'Canalização', fr: 'Plomberie' },
  y: { icone: Zap, teinte: 'y', couleur: '#FFD200', pt: 'Eletricidade', fr: 'Électricité' },
  v: { icone: Layers, teinte: 'v', couleur: '#8B5CF6', pt: 'Interiores e isolamento', fr: 'Intérieurs et isolation' },
  p: { icone: PaintRoller, teinte: 'p', couleur: '#EC4899', pt: 'Pintura e casas de banho', fr: 'Peinture et salles de bains' },
  g: { icone: Umbrella, teinte: 'g', couleur: '#22A050', pt: 'Impermeabilização', fr: 'Étanchéité' },
  m: { icone: Hammer, teinte: 'm', couleur: '#9A9A92', pt: 'Remodelação geral', fr: 'Rénovation générale' },
  autres: { icone: HardHat, teinte: 'm', couleur: '#4D4D4A', pt: 'Outros trabalhos', fr: 'Autres travaux' },
}

export interface Metier {
  icone: LucideIcon
  teinte: TeinteTuile
  famille: FamilleDeMetier
}

/**
 * Un métier se reconnaît aux mots de l'intitulé, en portugais puis en français, sans accents. Le premier trouvé
 * l'emporte : « peinture de façade » est de la peinture. Une espace marque le bord d'un mot : « fornecimento » n'est pas
 * du ciment. En tête, ce qui n'est pas un métier (assurance, véhicule, local loué) et les matériaux.
 */
const METIERS: readonly { icone: LucideIcon; teinte: Exclude<TeinteTuile, 'r'>; mots: readonly string[] }[] = [
  { icone: ShieldCheck, teinte: 't', mots: ['seguro', 'assurance'] },
  { icone: Truck, teinte: 'b', mots: ['renting', 'carrinha', 'viatura', 'location longue duree', 'fourgon', 'camionnette', 'vehicule'] },
  { icone: Warehouse, teinte: 'p', mots: ['arrendamento', ' bail ', 'contrat de location', 'location de l entrepot', 'location d entrepot', 'location du local', 'location de bureau'] },
  { icone: Fan, teinte: 'b', mots: ['ar condicionado', 'ventila', ' avac ', 'climatiz', 'climatis', ' cvc ', ' vmc '] },
  { icone: Umbrella, teinte: 'g', mots: ['impermeab', 'infiltra', 'humidade', 'bolor', 'etanche', 'humidite', 'moisi'] },
  { icone: House, teinte: 't', mots: ['tela asf', 'membrane bitum'] },
  { icone: Umbrella, teinte: 'g', mots: ['membrana', 'poliuret', 'primario', 'membrane', 'polyurethane', 'primaire acryl', 'primaire aqueux', 'primaire bitum', 'primaire epoxy', 'primaire fixat', 'primaire d accrochage'] },
  { icone: Layers, teinte: 'v', mots: ['gesso', 'perfil metal', 'placa', 'malha de fibra', 'platre', 'profile metal', ' plaque', 'plaquiste'] },
  { icone: BrickWall, teinte: 'a', mots: ['argamassa', ' cimento', 'fibrocimento', 'microcimento', 'betuminoso', ' brita', 'tout venant', 'mortier', ' ciment', 'fibrociment', 'colle flexible', 'colle a carrelage', ' colle c2', ' enrobe', 'gravier'] },
  { icone: Hammer, teinte: 'm', mots: ['demoli', 'desmont', 'remocao', 'demontage', 'desamiant'] },
  { icone: Construction, teinte: 'a', mots: ['andaime', 'echafaud'] },
  { icone: Wrench, teinte: 'm', mots: ['guarda corpos', 'serralh', 'linha de vida', 'garde corps', 'serrurerie', 'metallerie', 'ligne de vie'] },
  { icone: Layers, teinte: 'v', mots: ['capoto', 'etics', 'isolamento', ' eps ', 'malha', 'isolation', ' ite ', ' pse ', 'treillis'] },
  // Avant la salle de bains (« loiça ») et la cuisine : l'évier qui fuit est de la plomberie, où qu'il soit.
  { icone: Droplets, teinte: 'b', mots: ['lava loica', 'fuite sous l evier', 'fuite d evier', 'fuite a l evier', 'fuite de l evier'] },
  { icone: Bath, teinte: 'p', mots: ['casa de banho', 'casas de banho', 'duche', 'balnear', 'vestiaire', 'loica', 'sanitari', 'salle de bain', 'salles de bain', 'salle d eau', 'douche', 'sanitaire'] },
  { icone: PaintRoller, teinte: 'p', mots: ['pintura', 'tinta', 'esmalte', 'peinture', 'peindre'] },
  { icone: House, teinte: 't', mots: ['caleira', 'cobertura', 'telha', 'beirad', 'sandwich', 'gouttiere', 'couverture', 'couvreur', 'toiture', 'tuile', 'zinguerie', 'bac acier'] },
  { icone: Building, teinte: 'a', mots: ['fachada', 'facade', 'varanda', 'ravalement', 'balcon'] },
  { icone: Layers, teinte: 'v', mots: ['pladur', ' teto', 'divisori', 'interiores', 'placo', 'plafond', 'cloison', ' interieurs '] },
  { icone: DoorOpen, teinte: 'v', mots: ['pavimento ', 'soalho', 'caixilh', 'carpint', 'cozinha', ' porta', 'janela', ' estore', 'persiana', 'fechadura', 'parquet', 'plancher', ' sol ', 'menuiserie', 'cuisine', ' porte ', ' portes ', 'fenetre', ' volet', 'serrure'] },
  { icone: Zap, teinte: 'y', mots: ['eletric', 'tomada', 'quadro', 'ilumina', 'luminaria', 'candeeiro', 'electri', ' prises ', ' prise simple', ' prise encastree', ' tableau ', 'eclairage', 'luminaire'] },
  { icone: Droplets, teinte: 'b', mots: ['canaliz', ' fuga ', ' fuite ', ' agua', 'esgoto', 'torneira', 'plombi', 'plomberie', 'canalisation', 'assainissement', 'robinet', 'mitigeur', 'debouchage d evac', 'reseau d eau', 'reseaux d eau', 'fuite d eau', 'raccordement de l eau', 'eaux pluviales', 'eaux usees'] },
  { icone: BrickWall, teinte: 'a', mots: ['muro', 'alvenaria', 'estrutura', 'betao', 'tijolo', 'calceta', ' laje', ' patio', 'pavimentacao', 'logradouro', 'escavac', 'fundac', ' mur de ', ' mur d ', ' mur en ', ' mur porteur', ' d un mur ', 'muret', 'soutenement', 'maconnerie', 'structure', 'charpente', 'ossature', ' beton ', ' brique', 'parpaing', ' dalle', ' terrasse ', 'terrassement', 'pavage', 'fondation'] },
  { icone: Hammer, teinte: 'm', mots: ['remodela', 'reabilita', 'apartamento', ' loja', 'requalifica', 'renovac', 'renovation', 'rehabilitation', 'amenagement', 'appartement', 'boutique', 'magasin', 'evacuation des gravats'] },
]

/** Minuscules sans accents, un mot séparé des autres par une seule espace. */
export const enMots = (texte: string): string =>
  ` ${texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('œ', 'oe').replace(/[^a-z0-9]+/g, ' ')} `

/** Métier d'un chantier, d'un devis ou d'un lot, d'après son intitulé : une icône et une teinte. */
export function metierDe(intitule: string): Metier {
  const texte = enMots(intitule)
  const metier = METIERS.find(({ mots }) => mots.some((mot) => texte.includes(mot)))
  return metier ? { icone: metier.icone, teinte: metier.teinte, famille: metier.teinte } : { icone: HardHat, teinte: 'y', famille: 'autres' }
}

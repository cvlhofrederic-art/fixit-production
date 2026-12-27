import type { EstimationResult, Geometry, Recipe } from '@/lib/estimation-materiaux'
import type { Country } from '@/lib/config/companyTypes'
import { getDefaultCategoriesFromNaf } from '@/lib/naf-to-categories'

/** Corps d'état d'une recette. */
export type Trade = Recipe['trade']

/** Ce que la fiche du compte dit de ses métiers. */
export interface MetiersDuCompte {
  categories?: string[] | null
  specialite?: string | null
  naf_code?: string | null
}

/** Ouvrage ajouté au chantier, avec ses dimensions. */
export interface ProjectItem {
  uid: string
  recipeId: string
  recipeName: string
  recipeTrade: Trade
  geometry: Geometry
  label?: string
  dimsLabel: string
  /** Trouvé par l'analyse de la description, et pas retouché depuis. */
  parAnalyse?: boolean
}

export const ALL_TRADES_LIST: Trade[] = [
  'maconnerie', 'placo', 'peinture', 'carrelage', 'charpente', 'couverture',
  'zinguerie', 'etancheite', 'isolation', 'facade', 'menuiserie_ext',
  'menuiserie_int', 'revetement_sol', 'revetement_mural', 'plomberie',
  'chauffage', 'ventilation', 'climatisation', 'electricite', 'electricite_cfa',
  'vrd', 'assainissement', 'cloture', 'terrasse_ext', 'jardin', 'piscine',
  'menuiserie', 'metallerie', 'revetements_sols',
]

/** Noms des corps d'état à l'écran. */
export const TRADE_LABEL_FR: Readonly<Record<Trade, string>> = {
  maconnerie: 'Maçonnerie',
  placo: 'Placo',
  peinture: 'Peinture',
  carrelage: 'Carrelage',
  charpente: 'Charpente bois',
  couverture: 'Couverture',
  zinguerie: 'Zinguerie',
  etancheite: 'Étanchéité',
  isolation: 'Isolation thermique',
  facade: 'Façade / bardage',
  menuiserie_ext: 'Menuiseries extérieures',
  menuiserie_int: 'Menuiseries intérieures',
  revetement_sol: 'Revêtements de sol',
  revetement_mural: 'Revêtements muraux',
  plomberie: 'Plomberie sanitaire',
  chauffage: 'Chauffage',
  ventilation: 'Ventilation VMC',
  climatisation: 'Climatisation',
  electricite: 'Électricité',
  electricite_cfa: 'Courants faibles',
  vrd: 'Terrassement / VRD',
  assainissement: 'Assainissement',
  cloture: 'Clôtures & portails',
  terrasse_ext: 'Terrasses extérieures',
  jardin: 'Espaces verts',
  piscine: 'Piscine & spa',
  menuiserie: 'Menuiserie',
  metallerie: 'Métallerie / Ferronnerie',
  revetements_sols: 'Revêtements de sols',
}

export const TRADE_LABEL_PT: Readonly<Record<Trade, string>> = {
  maconnerie: 'Alvenaria',
  placo: 'Pladur',
  peinture: 'Pintura',
  carrelage: 'Azulejo',
  charpente: 'Carpintaria de estrutura',
  couverture: 'Cobertura',
  zinguerie: 'Zincaria',
  etancheite: 'Impermeabilização',
  isolation: 'Isolamento térmico',
  facade: 'Fachada / revestimento',
  menuiserie_ext: 'Caixilharias exteriores',
  menuiserie_int: 'Carpintaria interior',
  revetement_sol: 'Revestimentos de piso',
  revetement_mural: 'Revestimentos de parede',
  plomberie: 'Canalização',
  chauffage: 'Aquecimento',
  ventilation: 'Ventilação VMC',
  climatisation: 'Ar condicionado',
  electricite: 'Eletricidade',
  electricite_cfa: 'Correntes fracas',
  vrd: 'Terraplanagem / Redes',
  assainissement: 'Saneamento',
  cloture: 'Vedações e portões',
  terrasse_ext: 'Terraços exteriores',
  jardin: 'Jardim',
  piscine: 'Piscina e spa',
  menuiserie: 'Carpintaria',
  metallerie: 'Serralharia / Ferragem',
  revetements_sols: 'Pavimentos',
}

/** Une rénovation couvre ces corps d'état ; les autres métiers se déclarent un par un. */
const RENOVATION_TRADES: Trade[] = [
  'maconnerie', 'placo', 'peinture', 'electricite', 'plomberie', 'facade',
  'couverture', 'charpente', 'zinguerie',
]
const CATEGORIES_RENOVATION = new Set(['renovation', 'rénovation', 'petits-travaux', 'divers', 'tce'])

const CATEGORY_TO_TRADES: Record<string, Trade[]> = {
  maconnerie: ['maconnerie', 'vrd'],
  electricite: ['electricite', 'electricite_cfa'],
  plomberie: ['plomberie', 'assainissement'],
  chauffage: ['chauffage', 'ventilation'],
  climatisation: ['climatisation', 'ventilation'],
  peinture: ['peinture', 'revetement_mural', 'facade'],
  menuiserie: ['menuiserie', 'menuiserie_int', 'menuiserie_ext'],
  metallerie: ['metallerie', 'cloture'],
  serrurerie: ['metallerie', 'cloture'],
  carrelage: ['carrelage', 'revetement_sol', 'revetements_sols'],
  plaquiste: ['placo', 'isolation'],
  toiture: ['couverture', 'charpente', 'zinguerie', 'etancheite'],
  'espaces-verts': ['jardin', 'terrasse_ext'],
  isolation: ['isolation', 'facade'],
}

const metiersDeCategorie = (categorie: string | null): Trade[] => {
  // Une fiche abîmée peut contenir une catégorie vide.
  const cle = String(categorie).toLowerCase().trim()
  return CATEGORIES_RENOVATION.has(cle) ? RENOVATION_TRADES : CATEGORY_TO_TRADES[cle] ?? []
}

/** Corps d'état du compte : ses catégories, sinon sa spécialité, sinon son code NAF. Aucun reconnu : tout le catalogue. */
export function metiersDuCompte(compte: MetiersDuCompte | null | undefined): Trade[] | undefined {
  let categories: string[] = []
  if (Array.isArray(compte?.categories) && compte.categories.length > 0) categories = compte.categories
  else if (compte?.specialite) categories = [compte.specialite]
  else if (compte?.naf_code) categories = getDefaultCategoriesFromNaf(compte.naf_code)
  const metiers = [...new Set(categories.flatMap(metiersDeCategorie))]
  return metiers.length > 0 ? metiers : undefined
}

/** Nombre écrit à la française, au plus `decimals` décimales : la virgule est la même dans les deux pays. */
export function fr(n: number, decimals = 2): string {
  return n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: decimals })
}

function dimensionsDuVolume(geo: Geometry, epaisseur: string): string {
  if (geo.length && geo.width && geo.thickness !== undefined)
    return `${fr(geo.length, 1)} × ${fr(geo.width, 1)} m · ${epaisseur} ${fr(geo.thickness * 100, 0)} cm`
  if (geo.area && geo.thickness !== undefined)
    return `${fr(geo.area, 1)} m² · ${epaisseur} ${fr(geo.thickness * 100, 0)} cm`
  return geo.volume === undefined ? '' : `${fr(geo.volume, 2)} m³`
}

function dimensionsDeLaSurface(geo: Geometry): string {
  if (geo.area !== undefined) return `${fr(geo.area, 1)} m²`
  return geo.length && geo.width ? `${fr(geo.length, 1)} × ${fr(geo.width, 1)} m` : ''
}

function dimensionsDuMur(geo: Geometry, ouvertures: string): string {
  const parts: string[] = []
  if (geo.length && geo.height) parts.push(`${fr(geo.length, 1)} × ${fr(geo.height, 1)} m`)
  else if (geo.area) parts.push(`${fr(geo.area, 1)} m²`)
  if (geo.openings && geo.openings > 0) parts.push(`${ouvertures} ${fr(geo.openings, 1)} m²`)
  return parts.join(' · ')
}

/** Dimensions d'un ouvrage ajouté, en une ligne. */
export function buildDimsLabel(recipe: Recipe, geo: Geometry, isPt = false): string {
  switch (recipe.geometryMode) {
    case 'volume': return dimensionsDuVolume(geo, isPt ? 'espessura' : 'épaisseur')
    case 'area': return dimensionsDeLaSurface(geo)
    case 'area_minus_openings': return dimensionsDuMur(geo, isPt ? 'aberturas' : 'ouvertures')
    case 'length': return `${fr(geo.length ?? geo.perimeter ?? 0, 1)} ml`
    case 'count': return `${geo.count ?? 0} u`
  }
}

/** Référence montrée en premier : la norme portugaise pour une société au Portugal, le DTU en France. */
export function firstDTU(refs: string[], pays: Country): string {
  const debuts = pays === 'PT' ? ['NP', 'LNEC', 'DTU', 'NF'] : ['DTU', 'NF']
  for (const debut of debuts) {
    const trouvee = refs.find((r) => r.startsWith(debut))
    if (trouvee) return trouvee
  }
  return refs[0] || '—'
}

/** Épaisseurs prévues par la norme de l'ouvrage, à montrer sous le champ. */
export function indicationEpaisseur(recipe: Recipe, isPt: boolean): string | null {
  const { minThickness, maxThickness } = recipe.constraints ?? {}
  const cm = (metres: number) => fr(metres * 100, 0)
  const norme = recipe.dtuReferences[0]?.code
  const suite = norme ? ` cm (${norme})` : ' cm'
  if (minThickness !== undefined && maxThickness !== undefined) return `entre ${cm(minThickness)} ${isPt ? 'e' : 'et'} ${cm(maxThickness)}${suite}`
  if (minThickness !== undefined) return `${isPt ? 'mín.' : 'min'} ${cm(minThickness)}${suite}`
  if (maxThickness !== undefined) return `${isPt ? 'máx.' : 'max'} ${cm(maxThickness)}${suite}`
  return null
}

const STRUCTURES = ['charpente-traditionnelle', 'charpente-fermettes']
const TERRASSES = ['terrasse-bois-plots', 'terrasse-carrelage-ext', 'terrasse-composite-wpc']
const PISCINE_SANS_PLAGE = {
  complementRecipeIds: TERRASSES,
  messageFr: 'Piscine sans plage périphérique — terrasse 1-2 m à prévoir séparément',
  messagePt: 'Piscina sem pavimento periférico: prever separadamente um terraço de 1 a 2 m',
}

/** Un ouvrage en appelle souvent un autre : alerte si aucun de ses compléments n'est dans le chantier. */
const COHERENCE_RULES: Array<{ triggerRecipeId: string; complementRecipeIds: string[]; messageFr: string; messagePt: string }> = [
  {
    triggerRecipeId: 'mur-parpaing-20',
    complementRecipeIds: ['semelle-filante-ba'],
    messageFr: 'Mur parpaing extérieur sans fondation — semelle filante BA attendue',
    messagePt: 'Parede exterior em blocos sem fundação: prever uma sapata corrida em betão armado',
  },
  {
    triggerRecipeId: 'mur-parpaing-20',
    complementRecipeIds: ['enduit-ext-monocouche', 'enduit-ext-multicouche'],
    messageFr: 'Mur parpaing sans enduit extérieur — finition façade à prévoir',
    messagePt: 'Parede em blocos sem reboco exterior: prever o acabamento da fachada',
  },
  {
    triggerRecipeId: 'couv-tuile-tc-emboitement',
    complementRecipeIds: [...STRUCTURES, 'mob-murs'],
    messageFr: 'Couverture tuile sans charpente — structure porteuse manquante',
    messagePt: 'Cobertura em telha sem estrutura: falta a estrutura de suporte',
  },
  {
    triggerRecipeId: 'couv-tuile-beton',
    complementRecipeIds: [...STRUCTURES, 'mob-murs'],
    messageFr: 'Couverture tuile béton sans charpente — structure porteuse manquante',
    messagePt: 'Cobertura em telha de betão sem estrutura: falta a estrutura de suporte',
  },
  {
    triggerRecipeId: 'couv-ardoise-naturelle',
    complementRecipeIds: STRUCTURES,
    messageFr: 'Couverture ardoise sans charpente — structure porteuse manquante',
    messagePt: 'Cobertura em ardósia sem estrutura: falta a estrutura de suporte',
  },
  {
    triggerRecipeId: 'pac-air-eau',
    complementRecipeIds: ['plancher-chauffant-hydraulique', 'radiateur-acier-panneau', 'radiateur-eau-chaude'],
    messageFr: 'PAC air/eau sans émetteurs — radiateurs ou plancher chauffant attendus',
    messagePt: 'Bomba de calor ar/água sem emissores: prever radiadores ou piso radiante',
  },
  { triggerRecipeId: 'piscine-coque-polyester', ...PISCINE_SANS_PLAGE },
  { triggerRecipeId: 'piscine-beton-banche', ...PISCINE_SANS_PLAGE },
]

/** Ouvrages complémentaires qui manquent au chantier calculé. */
export function deriveCoherenceAlerts(result: Pick<EstimationResult, 'items'>, isPt: boolean): string[] {
  const presents = new Set(result.items.map((i) => i.recipeId))
  return COHERENCE_RULES
    .filter((regle) => presents.has(regle.triggerRecipeId) && !regle.complementRecipeIds.some((id) => presents.has(id)))
    .map((regle) => (isPt ? regle.messagePt : regle.messageFr))
}

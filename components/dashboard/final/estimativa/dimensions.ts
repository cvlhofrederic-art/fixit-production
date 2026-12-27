import type { Geometry, Recipe } from '@/lib/estimation-materiaux'
import type { Faute } from '../commun/useSaisie'
import { INSECABLE } from '../commun/formats'
import { dire, quantite, type Mots } from './textes'

export type Dimension =
  | 'surface' | 'longueur' | 'largeur' | 'hauteur' | 'epaisseur' | 'volume' | 'ouvertures' | 'perimetre' | 'couches' | 'nombre'

/** Ce que l'utilisateur a tapé, avant tout contrôle. */
export type SaisieOuvrage = Record<Dimension | 'etiquette', string>

export interface ChampDeDimension {
  nom: Dimension
  /** Le calcul se fait sans : le moteur a une valeur habituelle, ou ne compte pas ce qui en dépend. */
  facultatif?: boolean
}

interface Reperes {
  nom: Mots
  /** « Indiquez la longueur » : le nom, avec son article, dans une phrase. */
  article: Mots
  unite: Mots
  /** Place de la valeur dans la géométrie du moteur, en mètres sauf l'épaisseur, saisie en centimètres. */
  cle: Exclude<keyof Geometry, 'tileFormatCm'>
  entier?: boolean
}

const EN_METRES: Mots = { fr: 'm', pt: 'm' }
const EN_M2: Mots = { fr: 'm²', pt: 'm²' }
const SANS_UNITE: Mots = { fr: '', pt: '' }

export const DIMENSIONS: Readonly<Record<Dimension, Reperes>> = {
  surface: { nom: { fr: 'Surface', pt: 'Superfície' }, article: { fr: 'la surface', pt: 'a superfície' }, unite: EN_M2, cle: 'area' },
  longueur: { nom: { fr: 'Longueur', pt: 'Comprimento' }, article: { fr: 'la longueur', pt: 'o comprimento' }, unite: EN_METRES, cle: 'length' },
  largeur: { nom: { fr: 'Largeur', pt: 'Largura' }, article: { fr: 'la largeur', pt: 'a largura' }, unite: EN_METRES, cle: 'width' },
  hauteur: { nom: { fr: 'Hauteur', pt: 'Altura' }, article: { fr: 'la hauteur', pt: 'a altura' }, unite: EN_METRES, cle: 'height' },
  epaisseur: { nom: { fr: 'Épaisseur', pt: 'Espessura' }, article: { fr: "l'épaisseur", pt: 'a espessura' }, unite: { fr: 'cm', pt: 'cm' }, cle: 'thickness' },
  volume: { nom: { fr: 'Volume', pt: 'Volume' }, article: { fr: 'le volume', pt: 'o volume' }, unite: { fr: 'm³', pt: 'm³' }, cle: 'volume' },
  ouvertures: { nom: { fr: 'Ouvertures', pt: 'Aberturas' }, article: { fr: 'les ouvertures', pt: 'as aberturas' }, unite: EN_M2, cle: 'openings' },
  perimetre: { nom: { fr: 'Périmètre', pt: 'Perímetro' }, article: { fr: 'le périmètre', pt: 'o perímetro' }, unite: EN_METRES, cle: 'perimeter' },
  couches: { nom: { fr: 'Couches', pt: 'Demãos' }, article: { fr: 'le nombre de couches', pt: 'o número de demãos' }, unite: SANS_UNITE, cle: 'coats', entier: true },
  nombre: { nom: { fr: 'Nombre', pt: 'Quantidade' }, article: { fr: 'le nombre', pt: 'a quantidade' }, unite: { fr: 'u', pt: 'un' }, cle: 'count', entier: true },
}
/** Ordre des champs, et des dimensions d'un ouvrage écrites en une ligne. */
const ORDRE = Object.keys(DIMENSIONS) as Dimension[]

/** Le moteur lit la surface ou le volume avant les côtés : ceux-ci ne se montrent seuls que s'ils donnent la même mesure, à 1 % près. */
function donnent(mesure: number | undefined, ...cotes: (number | undefined)[]): boolean {
  const produit = cotes.reduce<number>((total, cote) => total * (cote ?? 0), 1)
  return produit > 0 && (mesure === undefined || Math.abs(produit - mesure) <= mesure / 100)
}

/** Un ouvrage trouvé par l'analyse garde les dimensions qu'elle a lues : les champs proposés sont ceux-là. */
function champsDuVolume({ volume, area, length, width, thickness }: Geometry): Dimension[] {
  if (donnent(volume, length, width, thickness)) return ['longueur', 'largeur', 'epaisseur']
  if (volume) return ['volume']
  return area ? ['surface', 'epaisseur'] : ['longueur', 'largeur', 'epaisseur']
}

function champsDeLaSurface({ area, length, width, height }: Geometry, auPerimetre: boolean): Dimension[] {
  if (donnent(area, length, width) && (auPerimetre || !area)) return ['longueur', 'largeur']
  if (area && auPerimetre && length && width) return ['surface', 'longueur', 'largeur']
  if (area) return ['surface']
  if (length && height) return ['longueur', 'hauteur']
  // Le moteur tire le périmètre de la longueur et de la largeur ; la surface seule laisserait ces matériaux à zéro.
  return auPerimetre ? ['longueur', 'largeur'] : ['surface']
}

function champsDuMur({ area, length, width, height }: Geometry): Dimension[] {
  if (donnent(area, length, height)) return ['longueur', 'hauteur']
  if (area) return ['surface']
  return length && width ? ['longueur', 'largeur'] : ['longueur', 'hauteur']
}

/** Champs à remplir pour un ouvrage : ceux de sa mesure, puis ceux dont un de ses matériaux dépend. */
export function champsDe({ geometryMode, materials }: Recipe, deja: Geometry = {}): ChampDeDimension[] {
  const besoins = new Set(materials.map(({ geometryMultiplier }) => geometryMultiplier))
  const auPerimetre = besoins.has('perimeter')
  const mesure: Record<Recipe['geometryMode'], () => Dimension[]> = {
    volume: () => champsDuVolume(deja),
    area: () => champsDeLaSurface(deja, auPerimetre),
    area_minus_openings: () => champsDuMur(deja),
    length: () => ['longueur'],
    count: () => ['nombre'],
  }
  const champs = new Map<Dimension, ChampDeDimension>(mesure[geometryMode]().map((nom) => [nom, { nom }]))
  const ajouter = (nom: Dimension, facultatif = false) => { if (!champs.has(nom)) champs.set(nom, { nom, facultatif }) }
  if (besoins.has('height')) ajouter('hauteur')
  if (besoins.has('thickness')) ajouter('epaisseur')
  if (besoins.has('coats')) ajouter('couches', true)
  if (geometryMode === 'area_minus_openings') ajouter('ouvertures', true)
  if (auPerimetre && (deja.perimeter || !(champs.has('longueur') && champs.has('largeur')))) ajouter('perimetre', true)
  return ORDRE.flatMap((nom) => champs.get(nom) ?? [])
}

const SAISIE_VIDE: SaisieOuvrage = {
  etiquette: '', longueur: '', largeur: '', hauteur: '', epaisseur: '', surface: '', volume: '', ouvertures: '', perimetre: '', couches: '', nombre: '',
}

/** Saisie de départ : vide pour un nouvel ouvrage, ses dimensions pour un ouvrage à modifier. */
export function saisieDe(geometrie: Geometry = {}, etiquette = ''): SaisieOuvrage {
  const saisie = { ...SAISIE_VIDE, etiquette }
  for (const nom of ORDRE) {
    const valeur = geometrie[DIMENSIONS[nom].cle]
    if (valeur !== undefined) saisie[nom] = ecrireValeur(nom, valeur)
  }
  // Une longueur donnée par son seul périmètre : le moteur la compte ainsi.
  if (!saisie.longueur && !saisie.surface && saisie.perimetre) saisie.longueur = saisie.perimetre
  return saisie
}

/** Mètres en centimètres sans reste : 0,07 m vaut 7 cm, pas 7,000000000000001. */
const ecrireValeur = (nom: Dimension, valeur: number): string => String(nom === 'epaisseur' ? Math.round(valeur * 10_000) / 100 : valeur)

const lireNombre = (texte: string): number | undefined => {
  const valeur = Number.parseFloat(texte.replace(',', '.'))
  return Number.isFinite(valeur) ? valeur : undefined
}

/** Dimensions déjà tapées et utilisables, pour le croquis et les quantités en direct. */
export function geometrieEnCours(champs: readonly ChampDeDimension[], saisie: SaisieOuvrage): Geometry {
  const geometrie: Geometry = {}
  for (const { nom } of champs) {
    const valeur = lireNombre(saisie[nom])
    if (valeur !== undefined && valeur > 0) geometrie[DIMENSIONS[nom].cle] = nom === 'epaisseur' ? valeur / 100 : valeur
  }
  return geometrie
}

/** Surface de l'ouvrage, ouvertures déduites ; rien tant que ses côtés manquent. */
export function surfaceDe({ area, length, width, height, openings = 0 }: Geometry): number | undefined {
  const autreCote = width ?? height
  const brute = area ?? (length && autreCote ? length * autreCote : undefined)
  return brute === undefined ? undefined : Math.max(0, brute - openings)
}

/** Ce qui rend un nombre inutilisable, dit après le nom de sa dimension. */
const DEFAUTS = {
  illisible: { fr: 'nombre illisible', pt: 'número ilegível' },
  tropPetit: { fr: 'indiquez un nombre supérieur à zéro', pt: 'indique um número acima de zero' },
  decimal: { fr: 'indiquez un nombre entier', pt: 'indique um número inteiro' },
} satisfies Record<string, Mots>

const direLeDefaut = (nom: Dimension, defaut: keyof typeof DEFAUTS, isPt: boolean): string => (
  `${dire(DIMENSIONS[nom].nom, isPt)}${isPt ? ': ' : ' : '}${dire(DEFAUTS[defaut], isPt)}.`)

function defautDuNombre(nom: Dimension, valeur: number): keyof typeof DEFAUTS | undefined {
  // Pas d'ouverture : zéro se comprend. Partout ailleurs, il viderait le calcul.
  if (valeur < 0 || (valeur === 0 && nom !== 'ouvertures')) return 'tropPetit'
  return DIMENSIONS[nom].entier && !Number.isInteger(valeur) ? 'decimal' : undefined
}

function fauteDuChamp({ nom, facultatif = false }: ChampDeDimension, saisie: SaisieOuvrage, illisible: (nom: Dimension) => boolean, isPt: boolean): string | undefined {
  if (illisible(nom)) return direLeDefaut(nom, 'illisible', isPt)
  const valeur = lireNombre(saisie[nom])
  if (valeur === undefined && facultatif) return undefined
  if (valeur === undefined) return `${isPt ? 'Indique' : 'Indiquez'} ${dire(DIMENSIONS[nom].article, isPt)}.`
  const defaut = defautDuNombre(nom, valeur)
  return defaut && direLeDefaut(nom, defaut, isPt)
}

/** Première faute de la saisie, dans l'ordre des champs. */
export function fauteDe(champs: readonly ChampDeDimension[], saisie: SaisieOuvrage, illisible: (nom: Dimension) => boolean, isPt: boolean): Faute<SaisieOuvrage> | undefined {
  for (const champ of champs) {
    const message = fauteDuChamp(champ, saisie, illisible, isPt)
    if (message) return { champ: champ.nom, message }
  }
  if (surfaceDe(geometrieEnCours(champs, saisie)) !== 0) return undefined
  return { champ: 'ouvertures', message: isPt ? 'As aberturas ocupam toda a superfície.' : 'Les ouvertures prennent toute la surface.' }
}

/** « Longueur 6 m · Largeur 4 m · Épaisseur 15 cm » : ce que le calcul retient, comme sur la fiche de l'ouvrage. */
export function dimensionsEcrites(recette: Recipe | undefined, geometrie: Geometry, isPt: boolean): string {
  const retenus = recette ? champsDe(recette, geometrie).map(({ nom }) => nom) : ORDRE
  return retenus.flatMap((nom) => {
    const valeur = geometrie[DIMENSIONS[nom].cle] ?? (nom === 'longueur' ? geometrie.perimeter : undefined)
    return valeur ? [dimensionEcrite(nom, valeur, isPt)] : []
  }).join(' · ')
}

function dimensionEcrite(nom: Dimension, valeur: number, isPt: boolean): string {
  if (nom === 'couches' && !isPt) return `${valeur} ${valeur > 1 ? 'couches' : 'couche'}`
  const { nom: libelle, unite } = DIMENSIONS[nom]
  const ecrite = quantite(nom === 'epaisseur' ? valeur * 100 : valeur)
  return `${dire(libelle, isPt)} ${[ecrite, dire(unite, isPt)].filter(Boolean).join(INSECABLE)}`
}

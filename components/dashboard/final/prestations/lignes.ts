import {
  BrickWall, Construction, Container, DoorOpen, Droplets, Forklift, Hammer, HardHat, House, Landmark, Layers, Package, PaintRoller,
  ShieldCheck, Umbrella, Wrench, Zap, type LucideIcon,
} from 'lucide-react'
import { libelleLot, type ContenuSaisie, type FourchettePrix, type LotPrestation, type TypePrestation } from '@/lib/btp/prestations'
import { auCentime } from '@/lib/money'
import { avecTva } from '@/lib/prix-client'
import type { TeinteTuile } from '../commun/Etiquettes'
import { euros, INSECABLE, nombre } from '../commun/formats'
import { enMots, type FamilleDeMetier } from '../commun/metiers'

interface Mots { pt: string; fr: string }

/** Les trois vues du catalogue, dans l'ordre du sélecteur. `tipo` : le nom que la feuille du design leur donne dans la fenêtre. */
export const VUES: Readonly<Record<TypePrestation, Mots & {
  tipo: string
  /** Choix de la fenêtre. */
  categorie: Mots
  vide: Mots
  ajouter: Mots
  creee: Mots
  supprimer: Mots
  /** « La prestation X va être supprimée. » */
  article: Mots
  supprimee: Mots
}>> = {
  prest: {
    tipo: 'servico', pt: 'Serviços', fr: 'Prestations', categorie: { pt: 'Serviço (cliente)', fr: 'Prestation (client)' },
    vide: { pt: 'Nenhum serviço neste lote.', fr: 'Aucune prestation dans ce lot.' }, ajouter: { pt: 'Adicionar um serviço', fr: 'Ajouter une prestation' },
    creee: { pt: 'Serviço criado', fr: 'Prestation créée' }, supprimer: { pt: 'Eliminar serviço', fr: 'Supprimer la prestation' },
    article: { pt: 'O serviço', fr: 'La prestation' }, supprimee: { pt: 'vai ser eliminado.', fr: 'va être supprimée.' },
  },
  mat: {
    tipo: 'material', pt: 'Materiais', fr: 'Matériaux', categorie: { pt: 'Material (interno)', fr: 'Matériau (interne)' },
    vide: { pt: 'Nenhum material no catálogo.', fr: 'Aucun matériau dans le catalogue.' }, ajouter: { pt: 'Adicionar um material', fr: 'Ajouter un matériau' },
    creee: { pt: 'Material criado', fr: 'Matériau créé' }, supprimer: { pt: 'Eliminar material', fr: 'Supprimer le matériau' },
    article: { pt: 'O material', fr: 'Le matériau' }, supprimee: { pt: 'vai ser eliminado.', fr: 'va être supprimé.' },
  },
  frais: {
    tipo: 'despesa', pt: 'Despesas diversas', fr: 'Dépenses diverses', categorie: { pt: 'Despesa diversa (interno)', fr: 'Dépense diverse (interne)' },
    vide: { pt: 'Nenhuma despesa diversa no catálogo.', fr: 'Aucune dépense diverse dans le catalogue.' }, ajouter: { pt: 'Adicionar uma despesa', fr: 'Ajouter une dépense' },
    creee: { pt: 'Despesa diversa criada', fr: 'Dépense diverse créée' }, supprimer: { pt: 'Eliminar despesa', fr: 'Supprimer la dépense' },
    article: { pt: 'A despesa', fr: 'La dépense' }, supprimee: { pt: 'vai ser eliminada.', fr: 'va être supprimée.' },
  },
}
export const TYPES: readonly TypePrestation[] = ['prest', 'mat', 'frais']

/** Le navigateur n'a pas gardé le catalogue : rien n'a changé. */
export const NON_ENREGISTRE: Mots = {
  pt: 'Este navegador não conseguiu guardar (armazenamento cheio ou bloqueado): nada foi alterado.',
  fr: "Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : rien n'a été modifié.",
}

// ── Icônes et couleurs ───────────────────────────────────────────────────────

interface HabillageDuLot {
  icone: LucideIcon
  teinte: Exclude<TeinteTuile, 'r'>
  /** Dans l'anneau du catalogue. */
  couleur: string
  /** Nom français de ce design, quand l'écran actuel en a un autre. */
  fr?: string
}

const LOTS = new Map<string, HabillageDuLot>([
  ['gros_oeuvre', { icone: BrickWall, teinte: 'a', couleur: '#F08A24', fr: 'Structure et maçonnerie' }],
  ['couverture', { icone: House, teinte: 't', couleur: '#14A697' }],
  ['plomberie', { icone: Droplets, teinte: 'b', couleur: '#3B82F6' }],
  ['electricite', { icone: Zap, teinte: 'y', couleur: '#FFD200' }],
  ['menuiseries', { icone: DoorOpen, teinte: 'v', couleur: '#8B5CF6', fr: 'Menuiserie et châssis' }],
  ['peinture', { icone: PaintRoller, teinte: 'p', couleur: '#EC4899' }],
])
const LOT_INCONNU: HabillageDuLot = { icone: Wrench, teinte: 'm', couleur: '#9A9A92' }

/** Icône et couleurs d'un lot, par sa clé. */
export const habillageDuLot = (cle: string): HabillageDuLot => LOTS.get(cle) ?? LOT_INCONNU

/** Nom d'un lot, dans la langue de l'écran. */
export const nomDuLot = (lot: LotPrestation, isPt: boolean): string => (!isPt && habillageDuLot(lot.key).fr) || libelleLot(lot, isPt)

/** Familles de métier des devis signés. */
export const FAMILLES: Readonly<Record<FamilleDeMetier, Mots & { icone: LucideIcon; teinte: TeinteTuile }>> = {
  a: { icone: BrickWall, teinte: 'a', pt: 'Alvenaria e fachadas', fr: 'Maçonnerie et façades' },
  t: { icone: House, teinte: 't', pt: 'Cobertura', fr: 'Couverture' },
  b: { icone: Droplets, teinte: 'b', pt: 'Canalização', fr: 'Plomberie' },
  y: { icone: Zap, teinte: 'y', pt: 'Eletricidade', fr: 'Électricité' },
  v: { icone: Layers, teinte: 'v', pt: 'Interiores e isolamento', fr: 'Intérieurs et isolation' },
  p: { icone: PaintRoller, teinte: 'p', pt: 'Pintura e casas de banho', fr: 'Peinture et salles de bains' },
  g: { icone: Umbrella, teinte: 'g', pt: 'Impermeabilização', fr: 'Étanchéité' },
  m: { icone: Hammer, teinte: 'm', pt: 'Remodelação geral', fr: 'Rénovation générale' },
  autres: { icone: HardHat, teinte: 'm', pt: 'Outros trabalhos', fr: 'Autres travaux' },
}

interface TuileDeDepense { icone: LucideIcon; teinte: TeinteTuile }

/** Une dépense se reconnaît aux mots de son nom, en portugais et en français, sans accents ; le premier trouvé l'emporte. */
const DEPENSES: readonly (readonly [mots: readonly string[], tuile: TuileDeDepense])[] = [
  [['andaime', 'echafaud'], { icone: Construction, teinte: 'a' }],
  [['plataforma', ' grua', 'plateforme', 'nacelle', ' grue'], { icone: Forklift, teinte: 'b' }],
  [['contentor', 'entulho', 'conteneur', ' benne', 'gravats'], { icone: Container, teinte: 'g' }],
  [['licen', 'autorisation'], { icone: Landmark, teinte: 'v' }],
  [['prote'], { icone: ShieldCheck, teinte: 't' }],
]

/** Icône et couleur d'une dépense, d'après son nom. */
export function tuileDeLaDepense(nom: string): TuileDeDepense {
  const texte = enMots(nom)
  return DEPENSES.find(([mots]) => mots.some((mot) => texte.includes(mot)))?.[1] ?? { icone: Package, teinte: 'y' }
}

// ── Prix et marges ───────────────────────────────────────────────────────────

/**
 * Prix fixe ou fourchette : « 48 € », « 450 € à 900 € » ; null pour un prix laissé vide à la saisie, enregistré à 0.
 * `tva`, en %, s'ajoute au prix saisi.
 */
export function prixEcrit(prix: FourchettePrix | null | undefined, isPt: boolean, tva = 0): string | null {
  if (!prix || !(prix.min > 0 || prix.max > 0)) return null
  const [min, max] = [prix.min, prix.max].map((borne) => euros(auCentime(avecTva(borne, tva))))
  return prix.min === prix.max ? min : `${min} ${isPt ? 'a' : 'à'} ${max}`
}

/** Marge à partir de laquelle un matériau passe au vert, en %. */
export const REPERE = 50

/** Se lit sur la marge arrondie : « 50 % » affiché est toujours vert. */
export const atteintLeRepere = (marge: number): boolean => Math.round(marge) >= REPERE

/** « 50 % », « −5 % » ; `plus` : « +50 % ». */
export function margeEcrite(marge: number, plus = ''): string {
  const arrondie = Math.round(marge)
  return `${arrondie < 0 ? '\u2212' : plus}${nombre(Math.abs(arrondie))}${INSECABLE}%`
}

// ── Saisie de la fenêtre ─────────────────────────────────────────────────────

/** Pour savoir si une saisie a changé : son contenu en texte, où un champ vidé et un champ jamais rempli se valent. */
export const empreinte = ({ champs, fourchetteVente, fourchetteAchat, etapes }: ContenuSaisie): string =>
  JSON.stringify([champs, fourchetteVente, fourchetteAchat, etapes], (_, valeur: unknown) => (valeur === '' ? undefined : valeur))

type Prix = 'achat' | 'vente'
type ChampACorriger = 'nom' | `${Prix}.${keyof FourchettePrix}`

/** Ce qui empêche d'enregistrer. Sans champ : le navigateur a refusé. */
export interface Faute { champ?: ChampACorriger; message: Mots }

const SANS_NOM = { pt: 'Indique a designação.', fr: 'Indiquez une désignation.' }
const NEGATIF = { pt: 'Um preço não pode ser negativo.', fr: 'Un prix ne peut pas être négatif.' }
const INVERSE = { pt: 'O preço máximo é inferior ao preço mínimo.', fr: 'Le prix maximum est inférieur au prix minimum.' }

function fauteDuPrix(prix: Prix, { min, max }: FourchettePrix, fourchette: boolean): Faute | null {
  if (min < 0) return { champ: `${prix}.min`, message: NEGATIF }
  // Un prix maximum laissé vide vaut 0 : lui aussi est sous le minimum.
  return fourchette && max < min ? { champ: `${prix}.max`, message: INVERSE } : null
}

/** Premier champ à corriger avant d'enregistrer, dans l'ordre de la fenêtre. */
export function fauteDeLaSaisie({ champs: { name, type, price, priceAchat }, fourchetteVente, fourchetteAchat }: ContenuSaisie): Faute | null {
  if (!name.trim()) return { champ: 'nom', message: SANS_NOM }
  const achat = type === 'mat' && priceAchat ? fauteDuPrix('achat', priceAchat, fourchetteAchat) : null
  return achat ?? fauteDuPrix('vente', price, fourchetteVente)
}

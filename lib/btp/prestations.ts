/**
 * Catalogue de prestations d'une société BTP : éléments, corps d'état, unités, prix affichés, recherche et mise en forme
 * de la saisie. Partagé par l'écran actuel (components/dashboard/PrestationsBTPSection.tsx) et par celui du design final,
 * à travers hooks/dashboard/usePrestationsBtp.ts. Logique pure : ni React, ni lecture, ni écriture. La clé du catalogue,
 * ses lectures et ses identifiants de services sont dans lib/btp/catalogue-prestations.ts.
 */

import { auCentime } from '@/lib/money'
import { avecTva } from '@/lib/prix-client'
import type { Artisan } from '@/lib/types'

/** « prest » : prestation, vue par le client ; « mat » et « frais » : matériau et frais divers, internes. */
export type TypePrestation = 'prest' | 'mat' | 'frais'

/** Prix hors taxe, du plus bas au plus haut ; les deux égaux : prix fixe. */
export interface FourchettePrix { min: number; max: number }

/** Étape d'exécution, reprise dans les devis avec son prix et son unité ; la fenêtre de saisie n'en montre que le texte. */
export interface EtapePrestation { label: string; price?: number; unit?: string }

/** Élément du catalogue, tel qu'il est enregistré : ces noms et ces valeurs sont ceux des catalogues déjà en place. */
export interface PrestationItem {
  id: number
  name: string
  /** Prestations : texte repris dans le détail de la ligne du devis. */
  description?: string
  type: TypePrestation
  /** Clé d'un corps d'état de LOTS_PRESTATIONS. */
  lot: string
  /** Une des UNITES_PRESTATIONS, en abréviation française. */
  unit: string
  /** Prix vendu au client, ou prix de vente d'un matériau. */
  price: FourchettePrix
  /** Matériaux : prix d'achat, interne. Un prix laissé vide à la saisie est enregistré à 0. */
  priceAchat?: FourchettePrix | null
  /** Matériaux : référence ou marque. */
  ref?: string
  /** Matériaux : fournisseur. */
  supplier?: string
  etapes?: EtapePrestation[]
  /** Service de la fiche publique (table `services`) qui montre la prestation ; absent tant qu'elle n'est pas publiée. */
  supabase_id?: string | null
  /** Marque de resynchronisation d'anciens catalogues, plus écrite. */
  _dirty?: boolean
}

/* ─────────────────────────── CORPS D'ÉTAT ─────────────────────────── */

/** Corps d'état, avec les mots de la fiche qui y rattachent la société. */
export interface LotPrestation { key: string; label: string; labelPt: string; keywords: string[] }

export const LOTS_PRESTATIONS: LotPrestation[] = [
  { key: 'gros_oeuvre', label: 'Gros Œuvre',             labelPt: 'Estrutura e alvenaria',     keywords: ['macon', 'maçon', 'gros oeuvre', 'gros-oeuvre', 'beton', 'béton', 'terrassement', 'fondation', 'demolition', 'démolition', 'batipro', 'general', 'général', 'placo', 'cloison'] },
  { key: 'couverture',  label: 'Couverture',             labelPt: 'Cobertura',                 keywords: ['couv', 'charpent', 'toiture', 'zingu', 'etancheite', 'étanchéité'] },
  { key: 'plomberie',   label: 'Plomberie / CVC',        labelPt: 'Canalização / AVAC',        keywords: ['plomb', 'canalisa', 'chauff', 'cvc', 'sanitaire', 'clim'] },
  { key: 'electricite', label: 'Électricité',            labelPt: 'Eletricidade',              keywords: ['elec', 'élec', 'courant', 'domotique', 'vmc'] },
  { key: 'menuiseries', label: 'Menuiseries',            labelPt: 'Carpintaria e caixilharia', keywords: ['menuis', 'fenetre', 'fenêtre', 'porte', 'volet', 'serrurerie'] },
  { key: 'peinture',    label: 'Peinture / Revêtements', labelPt: 'Pintura / Revestimentos',   keywords: ['peint', 'revetem', 'revêtem', 'carrel', 'faience', 'faïence', 'sol', 'ravalement', 'facade', 'façade', 'platr', 'plâtr', 'enduit', 'isolation'] },
]

export const libelleLot = (lot: LotPrestation, isPt: boolean): string => (isPt ? lot.labelPt : lot.label)

/** Lot d'une clé enregistrée ; une clé inconnue lui sert de nom. */
export const lotDeCle = (cle: string): LotPrestation =>
  LOTS_PRESTATIONS.find(({ key }) => key === cle) ?? { key: cle, label: cle, labelPt: cle, keywords: [] }

/** Sans majuscules ni accents, pour comparer des mots. */
function normaliser(texte: string): string {
  return texte.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Lots des métiers de la société, d'après les mots de sa fiche ; tous si aucun n'est reconnu (entreprise généraliste). */
export function lotsDeLaSociete(artisan: Artisan): LotPrestation[] {
  const fiche = normaliser([
    artisan.category || '',
    artisan.company_name || '',
    artisan.bio || '',
    ...(artisan.specialties || []),
  ].join(' '))
  if (!fiche.trim()) return LOTS_PRESTATIONS
  const reconnus = LOTS_PRESTATIONS.filter((lot) => lot.keywords.some((mot) => fiche.includes(normaliser(mot))))
  return reconnus.length > 0 ? reconnus : LOTS_PRESTATIONS
}

/**
 * Les lots donnés, et tous ceux qui contiennent une prestation, dans l'ordre des corps d'état : une prestation rangée dans
 * un lot que la fiche ne propose plus ne se verrait nulle part. Un lot inconnu vient en dernier, nommé par sa clé.
 */
export function lotsAvecPrestations(lots: readonly LotPrestation[], items: readonly PrestationItem[]): LotPrestation[] {
  const remplis = new Set(items.filter(({ type }) => type === 'prest').map(({ lot }) => lot))
  const connus = LOTS_PRESTATIONS.filter((lot) => lots.includes(lot) || remplis.has(lot.key))
  const inconnus = [...remplis].map(lotDeCle).filter((lot) => !LOTS_PRESTATIONS.includes(lot))
  return [...connus, ...inconnus]
}

/** Lot ouvert, et lot d'un matériau ou d'un frais neuf, tant que rien n'est choisi. */
export const premierLot = (lots: readonly LotPrestation[]): string => lots[0]?.key || 'gros_oeuvre'

/* ─────────────────────────── UNITÉS ─────────────────────────── */

// Unités BTP courantes — ordre pensé pour le chantier (surface → longueur → volume → comptage → poids → conditionnement → temps → facturation)
export const UNITES_PRESTATIONS = [
  // Géométrie
  'm²', 'ml', 'm', 'm³',
  // Comptage
  'u', 'pce', 'ens', 'lot', 'pt',
  // Poids / volume liquide
  'kg', 't', 'L',
  // Conditionnement chantier
  'sac', 'rl', 'palette', 'benne', 'camion',
  // Temps
  'h', 'jour', 'semaine',
  // Facturation
  'forfait',
] as const

/** Unités enregistrées (abréviations françaises) affichées en portugais ; la valeur enregistrée ne change pas. */
const UNITES_PT: Record<string, string> = {
  pce: 'pç', ens: 'cj', lot: 'lote', sac: 'saco', rl: 'rolo', palette: 'palete', benne: 'contentor', camion: 'camião',
  jour: 'dia', semaine: 'semana', forfait: 'vg',
}
export const uniteAffichee = (unite: string, isPt: boolean): string => (isPt ? UNITES_PT[unite] ?? unite : unite)

/** Unité écrite après un prix (« / m² ») ; rien pour un forfait. */
export const suffixeUnite = (unite: string, isPt: boolean): string => (unite === 'forfait' ? '' : ` / ${uniteAffichee(unite, isPt)}`)

/* ─────────────────────────── PRIX AFFICHÉS ─────────────────────────── */

// Centimes gardés : un prix de 12,50 € se lisait « 13 € », et le client en lit la valeur exacte.
function montantAffiche(valeur: number): string {
  const montant = auCentime(valeur)
  return (montant % 1 === 0 ? String(montant) : montant.toFixed(2).replace('.', ',')) + ' €'
}

/** Séparateur d'une fourchette : demi-cadratin en français, « a » en portugais (« 55 € a 75 € »). */
const separateurFourchette = (isPt: boolean): string => (isPt ? ' a ' : ' – ')

const prixOuFourchette = (bas: string, haut: string, fixe: boolean, isPt: boolean): string =>
  (fixe ? bas : `${bas}${separateurFourchette(isPt)}${haut}`)

/** Prix hors taxe saisi : « 120 € », « 55 € – 75 € » ; « — » sans prix. */
export function prixAffiche(prix: FourchettePrix | null | undefined, isPt: boolean): string {
  if (!prix) return '—'
  return prixOuFourchette(montantAffiche(prix.min), montantAffiche(prix.max), prix.min === prix.max, isPt)
}

/** Prix que lit le client sur la fiche publique (lib/prix-client.ts) ; `tva` : taux normal du pays de la société. */
export function prixClientAffiche(prix: FourchettePrix | null | undefined, isPt: boolean, tva: number): string {
  if (!prix) return '—'
  return prixOuFourchette(montantAffiche(avecTva(prix.min, tva)), montantAffiche(avecTva(prix.max, tva)), prix.min === prix.max, isPt)
}

/* ─────────────────────────── MARGE ─────────────────────────── */

/**
 * Marge d'un matériau, en % de son prix d'achat, au plus bas de ses fourchettes ; null s'il lui manque un prix. Un prix à 0
 * est un prix laissé vide ; un ancien catalogue peut n'en avoir aucun.
 */
export function margeDuMateriau({ price, priceAchat }: Pick<PrestationItem, 'price' | 'priceAchat'>): number | null {
  if (!priceAchat || !(priceAchat.min > 0) || !(price?.min > 0)) return null
  return (price.min / priceAchat.min - 1) * 100
}

/* ─────────────────────────── RECHERCHE ─────────────────────────── */

export interface FiltrePrestations {
  type: TypePrestation
  /** Lot ouvert : il ne trie que les prestations. */
  lot: string
  recherche: string
}

/** Éléments d'une vue qui répondent à la recherche (nom, référence, fournisseur), dans l'ordre du catalogue. */
export function filtrerPrestations(items: readonly PrestationItem[], { type, lot, recherche }: FiltrePrestations): PrestationItem[] {
  const deLaVue = items.filter((i) => i.type === type && (type !== 'prest' || i.lot === lot))
  if (!recherche.trim()) return deLaVue
  const cherche = normaliser(recherche)
  const correspond = (texte: string | undefined) => !!texte && normaliser(texte).includes(cherche)
  return deLaVue.filter((i) => normaliser(i.name).includes(cherche) || correspond(i.ref) || correspond(i.supplier))
}

/** Même élément : un identifiant seul peut en désigner un autre dans un catalogue restauré entre-temps. */
export const memeElement = (a: PrestationItem, b: PrestationItem): boolean => a.id === b.id && a.name === b.name && a.type === b.type

/* ─────────────────────────── SAISIE ─────────────────────────── */

export type ChampsPrestation =
  Pick<PrestationItem, 'name' | 'description' | 'type' | 'lot' | 'unit' | 'price' | 'priceAchat' | 'ref' | 'supplier'>

/** Ce que contient la fenêtre d'ajout ou de modification. */
export interface ContenuSaisie {
  champs: ChampsPrestation
  /** Prix de vente en fourchette ; sinon le prix bas est enregistré pour les deux. */
  fourchetteVente: boolean
  /** Même choix pour le prix d'achat d'un matériau. */
  fourchetteAchat: boolean
  etapes: EtapePrestation[]
}

/** Fenêtre vide, pour un élément neuf. */
export function saisieVierge(type: TypePrestation, lot: string): ContenuSaisie {
  return {
    champs: {
      name: '', type, lot, unit: 'm²',
      price: { min: 0, max: 0 },
      priceAchat: type === 'mat' ? { min: 0, max: 0 } : null,
      description: '',
    },
    fourchetteVente: false,
    fourchetteAchat: false,
    etapes: [],
  }
}

/** Fenêtre remplie avec un élément du catalogue. */
export function saisieDe({ name, type, lot, unit, price, priceAchat, ref, supplier, description, etapes }: PrestationItem): ContenuSaisie {
  return {
    champs: {
      name, type, lot, unit,
      price: { ...price },
      priceAchat: priceAchat ? { ...priceAchat } : null,
      ref, supplier,
      description: description || '',
    },
    fourchetteVente: price.min !== price.max,
    fourchetteAchat: Boolean(priceAchat && priceAchat.min !== priceAchat.max),
    // Un ancien catalogue peut avoir des étapes en simples textes.
    etapes: etapes ? etapes.map((e) => (typeof e === 'string' ? { label: e } : e)) : [],
  }
}

const prixRetenu = (prix: FourchettePrix, fourchette: boolean): FourchettePrix => ({ min: prix.min, max: fourchette ? prix.max : prix.min })

/** Étapes qui ont un texte, avec leur prix et leur unité cachés ; un prix à 0 n'est pas un prix. */
const etapesRemplies = (etapes: readonly EtapePrestation[]): EtapePrestation[] => etapes.map((e) => ({
  label: e.label.trim(),
  ...(e.price != null && e.price > 0 ? { price: e.price } : {}),
  ...(e.unit ? { unit: e.unit } : {}),
})).filter((e) => e.label)

/** Valeurs enregistrées : prix d'achat pour un matériau seulement, étapes et description pour une prestation seulement. */
function valeursSaisies({ champs, fourchetteVente, fourchetteAchat, etapes }: ContenuSaisie): ChampsPrestation & Pick<PrestationItem, 'etapes'> {
  const prestation = champs.type === 'prest'
  return {
    ...champs,
    price: prixRetenu(champs.price, fourchetteVente),
    priceAchat: champs.type === 'mat' && champs.priceAchat ? prixRetenu(champs.priceAchat, fourchetteAchat) : null,
    etapes: prestation ? etapesRemplies(etapes) : undefined,
    description: prestation && champs.description?.trim() ? champs.description.trim() : undefined,
  }
}

/**
 * Catalogue une fois la saisie enregistrée : l'élément `actuel` modifié à sa place, avec ce que la fenêtre ne montre pas
 * (identifiant de service, champs inconnus), ou un élément neuf à la fin.
 */
export function appliquerSaisie(
  items: readonly PrestationItem[], actuel: PrestationItem | undefined, saisie: ContenuSaisie,
): { element: PrestationItem; catalogue: PrestationItem[] } {
  const valeurs = valeursSaisies(saisie)
  if (actuel) {
    const element: PrestationItem = { ...actuel, ...valeurs }
    return { element, catalogue: items.map((i) => (i === actuel ? element : i)) }
  }
  const element: PrestationItem = { id: Math.max(0, ...items.map((i) => i.id)) + 1, ...valeurs }
  return { element, catalogue: [...items, element] }
}

/* ─────────────────────────── FICHE PUBLIQUE ─────────────────────────── */

/** Ligne de la table `services` qui montre une prestation ; la balise en fin de description porte l'unité et la fourchette. */
export function prestationToServicePayload(p: Omit<PrestationItem, 'id'>, artisanId: string) {
  const balise = `[unit:${p.unit}|min:${p.price.min}|max:${p.price.max}]`
  return {
    artisan_id: artisanId,
    name: p.name,
    description: `${p.description || ''} ${balise}`.trim(),
    duration_minutes: null,
    price_ht: p.price.min,
    price_ttc: p.price.max,
    active: true,
  }
}

/* ─────────────────────────── ANCIEN EXEMPLE ─────────────────────────── */

export interface BandeauExemple {
  /** Éléments d'exemple à retirer. */
  nombre: number
  /** Vrai : ils sont dans le catalogue du module ; faux : dans l'ancienne copie que les devis proposent encore. */
  duModule: boolean
  /** Retrait demandé : le bandeau pose la question. */
  confirmation: boolean
}

/** Texte du bandeau de l'ancien exemple : ce qu'il reste à retirer, ou la question de confirmation. */
export function texteBandeauExemple({ nombre: n, duModule, confirmation }: BandeauExemple, isPt: boolean): string {
  const s = n > 1 ? 's' : ''
  if (isPt) {
    if (confirmation) {
      return n > 1 ? `Remover estes ${n} elementos de exemplo? Esta ação é definitiva.` : 'Remover este elemento de exemplo? Esta ação é definitiva.'
    }
    const debut = duModule ? 'O seu catálogo ainda contém' : 'Os seus orçamentos ainda propõem'
    return `${debut} ${n} elemento${s} de exemplo adicionado${s} automaticamente na criação da conta e nunca alterado${s}. O que criou ou alterou não é afetado.`
  }
  if (confirmation) {
    return n > 1 ? `Retirer ces ${n} éléments d'exemple ? Cette action est définitive.` : 'Retirer cet élément d\'exemple ? Cette action est définitive.'
  }
  const debut = duModule ? 'Votre catalogue contient encore' : 'Vos devis proposent encore'
  return `${debut} ${n} élément${s} d'exemple ajouté${s} automatiquement à la création du compte, jamais modifié${s}. Ce que vous avez créé ou modifié n'est pas concerné.`
}

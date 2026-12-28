import { joursEntre } from '@/lib/agenda/dates'
import { jourDe, lienDe, montantDe, texteDe } from '@/lib/marches/annonces'
import {
  MARKETPLACE_CATEGORIES, type EtatMateriel, type MarketplaceCategorieId, type MarketplaceDemande, type MarketplaceListing, type TypeAnnonce,
} from '@/lib/marketplace-btp-types'
import { texteCorrespond } from '@/lib/recherche/texte-correspond'

export type StatutDeLAnnonce = 'active' | 'pause' | 'cedee'

/** Annonce prête à montrer. Une donnée absente ou illisible vaut une chaîne vide ou `null`. */
export interface AnnonceLue {
  id: string
  titre: string
  description: string
  /** `null` : catégorie, type ou état que le logiciel ne connaît pas. */
  categorie: MarketplaceCategorieId | null
  type: TypeAnnonce | null
  etat: EtatMateriel | null
  prixVente: number | null
  prixJour: number | null
  prixSemaine: number | null
  prixMois: number | null
  /** « AAAA-MM-JJ » */
  disponibleDe: string
  disponibleJusque: string
  lieu: string
  /** Code à deux lettres. */
  pays: string
  marque: string
  modele: string
  annee: number | null
  photo: string
  vendeur: string
  telephone: string
  statut: StatutDeLAnnonce | null
  vues: number
  /** Horodatage de la publication, pour l'ordre ; vide s'il est illisible. */
  publiee: string
  /** Jours depuis la publication ; `null` sans date. */
  age: number | null
  /** Publiée par ce compte. */
  mienne: boolean
  /** Par ce compte ou par celui de la société : on n'écrit pas à sa propre maison. */
  maison: boolean
}

export interface DemandeLue {
  id: string
  annonceId: string
  acheteurId: string
  type: 'achat' | 'location'
  debut: string
  fin: string
  message: string
  prix: number | null
  statut: StatutDeLaDemande | null
  /** Horodatage, pour l'ordre. */
  recue: string
  jour: string
}
export type StatutDeLaDemande = 'attente' | 'acceptee' | 'refusee' | 'terminee' | 'annulee'

const STATUTS: Readonly<Record<string, StatutDeLAnnonce>> = { active: 'active', paused: 'pause', vendu: 'cedee', loue: 'cedee' }
const STATUTS_DEMANDES: Readonly<Record<string, StatutDeLaDemande>> = {
  pending: 'attente', accepted: 'acceptee', rejected: 'refusee', completed: 'terminee', cancelled: 'annulee',
}
export const TYPES: readonly TypeAnnonce[] = ['location', 'vente', 'vente_location']
export const ETATS: readonly EtatMateriel[] = ['neuf', 'bon', 'correct', 'use']
const CATEGORIES = MARKETPLACE_CATEGORIES.map(({ id }) => id)

const parmi = <T extends string>(choix: readonly T[], valeur: unknown): T | null => choix.find((c) => c === valeur) ?? null
const entier = (valeur: unknown): number => Math.max(0, Math.trunc(Number(valeur)) || 0)
/** Une ligne abîmée est laissée de côté : les autres s'affichent quand même. */
const lignesDe = <T extends { id: string }>(lignes: unknown): Partial<T>[] => (Array.isArray(lignes) ? lignes.filter((ligne) => typeof ligne?.id === 'string') : [])
const momentDe = (valeur: unknown): string => (typeof valeur === 'string' && !Number.isNaN(Date.parse(valeur)) ? new Date(valeur).toISOString() : '')

export interface QuiRegarde {
  /** Compte connecté ; vide tant que sa session n'est pas lue. */
  compte: string
  /** Compte propriétaire de la fiche de la société. */
  societe: string
  /** « AAAA-MM-JJ » */
  aujourdhui: string
}

function lireAnnonce(annonce: Partial<MarketplaceListing>, { compte, societe, aujourdhui }: QuiRegarde): AnnonceLue {
  const vendeurId = texteDe(annonce.user_id)
  const mienne = vendeurId !== '' && vendeurId === compte
  const jour = jourDe(annonce.created_at)
  return {
    id: annonce.id ?? '', titre: texteDe(annonce.title), description: texteDe(annonce.description),
    categorie: parmi(CATEGORIES, annonce.categorie), type: parmi(TYPES, annonce.type_annonce), etat: parmi(ETATS, annonce.etat),
    prixVente: montantDe(annonce.prix_vente), prixJour: montantDe(annonce.prix_location_jour),
    prixSemaine: montantDe(annonce.prix_location_semaine), prixMois: montantDe(annonce.prix_location_mois),
    disponibleDe: jourDe(annonce.disponible_de), disponibleJusque: jourDe(annonce.disponible_jusqu),
    lieu: texteDe(annonce.localisation), pays: texteDe(annonce.country).toUpperCase(),
    marque: texteDe(annonce.marque), modele: texteDe(annonce.modele), annee: entier(annonce.annee) || null,
    photo: Array.isArray(annonce.photos) ? lienDe(annonce.photos[0]) : '',
    vendeur: texteDe(annonce.vendeur_nom), telephone: texteDe(annonce.vendeur_phone),
    statut: STATUTS[annonce.status ?? ''] ?? null, vues: entier(annonce.vues),
    publiee: momentDe(annonce.created_at), age: jour ? joursEntre(jour, aujourdhui) : null,
    mienne, maison: mienne || (vendeurId !== '' && vendeurId === societe),
  }
}

const plusRecenteDAbord = (a: AnnonceLue, b: AnnonceLue): number => b.publiee.localeCompare(a.publiee)

/** Annonces de la base, la plus récente d'abord. */
export const lireAnnonces = (annonces: unknown, qui: QuiRegarde): AnnonceLue[] =>
  lignesDe<MarketplaceListing>(annonces).map((annonce) => lireAnnonce(annonce, qui)).sort(plusRecenteDAbord)

export interface FiltresDesAnnonces {
  categorie: string
  type: string
}
export const SANS_FILTRE: FiltresDesAnnonces = { categorie: '', type: '' }

/** Même règle que la route : une annonce à vendre ou à louer répond aux deux types. */
const repondAuxFiltres = ({ categorie, type }: AnnonceLue, filtres: FiltresDesAnnonces): boolean =>
  (!filtres.categorie || categorie === filtres.categorie) && (!filtres.type || type === filtres.type || type === 'vente_location')

/**
 * Annonces à montrer dans Explorer. La liste publique est gardée cinq minutes par le serveur : pour les annonces de ce
 * compte, sa propre lecture fait foi (une annonce mise en pause en sort, une annonce publiée y entre aussitôt).
 */
export function annoncesEnLigne(publiques: readonly AnnonceLue[], miennes: readonly AnnonceLue[] | undefined, filtres: FiltresDesAnnonces, pays: string): AnnonceLue[] {
  const base = miennes ? [...publiques.filter(({ mienne }) => !mienne), ...miennes.filter(({ statut }) => statut === 'active')] : publiques
  const dIci = (annonce: AnnonceLue) => Number(annonce.pays === pays)
  return base.filter((annonce) => repondAuxFiltres(annonce, filtres)).sort((a, b) => dIci(b) - dIci(a) || plusRecenteDAbord(a, b))
}

const nomsDansLesDeuxLangues = (id: MarketplaceCategorieId | null): string[] => {
  const categorie = MARKETPLACE_CATEGORIES.find((c) => c.id === id)
  return categorie ? [categorie.labelFr, categorie.labelPt] : []
}

/** Recherche de l'en-tête ; `motsDuType` : le type tel que l'écran l'écrit. */
export const annonceTrouvee = (annonce: AnnonceLue, recherche: string, motsDuType: string): boolean => texteCorrespond(recherche, [
  annonce.titre, annonce.description, annonce.marque, annonce.modele, annonce.lieu, annonce.vendeur, ...nomsDansLesDeuxLangues(annonce.categorie), motsDuType,
])

/** Demandes reçues : celles qui attendent une réponse d'abord, puis la plus récente. */
export function lireDemandes(demandes: unknown): DemandeLue[] {
  const lues = lignesDe<MarketplaceDemande>(demandes).map((demande): DemandeLue => ({
    id: demande.id ?? '', annonceId: texteDe(demande.listing_id), acheteurId: texteDe(demande.buyer_user_id),
    type: demande.type_demande === 'achat' ? 'achat' : 'location', debut: jourDe(demande.date_debut), fin: jourDe(demande.date_fin),
    message: texteDe(demande.message), prix: montantDe(demande.prix_propose), statut: STATUTS_DEMANDES[demande.status ?? ''] ?? null,
    recue: momentDe(demande.created_at), jour: jourDe(demande.created_at),
  }))
  const enAttente = ({ statut }: DemandeLue) => Number(statut === 'attente')
  return lues.sort((a, b) => enAttente(b) - enAttente(a) || b.recue.localeCompare(a.recue))
}

export const demandesEnAttente = (demandes: readonly DemandeLue[]): number => demandes.filter(({ statut }) => statut === 'attente').length

const parVues = (annonces: readonly AnnonceLue[]): AnnonceLue[] => [...annonces].sort((a, b) => b.vues - a.vues)

export interface PartDeCategorie {
  categorie: MarketplaceCategorieId | null
  nombre: number
}

/** Nombre d'annonces de chaque catégorie, la plus fournie d'abord. */
export function repartition(annonces: readonly AnnonceLue[]): PartDeCategorie[] {
  const nombres = new Map<MarketplaceCategorieId | null, number>()
  for (const { categorie } of annonces) nombres.set(categorie, (nombres.get(categorie) ?? 0) + 1)
  return [...nombres].map(([categorie, nombre]) => ({ categorie, nombre })).sort((a, b) => b.nombre - a.nombre)
}

export interface BilanDesAnnonces {
  total: number
  actives: number
  /** Louables, en vente ou non. */
  aLouer: number
  miennes: number
  vues: number
  /** La plus vue d'abord. */
  parVues: AnnonceLue[]
  parCategorie: PartDeCategorie[]
}

export const bilanDesAnnonces = (annonces: readonly AnnonceLue[]): BilanDesAnnonces => ({
  total: annonces.length,
  actives: annonces.filter(({ statut }) => statut === 'active').length,
  aLouer: annonces.filter(({ type }) => type === 'location' || type === 'vente_location').length,
  miennes: annonces.filter(({ mienne }) => mienne).length,
  vues: annonces.reduce((total, { vues }) => total + vues, 0),
  parVues: parVues(annonces),
  parCategorie: repartition(annonces),
})

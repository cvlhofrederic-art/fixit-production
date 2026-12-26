/**
 * Demandes de prix prêtes à montrer dans le design final : lues champ par champ (une ancienne ligne abîmée ne casse pas
 * l'écran), et ce que disent leurs indicateurs. Logique pure, sans texte.
 */

import { somme } from './painel'

/** `non envoyée` : aucun fournisseur ne l'a reçue. Le serveur la garde « en attente » comme les autres. */
export type EtatDemande = 'pending' | 'answered' | 'closed' | 'non envoyée'
export type StatutOffre = 'pending' | 'accepted' | 'rejected'

export interface ProduitLu {
  id: string
  nom: string
  reference: string
  /** Null si elle est illisible. */
  quantite: number | null
  unite: string
  categorie: string
  notes: string
}

/** Un fournisseur consulté ; sans prix tant qu'il n'a pas répondu. */
export interface OffreLue {
  id: string
  fournisseur: string
  prix: number | null
  /** Jours de livraison ; 0 pour une livraison immédiate. */
  delai: number | null
  statut: StatutOffre
}
/** Offre à laquelle le fournisseur a donné un prix. */
export type OffreRecue = OffreLue & { prix: number }

export interface DemandeLue {
  id: string
  titre: string
  message: string
  etat: EtatDemande
  creeeLe: Date | null
  /** Instant où le lien donné aux fournisseurs cesse de marcher. */
  finDuLien: Date | null
  produits: ProduitLu[]
  /** Les offres reçues, de la moins chère à la plus chère, puis les fournisseurs sans réponse. */
  offres: OffreLue[]
  recues: OffreRecue[]
}

/** Même durée que dans app/api/rfq/offer/[token]. */
const VALIDITE_DU_LIEN_MS = 7 * 24 * 60 * 60 * 1000

type Brut = Record<string, unknown>
const estLigne = (ligne: unknown): ligne is Brut & { id: string } => typeof ligne === 'object' && ligne !== null && typeof (ligne as Brut).id === 'string'
const lignesDe = (liste: unknown) => (Array.isArray(liste) ? liste.filter((ligne: unknown) => estLigne(ligne)) : [])
const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

/** Null pour une valeur absente : un prix ou un délai de 0 est une vraie réponse. */
function enNombre(valeur: unknown): number | null {
  const lu = typeof valeur === 'string' && valeur.trim() ? Number(valeur) : valeur
  return typeof lu === 'number' && Number.isFinite(lu) ? lu : null
}

function enInstant(valeur: unknown): Date | null {
  const instant = typeof valeur === 'string' ? new Date(valeur) : null
  return instant && !Number.isNaN(instant.getTime()) ? instant : null
}

const estRecue = (offre: OffreLue): offre is OffreRecue => offre.prix !== null

const lireProduit = (ligne: Brut & { id: string }): ProduitLu => ({
  id: ligne.id, nom: enTexte(ligne.product_name), reference: enTexte(ligne.product_ref), quantite: enNombre(ligne.quantity),
  unite: enTexte(ligne.unit), categorie: enTexte(ligne.category), notes: enTexte(ligne.notes),
})

const lireOffre = (ligne: Brut & { id: string }): OffreLue => ({
  id: ligne.id, fournisseur: enTexte(ligne.supplier_name), prix: enNombre(ligne.total_price), delai: enNombre(ligne.delivery_days),
  statut: ligne.status === 'accepted' || ligne.status === 'rejected' ? ligne.status : 'pending',
})

function etatDe(statut: unknown, offres: readonly OffreLue[]): EtatDemande {
  if (statut === 'closed') return 'closed'
  if (offres.length === 0) return 'non envoyée'
  // Un prix reçu compte même si le serveur n'a pas pu changer le statut de la demande.
  return statut === 'answered' || offres.some((offre) => estRecue(offre)) ? 'answered' : 'pending'
}

function lireDemande(ligne: Brut & { id: string }): DemandeLue {
  const lignesDOffre = lignesDe(ligne.offers)
  const offres = lignesDOffre.map((offre) => lireOffre(offre))
  const recues = offres.filter((offre) => estRecue(offre)).sort((a, b) => a.prix - b.prix)
  const envoyeeLe = lignesDOffre.length > 0 ? enInstant(lignesDOffre[0].created_at) : null
  return {
    id: ligne.id, titre: enTexte(ligne.title), message: enTexte(ligne.message), etat: etatDe(ligne.status, offres),
    creeeLe: enInstant(ligne.created_at), finDuLien: envoyeeLe && new Date(envoyeeLe.getTime() + VALIDITE_DU_LIEN_MS),
    produits: lignesDe(ligne.rfq_items).map((produit) => lireProduit(produit)),
    offres: [...recues, ...offres.filter((offre) => !estRecue(offre))], recues,
  }
}

export const lireDemandes = (demandes: readonly unknown[]): DemandeLue[] => lignesDe(demandes).map((ligne) => lireDemande(ligne))

/** Une offre se décide si elle a un prix, attend encore, et que la demande n'est pas close : la règle du serveur. */
export const seDecide = ({ etat }: DemandeLue, { prix, statut }: OffreLue): boolean => etat !== 'closed' && statut === 'pending' && prix !== null

/** Écart entre l'offre la plus chère et la moins chère ; null s'il n'y a rien à comparer. */
export function economieDe({ recues }: DemandeLue): number | null {
  if (recues.length < 2) return null
  return somme([recues[recues.length - 1].prix, -recues[0].prix])
}

export interface DelaiDeFournisseur { fournisseur: string; jours: number }

export interface BilanDesDemandes {
  /** Demandes reçues par au moins un fournisseur. */
  envoyees: DemandeLue[]
  nonEnvoyees: number
  sansReponse: number
  offresRecues: number
  /** Autant que de fournisseurs consultés, demande par demande. */
  offresAttendues: number
  /** Fournisseurs différents qui ont répondu au moins une fois. */
  fournisseurs: number
  /** Demandes qui ont au moins deux prix. */
  comparees: { demande: DemandeLue; economie: number }[]
  /** Délai moyen de chaque fournisseur, du plus rapide au plus lent. */
  delais: DelaiDeFournisseur[]
  /** Null si aucun délai n'est connu. */
  delaiMoyen: number | null
}

const moyenne = (valeurs: readonly number[]): number | null => (valeurs.length > 0 ? valeurs.reduce((total, valeur) => total + valeur, 0) / valeurs.length : null)

function delaisParFournisseur(recues: readonly OffreRecue[]): DelaiDeFournisseur[] {
  const parFournisseur = new Map<string, number[]>()
  for (const { fournisseur, delai } of recues) {
    if (delai !== null) parFournisseur.set(fournisseur, [...(parFournisseur.get(fournisseur) ?? []), delai])
  }
  return Array.from(parFournisseur, ([fournisseur, jours]) => ({ fournisseur, jours: moyenne(jours) ?? 0 })).sort((a, b) => a.jours - b.jours)
}

export function bilanDesDemandes(demandes: readonly DemandeLue[]): BilanDesDemandes {
  const envoyees = demandes.filter(({ etat }) => etat !== 'non envoyée')
  const recues = envoyees.flatMap((demande) => demande.recues)
  return {
    envoyees, nonEnvoyees: demandes.length - envoyees.length, sansReponse: envoyees.filter((demande) => demande.recues.length === 0).length,
    offresRecues: recues.length, offresAttendues: envoyees.reduce((total, { offres }) => total + offres.length, 0),
    fournisseurs: new Set(recues.map(({ fournisseur }) => fournisseur)).size,
    comparees: envoyees.flatMap((demande) => {
      const economie = economieDe(demande)
      return economie === null ? [] : [{ demande, economie }]
    }),
    delais: delaisParFournisseur(recues), delaiMoyen: moyenne(recues.flatMap(({ delai }) => (delai === null ? [] : [delai]))),
  }
}

/** Offres dont le délai est connu, de la livraison la plus rapide à la plus lente. */
export const parDelai = ({ recues }: DemandeLue): (OffreRecue & { delai: number })[] => (
  recues.flatMap((offre) => (offre.delai === null ? [] : [{ ...offre, delai: offre.delai }])).sort((a, b) => a.delai - b.delai))

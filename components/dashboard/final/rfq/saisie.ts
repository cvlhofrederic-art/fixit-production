import { flushSync } from 'react-dom'
import type { ProduitSaisi, SaisieDeDemande } from '@/lib/btp/demandes-de-prix'

/** Limites de `/api/rfq` : au-delà, le serveur refuse toute la demande. */
export const LONGUEURS = { titre: 200, message: 2000, product_name: 200, product_ref: 100, notes: 500 } as const
export const PRODUITS_AU_PLUS = 100

export type ChampDeLaDemande = 'titre' | 'product_name' | 'quantity'
/** Le champ à corriger, et pourquoi. `rang` : le produit en cause. */
export interface Faute { champ?: ChampDeLaDemande; rang?: number; message: string }

/** Commencé, donc à ne pas perdre : l'unité et la catégorie seules ne disent rien. */
const estCommence = ({ product_name: nom, product_ref: reference, notes }: ProduitSaisi): boolean => Boolean(nom.trim() || reference.trim() || notes.trim())

export function fauteDuProduit({ product_name: nom, quantity }: ProduitSaisi, isPt: boolean): Faute | undefined {
  if (!nom.trim()) return { champ: 'product_name', message: isPt ? 'Indique o nome do produto.' : 'Indiquez le nom du produit.' }
  if (!(Number(quantity) > 0)) return { champ: 'quantity', message: isPt ? 'Indique uma quantidade superior a zero.' : 'Indiquez une quantité supérieure à zéro.' }
  return undefined
}

/**
 * Première chose à corriger avant l'envoi. Le dernier produit est celui qui se tape : rempli sans avoir été ajouté, il part
 * avec les autres ; resté vide, il ne compte pas.
 */
export function fauteDeLaDemande({ titre, produits }: SaisieDeDemande, isPt: boolean): Faute | undefined {
  if (!titre.trim()) return { champ: 'titre', message: isPt ? 'Indique o título do pedido.' : 'Indiquez le titre de la demande.' }
  const demandes = produits.filter((produit, rang) => rang < produits.length - 1 || estCommence(produit))
  if (demandes.length === 0) return { champ: 'product_name', rang: produits.length - 1, message: isPt ? 'Adicione pelo menos um produto.' : 'Ajoutez au moins un produit.' }
  for (const [rang, produit] of demandes.entries()) {
    const faute = fauteDuProduit(produit, isPt)
    if (faute) return { ...faute, rang }
  }
  if (demandes.length > PRODUITS_AU_PLUS) {
    return { message: isPt ? `Um pedido leva no máximo ${PRODUITS_AU_PLUS} produtos: divida-o em vários.` : `Une demande contient ${PRODUITS_AU_PLUS} produits au plus : répartissez-les en plusieurs.` }
  }
  return undefined
}

/**
 * Fait le geste, puis met le clavier dans les champs du produit : sur celui à corriger, sinon sur son nom. Le bouton qu'on
 * vient de presser a pu disparaître avec sa ligne.
 */
export function puisViserLeProduit(depuis: Element, geste: () => void): void {
  const fenetre = depuis.closest('.dlg-b')
  flushSync(geste)
  const cible = fenetre?.querySelector<HTMLElement>('.cf-add [aria-invalid="true"]') ?? fenetre?.querySelector<HTMLElement>('.cf-add input')
  cible?.focus()
}

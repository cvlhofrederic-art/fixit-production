/** Aides des essais des demandes de prix (écran actuel et design final) : une route /api/rfq simulée, et une demande complète. */
import { vi } from 'vitest'

export interface Appel { url: string; methode: string; entetes: Record<string, string>; corps: unknown }
interface Reponse { statut?: number; corps: unknown }

/** Simule `/api/rfq`. `repondre` choisit la réponse selon la méthode ; une promesse la retient, une erreur coupe le réseau. */
export function simulerLaRoute() {
  const route = { appels: [] as Appel[], repondre: (_methode: string): Reponse | Promise<Reponse> => ({ corps: { rfqs: [] } }), de: (methode: string) => route.appels.filter((appel) => appel.methode === methode) }
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const methode = options?.method ?? 'GET'
    route.appels.push({ url: String(url), methode, entetes: { ...(options?.headers as Record<string, string>) }, corps: options?.body ? JSON.parse(String(options.body)) : undefined })
    const { statut = 200, corps } = await route.repondre(methode)
    return new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } })
  }))
  return route
}

type Ligne = Record<string, unknown>

export const uneOffre = (n: number, plus: Ligne = {}): Ligne => ({
  id: `offre-${n}`, supplier_name: `Entreprise ${n}`, total_price: null, delivery_days: null, status: 'pending', created_at: '2030-01-08T09:00:00Z', ...plus,
})
export const unProduit = (n: number, plus: Ligne = {}): Ligne => ({
  id: `produit-${n}`, product_name: `Tuile ${n}`, product_ref: null, category: null, quantity: n, unit: 'unité', notes: null, ...plus,
})
export const uneDemande = (n: number, plus: Ligne = {}): Ligne => ({
  id: `demande-${n}`, title: `Demande ${n}`, message: null, status: 'pending', country: 'FR', created_at: `2030-01-0${n}T09:00:00Z`, rfq_items: [unProduit(1)], offers: [], ...plus,
})

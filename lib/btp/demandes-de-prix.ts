import type { Country } from '@/lib/config/companyTypes'
import type { CreateRFQPayload, RFQ } from '@/lib/rfq-types'

/** Demandes de prix aux fournisseurs : listes, saisie et contenu envoyé, partagés par l'écran actuel et le design final. */

// Unités et catégories des fournisseurs de chaque pays : la valeur est envoyée à l'API et gardée en base, seul son
// libellé suit la langue de l'écran.
export const UNITES: Record<Country, readonly string[]> = {
  FR: ['unité', 'kg', 'tonne', 'm', 'm²', 'm³', 'litre', 'sac', 'palette', 'rouleau', 'boîte'],
  PT: ['unidade', 'kg', 'tonelada', 'm', 'm²', 'm³', 'litro', 'saco', 'palete', 'rolo', 'caixa'],
}
const UNITES_FR_EN_PT: Record<string, string> = {
  'unité': 'unidade', 'tonne': 'tonelada', 'litre': 'litro', 'sac': 'saco', 'palette': 'palete', 'rouleau': 'rolo', 'boîte': 'caixa',
}
const UNITES_PT_EN_FR = Object.fromEntries(Object.entries(UNITES_FR_EN_PT).map(([fr, pt]) => [pt, fr]))

export interface CategorieDemande { value: string; fr: string; pt: string }

export const CATEGORIES: Record<Country, readonly CategorieDemande[]> = {
  FR: [
    { value: 'gros_oeuvre', fr: 'Gros œuvre', pt: 'Estrutura e alvenaria' },
    { value: 'isolation', fr: 'Isolation', pt: 'Isolamento' },
    { value: 'menuiserie', fr: 'Menuiserie', pt: 'Carpintaria e caixilharia' },
    { value: 'plomberie', fr: 'Plomberie', pt: 'Canalização' },
    { value: 'electricite', fr: 'Électricité', pt: 'Eletricidade' },
    { value: 'carrelage', fr: 'Carrelage', pt: 'Cerâmica e pavimentos' },
    { value: 'toiture', fr: 'Toiture', pt: 'Cobertura' },
    { value: 'charpente', fr: 'Charpente', pt: 'Estrutura de cobertura' },
    { value: 'enduit', fr: 'Enduit / Peinture', pt: 'Reboco / Pintura' },
    { value: 'autre', fr: 'Autre', pt: 'Outro' },
  ],
  PT: [
    { value: 'alvenaria', fr: 'Maçonnerie', pt: 'Alvenaria' },
    { value: 'isolamento', fr: 'Isolation', pt: 'Isolamento' },
    { value: 'carpintaria', fr: 'Menuiserie', pt: 'Carpintaria' },
    { value: 'canalizacao', fr: 'Plomberie', pt: 'Canalização' },
    { value: 'electricidade', fr: 'Électricité', pt: 'Eletricidade' },
    { value: 'pavimento', fr: 'Revêtement de sol', pt: 'Pavimento' },
    { value: 'cobertura', fr: 'Toiture', pt: 'Cobertura' },
    { value: 'estrutura', fr: 'Structure', pt: 'Estrutura' },
    { value: 'pintura', fr: 'Enduit / Peinture', pt: 'Reboco / Pintura' },
    { value: 'outro', fr: 'Autre', pt: 'Outro' },
  ],
}
// Une demande déjà envoyée garde ses valeurs, même celles de l'autre pays : son libellé se cherche dans les deux listes.
const TOUTES_LES_CATEGORIES = [...CATEGORIES.FR, ...CATEGORIES.PT]

export const libelleUnite = (unite: string, isPt: boolean): string => (isPt ? UNITES_FR_EN_PT : UNITES_PT_EN_FR)[unite] ?? unite
export const libelleCategorie = (categorie: CategorieDemande, isPt: boolean): string => (isPt ? categorie.pt : categorie.fr)

/** Nom d'une catégorie enregistrée ; vide si aucune des deux listes ne la connaît. */
export function libelleCategorieDe(valeur: string | null | undefined, isPt: boolean): string {
  const categorie = TOUTES_LES_CATEGORIES.find((c) => c.value === valeur)
  return categorie ? libelleCategorie(categorie, isPt) : ''
}

/** Un produit tel qu'il se tape. */
export interface ProduitSaisi {
  product_name: string
  product_ref: string
  category: string
  quantity: string
  unit: string
  notes: string
}

export interface SaisieDeDemande {
  titre: string
  message: string
  produits: ProduitSaisi[]
}

export const produitVide = (pays: Country): ProduitSaisi => ({
  product_name: '',
  product_ref: '',
  category: '',
  quantity: '1',
  unit: UNITES[pays][0],
  notes: '',
})

/** Un produit sans nom ne part pas. */
export const produitsNommes = (produits: readonly ProduitSaisi[]): ProduitSaisi[] => produits.filter((produit) => produit.product_name.trim())

/** Ce que reçoit `/api/rfq` : sans espaces autour des textes, sans les champs laissés vides. */
export const corpsDeLaDemande = ({ titre, message, produits }: SaisieDeDemande, pays: Country): CreateRFQPayload => ({
  title: titre.trim(),
  message: message.trim() || undefined,
  country: pays,
  items: produitsNommes(produits).map((produit) => ({
    product_name: produit.product_name.trim(),
    product_ref: produit.product_ref.trim() || undefined,
    category: produit.category || undefined,
    quantity: Number.parseFloat(produit.quantity) || 1,
    unit: produit.unit,
    notes: produit.notes.trim() || undefined,
  })),
})

export type Decision = 'accepted' | 'rejected'

/** Ce que le serveur enregistre avec une décision : une offre acceptée refuse les autres et clôt la demande. */
export const apresDecision = (demandes: readonly RFQ[], offreId: string, decision: Decision): RFQ[] => demandes.map((demande) => {
  if (!demande.offers?.some(({ id }) => id === offreId)) return demande
  const acceptee = decision === 'accepted'
  return {
    ...demande, status: acceptee ? 'closed' : demande.status,
    offers: demande.offers.map((offre) => {
      if (offre.id === offreId) return { ...offre, status: decision }
      return acceptee ? { ...offre, status: 'rejected' } : offre
    }),
  }
})

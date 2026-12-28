/**
 * Listes et unités de l'éditeur de devis et de factures d'une société BTP (hooks/dashboard/devis-btp/), communes au
 * calcul et à l'affichage. Les valeurs enregistrées restent en français : les PDF et le calcul de l'échéance les
 * lisent ainsi ; l'écran les traduit (tx).
 */
import type { ServiceBasic } from '@/lib/devis-types'
import { libellePrixCatalogue } from '@/lib/devis-prerempli'

// Unités BTP complètes — alignées avec le catalogue prestations (UNITES_DEVIS)
export const UNITES_TABLEAU = [
  // Géométrie
  { value: 'm2',       label: 'm² — Mètre carré' },
  { value: 'ml',       label: 'ml — Mètre linéaire' },
  { value: 'm',        label: 'm — Mètre' },
  { value: 'm3',       label: 'm³ — Mètre cube' },
  // Comptage
  { value: 'u',        label: 'u — Unité' },
  { value: 'pce',      label: 'pce — Pièce' },
  { value: 'ens',      label: 'ens — Ensemble' },
  { value: 'lot',      label: 'lot — Lot' },
  { value: 'pt',       label: 'pt — Point' },
  // Poids / volume liquide
  { value: 'kg',       label: 'kg — Kilogramme' },
  { value: 't',        label: 't — Tonne' },
  { value: 'L',        label: 'L — Litre' },
  // Conditionnement chantier
  { value: 'sac',      label: 'sac — Sac' },
  { value: 'rl',       label: 'rl — Rouleau' },
  { value: 'palette',  label: 'palette' },
  { value: 'benne',    label: 'benne' },
  { value: 'camion',   label: 'camion' },
  // Temps
  { value: 'h',        label: 'h — Heure' },
  { value: 'j',        label: 'j — Jour' },
  { value: 'sem',      label: 'sem — Semaine' },
  // Facturation
  { value: 'f',        label: 'f — Forfait' },
] as const

// Mapping catalogue BTP → devis (identifiants courts). Partagé entre
// l'aliment allServices et selectMotif (étapes).
const UNIT_CATALOGUE_TO_DEVIS: Record<string, string> = {
  'm²': 'm2', 'm2': 'm2', 'ml': 'ml', 'm': 'm', 'm³': 'm3', 'm3': 'm3',
  'u': 'u', 'pce': 'pce', 'ens': 'ens', 'lot': 'lot', 'pt': 'pt',
  'kg': 'kg', 't': 't', 'L': 'L', 'l': 'L',
  'sac': 'sac', 'rl': 'rl', 'palette': 'palette', 'benne': 'benne', 'camion': 'camion',
  'h': 'h', 'jour': 'j', 'j': 'j', 'semaine': 'sem', 'sem': 'sem',
  'forfait': 'f', 'f': 'f',
}
export function mapCatalogueUnit(u?: string): string {
  if (!u) return 'u'
  return UNIT_CATALOGUE_TO_DEVIS[u] || 'u'
}

/** Élément du catalogue du module Prestations, tel que le formulaire le lit (lib/btp/catalogue-prestations.ts). */
export interface ElementCatalogueFormulaire {
  id: number
  name: string
  type: string
  description?: string
  price?: { min?: number; max?: number }
  unit?: string
  etapes?: Array<string | { label: string; price?: number; unit?: string }>
}

export const DECLENCHEURS_ACOMPTE = [
  'À la signature',
  'Au démarrage',
  'À mi-chantier',
  'À la livraison',
  '30 jours',
  '60 jours',
] as const

// Plafond espèces : variable selon statut client (B2C 1 000 €, B2B 3 000 €,
// touriste non résident fiscal FR 15 000 €). Mention générique pour ne pas
// induire en erreur — l'artisan reste responsable du respect du plafond.
// Ref : art. L.112-6 C. monétaire et financier + décret 2015-741.
export const MODES_PAIEMENT = [
  'Virement bancaire',
  'Chèque',
  'Carte bancaire',
  'Espèces (selon plafond légal applicable)',
  'Prélèvement SEPA',
] as const

export const DELAIS_PAIEMENT = [
  'Comptant à réception',
  '30 jours',
  '45 jours fin de mois',
  '60 jours',
] as const

export const ESCOMPTES = [
  'Aucun escompte accordé pour paiement anticipé',
  '1 % pour paiement à 10 jours',
  '2 % pour paiement comptant',
] as const

export const TYPES_ASSURANCE = [
  { value: 'rc_pro',    label: 'RC Professionnelle' },
  { value: 'decennale', label: 'Décennale' },
  { value: 'both',      label: 'RC Pro + Décennale' },
] as const

export const fmt = (n: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

/** Nom d'un élément du catalogue dans les listes : son prix repris par la ligne, sinon sa fourchette ; sur devis, rien. */
export const nomEtPrixCatalogue = (s: ServiceBasic) => {
  const prix = libellePrixCatalogue(s, fmt)
  return prix ? `${s.name} — ${prix}` : s.name
}

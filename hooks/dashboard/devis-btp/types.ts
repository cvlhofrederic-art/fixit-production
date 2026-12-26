// Types communs aux hooks de l'éditeur de devis et de factures BTP.
import type { DevisFactureFormProps, ProductLine } from '@/lib/devis-types'
import type { useLanguesDevis } from './useLanguesDevis'
import type { useDocumentDevis } from './useDocumentDevis'
import type { useEntrepriseDevis } from './useEntrepriseDevis'
import type { useClientDevis } from './useClientDevis'
import type { useRegimeTvaDevis } from './useRegimeTvaDevis'
import type { useFactureDevis } from './useFactureDevis'
import type { useReglementDevis } from './useReglementDevis'
import type { useLignesDevis } from './useLignesDevis'
import type { useTotauxDevis } from './useTotauxDevis'
import type { useEcheancierDevis } from './useEcheancierDevis'
import type { useDechetsDevis } from './useDechetsDevis'
import type { useJointsDevis } from './useJointsDevis'
import type { useContenuDevis } from './useContenuDevis'

export type PropsEditeurDevis = DevisFactureFormProps & {
  /** Design final : le document se lit seulement, rien ne s'enregistre ni ne se valide. */
  lecture?: boolean
  /** Design final : une saisie dont le brouillon automatique n'est pas encore parti s'enregistre quand l'éditeur se ferme. */
  garderEnQuittant?: boolean
  /** Design final : vrai si une autre fenêtre a déjà émis ce document, ou enregistré sa réponse ; rien ne s'écrit alors par-dessus. */
  ecritAilleurs?: (id: string) => boolean
}
export type ArtisanEditeur = DevisFactureFormProps['artisan']
/** Document ouvert : enregistré, prérempli, ou absent (document neuf). */
export type DocumentInitial = DevisFactureFormProps['initialData']

export type CategorieTable = 'labor' | 'material' | 'frais'
/** Table ajoutée par la société : corps d'état, sous-traitance, acomptes à déduire… */
export type TableDevis = { id: string; name: string; category?: CategorieTable; lines: ProductLine[] }

/**
 * Sous-type de facture (cf. lib/devis-types.ts) : 'standard' = après prestation ; 'acompte' = versement avant
 * prestation (TVA exigible à l'encaissement) ; 'situation' = à l'avancement (chantier long) ; 'avoir' = note de crédit
 * annulant tout ou partie d'une facture émise.
 */
export type FactureSubType = 'standard' | 'acompte' | 'situation' | 'avoir'

/** Lieu d'intervention enregistré sur la fiche d'un client. */
export type LieuClient = { id: string; label: string; address: string }
export type ClientEnregistre = {
  id: string; name: string; email?: string; phone?: string; siret?: string; mainAddress?: string; address?: string
  interventionAddresses?: LieuClient[]
}

export type LanguesDevis = ReturnType<typeof useLanguesDevis>
export type DocumentDevis = ReturnType<typeof useDocumentDevis>
export type EntrepriseDevis = ReturnType<typeof useEntrepriseDevis>
export type ClientDevis = ReturnType<typeof useClientDevis>
export type RegimeDevis = ReturnType<typeof useRegimeTvaDevis>
export type FactureDevis = ReturnType<typeof useFactureDevis>
export type ReglementDevis = ReturnType<typeof useReglementDevis>
export type LignesDevis = ReturnType<typeof useLignesDevis>
export type TotauxDevis = ReturnType<typeof useTotauxDevis>
export type EcheancierDevis = ReturnType<typeof useEcheancierDevis>
export type DechetsDevis = ReturnType<typeof useDechetsDevis>
export type JointsDevis = ReturnType<typeof useJointsDevis>
export type ContenuDevis = ReturnType<typeof useContenuDevis>

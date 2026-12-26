// Types communs aux hooks de l'éditeur de devis et de factures BTP.
import type { DevisFactureFormProps } from '@/lib/devis-types'
import type { useLanguesDevis } from './useLanguesDevis'
import type { useDocumentDevis } from './useDocumentDevis'
import type { useEntrepriseDevis } from './useEntrepriseDevis'
import type { useClientDevis } from './useClientDevis'
import type { useRegimeTvaDevis } from './useRegimeTvaDevis'

export type PropsEditeurDevis = DevisFactureFormProps
export type ArtisanEditeur = DevisFactureFormProps['artisan']
/** Document ouvert : enregistré, prérempli, ou absent (document neuf). */
export type DocumentInitial = DevisFactureFormProps['initialData']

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

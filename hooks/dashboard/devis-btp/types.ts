// Types communs aux hooks de l'éditeur de devis et de factures BTP.
import type { DevisFactureFormProps } from '@/lib/devis-types'
import type { useLanguesDevis } from './useLanguesDevis'
import type { useDocumentDevis } from './useDocumentDevis'
import type { useEntrepriseDevis } from './useEntrepriseDevis'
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

export type LanguesDevis = ReturnType<typeof useLanguesDevis>
export type DocumentDevis = ReturnType<typeof useDocumentDevis>
export type EntrepriseDevis = ReturnType<typeof useEntrepriseDevis>
export type RegimeDevis = ReturnType<typeof useRegimeTvaDevis>

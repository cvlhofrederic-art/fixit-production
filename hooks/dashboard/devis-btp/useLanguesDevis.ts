'use client'

import { useMemo } from 'react'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'
import { localeTva, tauxTvaParDefaut } from '@/lib/tva-calculator'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import type { ArtisanEditeur } from './types'

/** Jour, langue de l'écran, langue du document et taux de TVA du pays. */
export function useLanguesDevis(artisan: ArtisanEditeur) {
  const today = dateDuJourLocale()
  const { t } = useTranslation()
  const locale = useLocale()
  // Textes de l'écran en portugais sur /pt (lib/devis-btp-traduction.ts) ; en français, rendu identique à avant.
  // Les valeurs enregistrées (mode et délai de paiement, escompte, déclencheur d'acompte…) restent en français :
  // les PDF et le calcul de l'échéance les lisent ainsi.
  const tx = useMemo(() => traducteurDevisBtp(locale), [locale])
  // Langue du DOCUMENT : celle de la fiche de la société, pas celle de l'écran (lib/btp/langue-documents.ts). Pays de
  // TVA, valeurs par défaut, mentions légales et PDF la suivent ; libellés, aides et messages restent dans la langue de
  // l'écran (tx, locale). Une société française ouverte sur /pt garde des devis et factures français (constat du
  // 27/11/2026), une société portugaise ouverte sur /fr des orçamentos et faturas portugais.
  const langueDoc = langueDocumentsBtp(artisan, locale)
  const txDoc = useMemo(() => traducteurDevisBtp(langueDoc), [langueDoc])
  // Taux de TVA du pays (lib/tva-calculator.ts) : une ligne neuve part à 23 % pour une société portugaise et propose
  // 23, 13, 6 et 0 % ; en France, 20 % et 20, 10, 5,5 et 0 % comme avant. Une ligne enregistrée garde son taux.
  const paysTva = localeTva(langueDoc)
  const tauxTvaDefaut = tauxTvaParDefaut(paysTva)
  // Première ligne d'une table ajoutée : 10 % en France (comportement antérieur), le taux normal au Portugal.
  const tauxTvaTableAjoutee = paysTva === 'pt' ? tauxTvaDefaut : 10

  return {
    today, t, locale, tx, langueDoc, txDoc, paysTva, tauxTvaDefaut, tauxTvaTableAjoutee,
  }
}

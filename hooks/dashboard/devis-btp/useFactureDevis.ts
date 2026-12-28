'use client'

import { useState, useMemo } from 'react'
import { parseDecimalInput4 } from '@/lib/money'
import type { DocumentInitial, FactureSubType } from './types'

/** Facture : sous-type, situation, acompte fractionné, avoir ; lecture des prix (négatifs pour un avoir). */
export function useFactureDevis(initialData: DocumentInitial) {
  const initialSubType = ((initialData as { factureSubType?: FactureSubType } | undefined)?.factureSubType) || 'standard'
  const [factureSubType, setFactureSubType] = useState<FactureSubType>(initialSubType)
  const [situationNumber, setSituationNumber] = useState<number | undefined>(
    (initialData as { situationNumber?: number } | undefined)?.situationNumber
  )
  const [situationAvancement, setSituationAvancement] = useState<number | undefined>(
    (initialData as { situationAvancement?: number } | undefined)?.situationAvancement
  )
  // ─── Champs spécifiques acompte fractionné ───
  const [acompteOrdre, setAcompteOrdre] = useState<number | undefined>(
    (initialData as { acompteOrdre?: number } | undefined)?.acompteOrdre
  )
  const [acompteTotal, setAcompteTotal] = useState<number | undefined>(
    (initialData as { acompteTotal?: number } | undefined)?.acompteTotal
  )
  const [acomptePourcentage, setAcomptePourcentage] = useState<number | undefined>(
    (initialData as { acomptePourcentage?: number } | undefined)?.acomptePourcentage
  )
  // ─── Champs spécifiques avoir ───
  const [parentInvoiceNumber, setParentInvoiceNumber] = useState<string>(
    ((initialData as { parentInvoiceNumber?: string } | undefined)?.parentInvoiceNumber) || ''
  )
  const [avoirMotif, setAvoirMotif] = useState<string>(
    ((initialData as { avoirMotif?: string } | undefined)?.avoirMotif) || ''
  )
  // Parser prix HT — autorise les valeurs négatives en mode AVOIR (annulation).
  // Référencé par tous les inputs de prix unitaire HT (labor, matériaux, frais,
  // custom tables) pour respecter la sémantique de l'avoir (montants négatifs).
  const priceHtParser = useMemo(
    () => (v: string | number) => parseDecimalInput4(v, undefined, { allowNegative: factureSubType === 'avoir' }),
    [factureSubType],
  )
  // Table « Acomptes déjà facturés (à déduire) » d'une facture de solde : montants négatifs.
  // Sans cela, retoucher une déduction la remettrait à 0 sans pouvoir la ressaisir.
  const priceHtParserDeduction = useMemo(
    () => (v: string | number) => parseDecimalInput4(v, undefined, { allowNegative: true }),
    [],
  )

  return {
    factureSubType, setFactureSubType, situationNumber, setSituationNumber, situationAvancement, setSituationAvancement,
    acompteOrdre, setAcompteOrdre, acompteTotal, setAcompteTotal, acomptePourcentage, setAcomptePourcentage,
    parentInvoiceNumber, setParentInvoiceNumber, avoirMotif, setAvoirMotif, priceHtParser, priceHtParserDeduction,
  }
}

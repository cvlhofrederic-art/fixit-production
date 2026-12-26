'use client'

import { useCallback, useRef } from 'react'
import type { ProductLine } from '@/lib/devis-types'
import { lignesALEchelle, remiseALEchelle, type Remise } from '@/lib/remise-commerciale'
import type { DocumentInitial, FactureSubType, TableDevis, DocumentDevis, LignesDevis, FactureDevis } from './types'

/**
 * Choix du sous-type de facture et conversion en acompte (auto X %, méthode pro) : clic « Acompte » dans le sélecteur
 * de type → pourcentage 50 % par défaut + lignes mises à l'échelle (×%) + numéro en série dédiée AC-. On mémorise les
 * lignes PLEINES avant mise à l'échelle pour pouvoir restaurer (zéro double-scaling, zéro dérive d'arrondi) si
 * l'utilisateur ressort du mode acompte. Lignes et remises en euros suivent la même échelle que les prix
 * (lib/remise-commerciale.ts) ; une remise en % ne bouge pas.
 */
export function useConversionAcompte({ initialData, facture, lignes, docNumberRef, setDocNumber }: {
  initialData: DocumentInitial; facture: FactureDevis; lignes: LignesDevis
} & Pick<DocumentDevis, 'docNumberRef' | 'setDocNumber'>) {
  const {
    factureSubType, setFactureSubType, acomptePourcentage, setAcomptePourcentage, parentInvoiceNumber, setParentInvoiceNumber,
  } = facture
  const {
    lines, setLines, materialLines, setMaterialLines, fraisLines, setFraisLines, customTables, setCustomTables,
    remiseGlobale, setRemiseGlobale,
  } = lignes
  const acompteScaledRef = useRef(false)
  const acompteOriginalRef = useRef<{
    lines: ProductLine[]; materialLines: ProductLine[]; fraisLines: ProductLine[]
    customTables: TableDevis[]
    remiseGlobale: Remise | undefined
  } | null>(null)

  // Met les lignes à l'échelle pct/100 à partir des lignes PLEINES mémorisées.
  const applyAcompteScale = useCallback((pct: number) => {
    if (!acompteOriginalRef.current) {
      acompteOriginalRef.current = {
        lines: lines.map((l) => ({ ...l })),
        materialLines: materialLines.map((l) => ({ ...l })),
        fraisLines: fraisLines.map((l) => ({ ...l })),
        customTables: customTables.map((t) => ({ ...t, lines: t.lines.map((l) => ({ ...l })) })),
        remiseGlobale,
      }
    }
    const o = acompteOriginalRef.current
    const r = (pct || 0) / 100
    setLines(lignesALEchelle(o.lines, r))
    setMaterialLines(lignesALEchelle(o.materialLines, r))
    setFraisLines(lignesALEchelle(o.fraisLines, r))
    setCustomTables(o.customTables.map((t) => ({ ...t, lines: lignesALEchelle(t.lines, r) })))
    setRemiseGlobale(remiseALEchelle(o.remiseGlobale, r))
    acompteScaledRef.current = true
  }, [
    lines, materialLines, fraisLines, customTables, remiseGlobale,
    setLines, setMaterialLines, setFraisLines, setCustomTables, setRemiseGlobale,
  ])

  const restoreAcompteOriginal = useCallback(() => {
    const o = acompteOriginalRef.current
    if (!o) return
    setLines(o.lines); setMaterialLines(o.materialLines); setFraisLines(o.fraisLines); setCustomTables(o.customTables)
    setRemiseGlobale(o.remiseGlobale)
    acompteScaledRef.current = false
    acompteOriginalRef.current = null
  }, [setLines, setMaterialLines, setFraisLines, setCustomTables, setRemiseGlobale])

  const handleSelectSubType = useCallback((st: FactureSubType) => {
    const wasAcompte = factureSubType === 'acompte'
    if (st === 'acompte' && !wasAcompte) {
      const pct = acomptePourcentage ?? 50
      if (acomptePourcentage == null) setAcomptePourcentage(50)
      applyAcompteScale(pct)
      // Mention du document source : le doc ouvert (facture/devis) devient le
      // parent de l'acompte → rendu PDF « (sur facture …) » + traçabilité.
      const sourceNum = (initialData as { docNumber?: string } | undefined)?.docNumber
      if (sourceNum && !parentInvoiceNumber) setParentInvoiceNumber(sourceNum)
      // Acompte = document INDÉPENDANT : on lui attribue un nouveau numéro
      // provisoire BR- (la facture/devis source garde le sien, jamais écrasé).
      // Le vrai numéro AC- est attribué à la validation (saveAndSend).
      docNumberRef.current = ''; setDocNumber('')
    } else if (st !== 'acompte' && wasAcompte) {
      if (acompteScaledRef.current) restoreAcompteOriginal()
      docNumberRef.current = ''; setDocNumber('')
    }
    setFactureSubType(st)
  }, [
    factureSubType, acomptePourcentage, applyAcompteScale, restoreAcompteOriginal, initialData, parentInvoiceNumber,
    setAcomptePourcentage, setParentInvoiceNumber, setFactureSubType, docNumberRef, setDocNumber,
  ])

  const changerPourcentageAcompte = (v: number | undefined) => {
    setAcomptePourcentage(v)
    // Si les lignes ont été mises à l'échelle dans cette session
    // (transition → acompte), on re-applique depuis les lignes
    // pleines mémorisées. Sinon le % reste une métadonnée (doc
    // déjà ouvert en acompte avec lignes déjà à la bonne échelle).
    if (acompteScaledRef.current && v != null) applyAcompteScale(v)
  }

  return {
    handleSelectSubType, changerPourcentageAcompte,
  }
}

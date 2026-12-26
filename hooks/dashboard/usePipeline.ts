'use client'

import { useEffect, useState } from 'react'
import { cartesDuPipeline, type CartePipeline } from '@/lib/documents/pipeline'
import type { SavedDocument } from '@/lib/types'

interface EntreePipeline {
  /** Compte dont le navigateur garde les documents ; rien ne se lit tant qu'il n'est pas connu. */
  artisanId: string | undefined
  /** Devis et factures de la page. */
  documents: SavedDocument[] | undefined
  isPt: boolean
}

const lire = (cle: string): SavedDocument[] => JSON.parse(localStorage.getItem(cle) || '[]')

/** Pipeline commercial, écran de l'artisan et écran actuel de la société : les documents rangés par étape, et le total de chaque étape. */
export function usePipeline({ artisanId, documents, isPt }: EntreePipeline) {
  const [items, setItems] = useState<CartePipeline[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!artisanId) return
    try {
      // La liste de la page (base et navigateur réunis) si elle en a une, sinon ce que garde le navigateur.
      const allDocs = documents && documents.length > 0
        ? documents
        : [...lire(`fixit_documents_${artisanId}`), ...lire(`fixit_drafts_${artisanId}`)]
      setItems(cartesDuPipeline(allDocs, isPt))
    } catch {
      // Ligne vide ou stockage abîmé : l'écran se dit vide au lieu de planter.
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [artisanId, isPt, documents])

  const getStageItems = (stageId: string) => items.filter((i) => i.stage === stageId)
  const getStageTotal = (stageId: string) => getStageItems(stageId).reduce((sum, i) => sum + i.montant, 0)

  return { items, loading, getStageItems, getStageTotal, totalPipeline: items.reduce((s, i) => s + i.montant, 0) }
}

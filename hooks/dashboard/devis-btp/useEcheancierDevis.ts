'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import type { DevisAcompte } from '@/lib/devis-types'
import type { ArtisanEditeur, DocumentInitial, LanguesDevis } from './types'

/** Échéancier des acomptes : saisie, total des pourcentages, échéancier par défaut de la société. */
export function useEcheancierDevis({ artisan, initialData, docType, tx }: {
  artisan: ArtisanEditeur; initialData: DocumentInitial; docType: 'devis' | 'facture'; tx: LanguesDevis['tx']
}) {
  // Acomptes — load saved defaults from localStorage when no initialData.
  // Défaut activé seulement sur DEVIS : l'échéancier se définit au devis. Une
  // facture créée directement (sans devis source) ne porte pas d'échéancier ;
  // une facture issue d'un devis hérite de `initialData.acomptesEnabled`.
  const [acomptesEnabled, setAcomptesEnabled] = useState(initialData?.acomptesEnabled ?? (docType === 'devis'))
  const [acomptes, setAcomptes] = useState<DevisAcompte[]>(() => {
    if (initialData?.acomptes && initialData.acomptes.length > 0) return initialData.acomptes
    try {
      const saved = localStorage.getItem(`fixit_echeancier_default_${artisan?.id || 'default'}`)
      if (saved) {
        const parsed = JSON.parse(saved) as Array<{ label: string; pourcentage: number }>
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((p, i) => ({
            id: `a${i + 1}`,
            ordre: i + 1,
            label: `Acompte ${i + 1}`,
            pourcentage: p.pourcentage,
            declencheur: p.label,
          }))
        }
      }
    } catch { /* ignore corrupt data */ }
    return [{ id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 30, declencheur: 'À la signature' }]
  })

  const addAcompte = () => {
    const nextOrdre = acomptes.length + 1
    setAcomptes([
      ...acomptes,
      {
        id: `a${Date.now()}`,
        ordre: nextOrdre,
        label: `Acompte ${nextOrdre}`,
        pourcentage: 0,
        declencheur: 'À la livraison',
      },
    ])
  }

  const updateAcompte = (id: string, patch: Partial<DevisAcompte>) => {
    setAcomptes(acomptes.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  const removeAcompte = (id: string) => {
    setAcomptes(acomptes.filter((a) => a.id !== id))
  }

  const saveEcheancierAsDefault = () => {
    try {
      const toSave = acomptes
        .filter((a) => a.pourcentage > 0)
        .map((a) => ({ label: a.declencheur, pourcentage: a.pourcentage }))
      localStorage.setItem(`fixit_echeancier_default_${artisan?.id || 'default'}`, JSON.stringify(toSave))
      toast.success(tx('Échéancier enregistré comme défaut'))
    } catch (err) {
      console.warn('[DevisBTP] écheancier save failed', err)
      toast.error(tx('Impossible d\'enregistrer l\'échéancier'))
    }
  }

  const totalAcomptePct = acomptes.reduce((s, a) => s + (a.pourcentage || 0), 0)

  // `setAcomptes` : une répartition toute faite (50 / 30 / 20) remplace toutes les phases d'un coup, dans l'éditeur final.
  return {
    acomptesEnabled, setAcomptesEnabled, acomptes, setAcomptes, addAcompte, updateAcompte, removeAcompte, saveEcheancierAsDefault,
    totalAcomptePct,
  }
}

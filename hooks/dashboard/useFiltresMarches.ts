'use client'

import { useEffect, useState } from 'react'
import type { TypeAnnonces } from '@/lib/marches/types'

const REGION_DE_DEPART = 'paca'

/** Filtres de la bourse. La région et les départements se gardent dans le navigateur, sur demande. */
export function useFiltresMarches(ficheId: string | undefined, isArtisan: boolean) {
  const [filterCategory, setFilterCategory] = useState('')
  const [filterRegion, setFilterRegion] = useState(REGION_DE_DEPART)
  const [filterDepartments, setFilterDepartments] = useState<string[]>([])
  const [filterMarcheType, setFilterMarcheType] = useState<TypeAnnonces>('tous')
  const [prefsSaved, setPrefsSaved] = useState(false)

  // Un artisan n'a pas les choix « publics » et « privés » : une ancienne préférence revient à « tous ».
  useEffect(() => {
    if (isArtisan && (filterMarcheType === 'publics' || filterMarcheType === 'prives')) setFilterMarcheType('tous')
  }, [isArtisan, filterMarcheType])

  useEffect(() => {
    if (!ficheId) return
    try {
      const saved = localStorage.getItem(`fixit_marches_geo_${ficheId}`)
      if (saved) {
        const { region, departments } = JSON.parse(saved)
        if (region) setFilterRegion(region)
        if (departments?.length) setFilterDepartments(departments)
      }
    } catch {
      // Zone illisible dans le navigateur : la région de départ reste.
    }
  }, [ficheId])

  /** Faux si le navigateur a refusé (stockage plein ou bloqué) : le bouton ne dit alors pas « enregistré ». */
  const saveGeoPrefs = (): boolean => {
    if (!ficheId) return false
    try {
      localStorage.setItem(`fixit_marches_geo_${ficheId}`, JSON.stringify({ region: filterRegion, departments: filterDepartments }))
    } catch {
      return false
    }
    setPrefsSaved(true)
    setTimeout(() => setPrefsSaved(false), 2000)
    return true
  }

  return {
    filterCategory, setFilterCategory,
    filterRegion, setFilterRegion,
    filterDepartments, setFilterDepartments,
    filterMarcheType, setFilterMarcheType,
    prefsSaved, saveGeoPrefs,
  }
}

export type FiltresMarches = ReturnType<typeof useFiltresMarches>

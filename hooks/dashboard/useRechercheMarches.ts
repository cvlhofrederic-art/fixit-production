'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { AnnonceTrouvee, BilanRecherche, FicheBourse } from '@/lib/marches/types'

const UN_JOUR = 24 * 60 * 60 * 1000

interface EntreeRecherche {
  fiche: FicheBourse | null | undefined
  pays: string
  isPt: boolean
  metiers: string[]
  region: string
  departments: string[]
}

/** Recherche dans les sources publiques (BOAMP, TED, BASE.gov) : sur demande, et seule au plus une fois par 24 heures. */
export function useRechercheMarches({ fiche, pays, isPt, metiers, region, departments }: EntreeRecherche) {
  const [scanning, setScanning] = useState(false)
  const [scanResults, setScanResults] = useState<AnnonceTrouvee[]>([])
  const [scanMeta, setScanMeta] = useState<BilanRecherche | null>(null)
  const [scanError, setScanError] = useState('')
  const [showScanResults, setShowScanResults] = useState(true)
  const ville = fiche?.city

  /** Rend le nombre de marchés trouvés, ou `null` si la recherche n'a pas abouti (`scanError` dit pourquoi). */
  const handleScanMarches = useCallback(async (): Promise<number | null> => {
    if (metiers.length === 0) {
      setScanError(isPt ? 'Selecione uma categoria primeiro' : 'Sélectionnez un corps de métier dans le menu déroulant')
      return null
    }
    setScanning(true)
    setScanError('')
    setScanResults([])
    setScanMeta(null)
    try {
      const { data: sess } = await supabase.auth.getSession()
      const token = sess?.session?.access_token
      if (!token) { setScanError(isPt ? 'Sessão expirada' : 'Session expirée'); return null }
      const res = await fetch('/api/marches/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          country: pays,
          daysBack: 30,
          metiers: [...metiers],
          location: ville || (pays === 'PT' ? 'Porto' : 'Marseille'),
          region: region || undefined,
          departments: departments.length > 0 ? departments : undefined,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setScanError(err.error || (isPt ? `Erro ${res.status}` : `Erreur ${res.status}`))
        return null
      }
      const data = await res.json()
      const trouves: AnnonceTrouvee[] = data.marches || []
      setScanResults(trouves)
      setScanMeta(data.meta || null)
      setShowScanResults(true)
      return trouves.length
    } catch {
      setScanError(isPt ? 'Erro de ligação ao scanner' : 'Erreur de connexion au scanner')
      return null
    } finally {
      setScanning(false)
    }
  }, [isPt, pays, ville, metiers, region, departments])

  const ficheId = fiche?.id
  const hasAutoScanned = useRef(false)
  useEffect(() => {
    if (hasAutoScanned.current || metiers.length === 0 || scanning) return
    const cacheKey = `fixit_scan_last_${ficheId}`
    const lastScan = localStorage.getItem(cacheKey)
    const now = Date.now()
    if (lastScan && now - Number.parseInt(lastScan) < UN_JOUR) return
    // Datée avant de partir : deux onglets ouverts ensemble ne cherchent pas deux fois.
    hasAutoScanned.current = true
    localStorage.setItem(cacheKey, String(now))
    void handleScanMarches()
  }, [metiers, scanning, handleScanMarches, ficheId])

  return { scanning, scanResults, scanMeta, scanError, showScanResults, handleScanMarches }
}

'use client'

import { useEffect, useState } from 'react'
import { isSmallBusinessStatus } from '@/lib/devis-utils'

/** Artisan auto-entrepreneur (franchise de taxe, art. 293 B du CGI en France, art. 53 du CIVA au Portugal). */
export function useFranchiseArtisan(isArtisan: boolean, locale: string): boolean {
  const [isFranchise, setIsFranchise] = useState(false)

  useEffect(() => {
    if (!isArtisan) return
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/btp?table=settings', { credentials: 'include' })
        if (!res.ok) return
        const data = await res.json()
        const statut: string | undefined = data?.settings?.statut_juridique || data?.settings?.company_type
        if (cancelled || !statut) return
        setIsFranchise(isSmallBusinessStatus(statut, locale as 'fr' | 'pt'))
      } catch {
        // Réglages non lus : le bandeau d'information ne s'affiche pas.
      }
    })()
    return () => { cancelled = true }
  }, [isArtisan, locale])

  return isFranchise
}

'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import type { PdfV3Photo } from '@/lib/pdf/devis-pdf-v3'
import { supabase } from '@/lib/supabase'
import { avecListes } from '@/lib/rapports-listes'
import type { ArtisanEditeur } from './types'

/** Rapport d'intervention et photos de chantier joints au document. */
export function useJointsDevis(artisan: ArtisanEditeur) {
  // Rapport d'intervention joint
  const [attachedRapportId, setAttachedRapportId] = useState<string | null>(null)
  const [availableRapports, setAvailableRapports] = useState<Record<string, unknown>[]>([])

  // Photos chantier
  const [availablePhotos, setAvailablePhotos] = useState<Array<{
    id: string; url: string; label?: string; taken_at?: string;
    lat?: number; lng?: number; booking_id?: string
  }>>([])
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set())
  const [photosLoading, setPhotosLoading] = useState(false)

  // Derived rapport object for PDF
  const attachedRapport = useMemo(() => {
    if (!attachedRapportId) return null
    const r = availableRapports.find((rap: Record<string, unknown>) => rap.id === attachedRapportId)
    if (!r) return null
    return {
      rapportNumber: (r.rapportNumber as string) || '',
      interventionDate: (r.interventionDate as string) || undefined,
      startTime: (r.startTime as string) || undefined,
      endTime: (r.endTime as string) || undefined,
      motif: (r.motif as string) || undefined,
      siteAddress: (r.siteAddress as string) || undefined,
    }
  }, [attachedRapportId, availableRapports])

  // Derived selected photos for PDF
  const selectedPhotos: PdfV3Photo[] = useMemo(() => {
    return availablePhotos.filter(p => selectedPhotoIds.has(p.id)).map(p => ({
      id: p.id, url: p.url, label: p.label, taken_at: p.taken_at, lat: p.lat, lng: p.lng,
    }))
  }, [availablePhotos, selectedPhotoIds])

  const togglePhotoSelection = useCallback((photoId: string) => {
    setSelectedPhotoIds(prev => {
      const next = new Set(prev)
      if (next.has(photoId)) next.delete(photoId); else next.add(photoId)
      return next
    })
  }, [])

  // Load rapports from localStorage
  useEffect(() => {
    if (typeof window === 'undefined' || !artisan?.id) return
    try {
      const rapports = JSON.parse(localStorage.getItem(`fixit_rapports_${artisan.id}`) || '[]')
      setAvailableRapports(rapports.map(avecListes))
    } catch { setAvailableRapports([]) }
  }, [artisan?.id])

  // Load photos from API
  useEffect(() => {
    if (!artisan?.id) return
    const fetchPhotos = async () => {
      setPhotosLoading(true)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) { setPhotosLoading(false); return }
        const res = await fetch(`/api/artisan-photos?artisan_id=${artisan.id}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (res.ok) { const json = await res.json(); setAvailablePhotos(json.data || []) }
      } catch { /* pas de photos = pas grave */ }
      setPhotosLoading(false)
    }
    void fetchPhotos()
  }, [artisan?.id])

  return {
    attachedRapportId, setAttachedRapportId, availableRapports, attachedRapport,
    availablePhotos, selectedPhotoIds, setSelectedPhotoIds, photosLoading, selectedPhotos, togglePhotoSelection,
  }
}

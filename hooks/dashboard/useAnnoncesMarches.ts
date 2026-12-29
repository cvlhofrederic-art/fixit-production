'use client'

import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import type { AnnonceMarche, EtatLecture, TypeAnnonces } from '@/lib/marches/types'

interface EntreeAnnonces {
  pays: string
  /** Métiers séparés par des virgules. Un texte, jamais un tableau : un tableau recréé à chaque rendu ferait relire sans fin. */
  metiersKey: string
  category: string
  marcheType: TypeAnnonces
  isArtisan: boolean
  isPt: boolean
  /** Nombre d'annonces demandées ; sans lui, celui de la route. */
  parPage?: number
  /** L'écran montre lui-même l'échec : pas de message en plus. */
  muet?: boolean
}

function adresseDesAnnonces({ pays, metiersKey, category, marcheType, isArtisan, parPage }: EntreeAnnonces): string {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  params.set('pays', pays)
  params.set('status', 'open')
  // L'artisan ne voit jamais les marchés publics trouvés par la recherche : « tous » veut dire « privés » pour lui.
  if (marcheType !== 'tous') params.set('marche_type', marcheType)
  else if (isArtisan) params.set('marche_type', 'prives')
  if (metiersKey) params.set('metiers', metiersKey)
  if (parPage) params.set('per_page', String(parPage))
  return `/api/marches?${params.toString()}`
}

/** Annonces ouvertes du pays et des métiers du compte. */
export function useAnnoncesMarches({ pays, metiersKey, category, marcheType, isArtisan, isPt, parPage, muet = false }: EntreeAnnonces) {
  const [marches, setMarches] = useState<AnnonceMarche[]>([])
  const [loading, setLoading] = useState(true)
  const [lecture, setLecture] = useState<EtatLecture>('en-cours')

  const fetchMarches = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(adresseDesAnnonces({ pays, metiersKey, category, marcheType, isArtisan, isPt, parPage }))
      if (!res.ok) throw new Error('Failed to fetch marches')
      const data = await res.json()
      setMarches(data.marches || [])
      setLecture('ok')
    } catch (e) {
      setLecture('echec')
      if (!muet) {
        console.error('Marches fetch failed:', e)
        toast.error(isPt ? 'Erro ao carregar as oportunidades' : 'Erreur de chargement des marchés')
      }
      setMarches([])
    } finally {
      setLoading(false)
    }
  }, [pays, metiersKey, category, marcheType, isArtisan, isPt, parPage, muet])

  return { marches, loading, lecture, fetchMarches }
}

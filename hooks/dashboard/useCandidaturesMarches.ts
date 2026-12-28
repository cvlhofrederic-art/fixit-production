'use client'

import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { CandidatureMarche, EtatLecture } from '@/lib/marches/types'

interface EntreeCandidatures {
  ficheId: string | undefined
  isSociete: boolean
  isPt: boolean
  /** Nombre de candidatures demandées ; sans lui, celui de la route. */
  parPage?: number
  /** L'écran montre lui-même l'échec : pas de message en plus. */
  muet?: boolean
}

/** Candidatures du compte. */
export function useCandidaturesMarches({ ficheId, isSociete, isPt, parPage, muet = false }: EntreeCandidatures) {
  const [myBids, setMyBids] = useState<CandidatureMarche[]>([])
  // Compté à la lecture : l'écran d'origine garde le dernier nombre connu quand une relecture échoue.
  const [activeBids, setActiveBids] = useState(0)
  const [lecture, setLecture] = useState<EtatLecture>('en-cours')

  const fetchMyBids = useCallback(async () => {
    if (!ficheId) return
    let statut = 0
    try {
      // Route réservée au titulaire de la fiche (ses candidatures et leurs prix) : jeton requis.
      const res = await fetchAuthentifie(`/api/marches?my_bids=true&artisan_id=${ficheId}${parPage ? `&per_page=${parPage}` : ''}`)
      statut = res.status
      if (!res.ok) throw new Error('Failed to fetch bids')
      const data = await res.json()
      const bids: CandidatureMarche[] = data.candidatures || data.bids || []
      setMyBids(bids)
      setActiveBids(bids.filter(b => b.status === 'pending').length)
      setLecture('ok')
    } catch {
      setMyBids([])
      setLecture(statut === 403 ? 'refus' : 'echec')
      // Société BTP : un refus du serveur (session expirée, limite de débit, panne) est dit, sinon il s'affiche
      // comme « aucune candidature ». Identifiant fixe : une relance remplace le message au lieu de l'empiler.
      // Côté artisan, le comportement n'est pas modifié (règle artisan / BTP).
      if (isSociete && !muet) {
        toast.error(isPt ? 'Não foi possível carregar as suas candidaturas' : 'Impossible de charger vos candidatures', { id: 'marches-mes-candidatures' })
      }
    }
  }, [ficheId, isSociete, isPt, parPage, muet])

  return { myBids, activeBids, lecture, fetchMyBids }
}

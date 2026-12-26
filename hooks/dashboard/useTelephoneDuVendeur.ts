'use client'

import { useEffect, useState } from 'react'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'

/**
 * Téléphone donné par le vendeur d'une annonce, lu dans sa fiche avec la session : la liste publique ne le porte pas.
 * Cette lecture compte une vue. Vide tant qu'il n'est pas lu, ou si le vendeur n'en a pas donné.
 */
export function useTelephoneDuVendeur(annonceId: string): string {
  const [telephone, setTelephone] = useState('')
  useEffect(() => {
    let quittee = false
    const lire = async () => {
      try {
        const reponse = await fetchAuthentifie(`/api/marketplace-btp/${annonceId}`)
        if (!reponse.ok) throw new Error(`Annonce non lue (${reponse.status})`)
        const { listing } = await reponse.json() as { listing?: { vendeur_phone?: unknown } }
        const numero = listing?.vendeur_phone
        if (!quittee && typeof numero === 'string') setTelephone(numero.trim())
      } catch (raison) {
        // La demande s'écrit aussi sans lui.
        console.warn('[marketplace-btp] téléphone du vendeur non lu :', raison)
      }
    }
    void lire()
    return () => { quittee = true }
  }, [annonceId])
  return telephone
}

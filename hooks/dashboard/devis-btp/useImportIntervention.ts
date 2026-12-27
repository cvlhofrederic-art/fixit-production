'use client'

import { useState, useMemo } from 'react'
import { toast } from 'sonner'
import type { ProductLine } from '@/lib/devis-types'
import { lignePreremplie, montantEstUnTotal, uniteDuCatalogue } from '@/lib/devis-prerempli'
import { montantAnnonce, prestationAuPrixClient } from '@/lib/prix-client'
import type { LanguesDevis, ClientDevis, LignesDevis, PropsEditeurDevis } from './types'

/** Préremplissage depuis une intervention confirmée ou terminée. */
export function useImportIntervention({ artisan, services, bookings, tx, tauxTvaDefaut, client, setLines }:
  Pick<PropsEditeurDevis, 'artisan' | 'services' | 'bookings'> & Pick<LanguesDevis, 'tx' | 'tauxTvaDefaut'> & {
    client: Pick<ClientDevis, 'clientName' | 'setClientName' | 'interventionAddress' | 'setInterventionAddress'>
    setLines: LignesDevis['setLines']
  }) {
  const { clientName, setClientName, interventionAddress, setInterventionAddress } = client
  const [selectedBookingId, setSelectedBookingId] = useState('')

  const importableBookings = useMemo(() => {
    return (bookings || [])
      .filter((b) => ['confirmed', 'completed', 'terminé', 'confirmé'].includes((b.status || '').toLowerCase()))
      .slice(0, 20)
  }, [bookings])

  const importFromBooking = (bookingId: string) => {
    const b = bookings.find((x) => x.id === bookingId)
    if (!b) return
    setClientName(b.client_name || clientName)
    setInterventionAddress(b.address || interventionAddress)
    if (b.services?.name) {
      // Utiliser setState fonctionnel : calcule l'ID sur l'état frais, évite les
      // collisions d'ID entre imports successifs (bug : suppression groupée à la croix)
      setLines(prev => {
        const filtered = prev.filter((l) => l.description.trim().length > 0)
        const nextId = Math.max(0, ...prev.map((l) => Number(l.id) || 0)) + 1
        // Part hors taxe du montant annoncé au client (lib/prix-client.ts) : le devis retombe dessus, au forfait si c'est un
        // total, sinon à l'unité du catalogue. Sans montant (quantité non donnée) : son prix unique, sinon 0, à chiffrer. Comme
        // « Faire un devis » dans l'agenda.
        const montantTtc = montantAnnonce(b)
        const prestation = services.find((s) => s.id === b.service_id)
        const { priceHT, totalHT } = lignePreremplie({ id: nextId, description: b.services!.name, tauxTva: tauxTvaDefaut, montantTtc, prestation })
        const newLine: ProductLine = {
          id: nextId,
          description: b.services!.name,
          qty: 1,
          unit: !prestation || montantEstUnTotal(b, prestationAuPrixClient(prestation, artisan)) ? 'f' : uniteDuCatalogue(prestation),
          priceHT,
          tvaRate: tauxTvaDefaut,
          totalHT,
        }
        return [...filtered, newLine]
      })
    }
    // Notes complémentaires : laisser vide par défaut, l'artisan les remplit s'il veut
    toast.success(tx('Pré-rempli depuis l\'intervention'))
  }

  return {
    selectedBookingId, setSelectedBookingId, importableBookings, importFromBooking,
  }
}

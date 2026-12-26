// Rendez-vous accepté, refusé, terminé ou créé par le professionnel : tableau de bord (hooks/dashboard/useBookings.ts,
// bulle de Fixy) et écran mobile (app/(commun)/pro/mobile/page.tsx).
//
// Ces écrans affichaient le nouveau statut sans lire la réponse de la base : le professionnel croyait le rendez-vous
// accepté, le client ne voyait rien changer (26/12/2026). Même règle que « Validation automatique des RDV » : l'écran ne
// change qu'une fois l'écriture enregistrée, et un échec se dit dans sa langue.

import { toast } from 'sonner'
import type { Booking } from '@/lib/types'
import { ecrireEtVerifier } from '@/lib/agenda/ecriture-verifiee'
import { messageEchecEnregistrement } from '@/lib/agenda/echec-enregistrement'

export type ChampsDuStatut = Pick<Booking, 'confirmed_at' | 'cancelled_at' | 'completed_at'> & { status: string }

/** Enregistre le statut et rend les champs écrits ; null si rien n'a été enregistré (déjà annoncé à l'écran). */
export async function enregistrerStatutReservation(id: string, status: string, estPt: boolean): Promise<ChampsDuStatut | null> {
  const maintenant = new Date().toISOString()
  const champs: ChampsDuStatut = {
    status,
    ...(status === 'confirmed' ? { confirmed_at: maintenant } : {}),
    ...(status === 'cancelled' ? { cancelled_at: maintenant } : {}),
    ...(status === 'completed' ? { completed_at: maintenant } : {}),
  }
  const enregistre = await ecrireEtVerifier({
    table: 'bookings', id, valeur: champs, objet: 'statut du rendez-vous', estPt,
    repli: { fr: "Le rendez-vous n'a pas été modifié.", pt: 'A marcação não foi alterada.' },
  })
  return enregistre ? champs : null
}

/** Rendez-vous que la base n'a pas enregistré : `reponse`, celle de son insertion. */
export function signalerReservationNonCreee(reponse: { status: number; error: { message: string } | null }, estPt: boolean): void {
  console.error('[rendez-vous] non créé :', reponse.status, reponse.error?.message ?? 'aucune ligne rendue')
  toast.error(messageEchecEnregistrement(reponse.status > 0 ? reponse.status : null, {}, estPt, {
    fr: "Le rendez-vous n'a pas été créé.", pt: 'A marcação não foi criada.',
  }))
}

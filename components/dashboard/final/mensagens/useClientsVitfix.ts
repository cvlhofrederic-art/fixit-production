import { useCallback, useEffect, useRef, useState } from 'react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { decouperAdresse } from '@/lib/devis-prerempli'

/** Client qui a un compte Vitfix et au moins un rendez-vous avec la société : les seuls à qui le serveur laisse écrire. */
export interface ClientVitfix {
  id: string
  nom: string
  telephone: string
  ville: string
  /** Ses rendez-vous avec la société. */
  rendezVous: string[]
}

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

function lireClient(brut: unknown): ClientVitfix[] {
  const { id, name, phone, address, bookings } = (brut ?? {}) as Record<string, unknown>
  const nom = texte(name)
  const rendezVous = Array.isArray(bookings) ? bookings.map((un: { id?: unknown } | null) => texte(un?.id)).filter(Boolean) : []
  return typeof id === 'string' && nom ? [{ id, nom, telephone: texte(phone), ville: decouperAdresse(texte(address)).ville, rendezVous }] : []
}

/** Lus seulement quand l'écran en a besoin : une fiche d'ordre, ou une nouvelle conversation. */
export function useClientsVitfix(ficheId: string, voulus: boolean) {
  const [clients, setClients] = useState<ClientVitfix[]>([])
  const [lecture, setLecture] = useState<EtatLecture>('en cours')
  const demandes = useRef(false)

  const relire = useCallback(async () => {
    demandes.current = true
    try {
      const res = await fetchAuthentifie(`/api/artisan-clients?artisan_id=${ficheId}`)
      const lus: unknown = res.ok ? (await res.json()).clients : undefined
      if (!Array.isArray(lus)) throw new Error(`clients non lus (${res.status})`)
      setClients(lus.flatMap((brut) => lireClient(brut)).sort((a, b) => a.nom.localeCompare(b.nom)))
      setLecture('faite')
    } catch (e) {
      console.error('[messagerie] clients :', e)
      setLecture('en échec')
    }
  }, [ficheId])

  useEffect(() => {
    if (voulus && !demandes.current) void relire()
  }, [voulus, relire])
  return { clients, lecture, relire }
}

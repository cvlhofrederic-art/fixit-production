'use client'

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { fetchAllBookings, type FetchAllBookingsResult } from '@/lib/bookings-fetch'
import { supabase } from '@/lib/supabase'
import type { Booking } from '@/lib/types'
import type { EtatLecture } from './useLectureDocuments'

/** Réservations lues, même si la lecture s'est coupée en route : les plus récentes viennent d'abord, et la semaine avec elles. */
const issueDeLaLecture = ({ data, truncated }: FetchAllBookingsResult): EtatLecture => (truncated && data.length === 0 ? 'en échec' : 'faite')

/**
 * Suit la lecture des réservations des clients lancée par la page, et la refait à la demande quand elle a échoué. Faite au
 * départ : seul le compte qui a sa propre fiche en lit en base, les autres n'attendent rien.
 */
export function useLectureReservations(setBookings: Dispatch<SetStateAction<Booking[]>>) {
  const [lectureReservations, setLectureReservations] = useState<EtatLecture>('faite')
  const ficheARelire = useRef<string | null>(null)
  const notees = useRef(0)

  /** Appelé quand la page commence à lire les réservations de cette fiche, puis avec ce qu'elle a lu. */
  const noterReservations = useCallback((fiche: string, lues?: FetchAllBookingsResult) => {
    const issue = lues ? issueDeLaLecture(lues) : 'en cours'
    notees.current += 1
    ficheARelire.current = issue === 'en échec' ? fiche : null
    setLectureReservations(issue)
  }, [])

  /** Redemande les réservations si la dernière lecture a échoué ; sinon, ne fait rien. */
  const relireReservations = useCallback(() => {
    const fiche = ficheARelire.current
    if (fiche === null) return
    noterReservations(fiche)
    const numero = notees.current
    void fetchAllBookings(supabase, fiche).then((relues) => {
      // Relues entre-temps après une action de Fixy : plus récentes que celles-ci.
      if (numero !== notees.current) return
      const ids = new Set(relues.data.map(({ id }) => id))
      // Un rendez-vous créé ici depuis reste dans la liste.
      setBookings((avant) => [...avant.filter(({ id }) => !ids.has(id)), ...relues.data])
      noterReservations(fiche, relues)
    })
  }, [noterReservations, setBookings])

  return { lectureReservations, noterReservations, relireReservations }
}

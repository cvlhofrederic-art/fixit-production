'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { useAvailability } from './useAvailability'

type Horaires = Pick<ReturnType<typeof useAvailability>, 'availability' | 'dayServices' | 'loadCalendarData'>
type Lus = Pick<Horaires, 'availability' | 'dayServices'>

/** `lue` une fois pour toutes : une relecture en échec garde à l'écran ce qui était lu. */
export type LectureHoraires = 'en cours' | 'lue' | 'non lue'

/**
 * Dit si les horaires de la fiche ont été lus. useAvailability annonce un échec par un message et garde des listes vides :
 * l'écran prendrait une panne pour une semaine jamais réglée. Une lecture réussie, elle, remplace toujours les deux listes.
 */
export function useLectureHoraires({ availability, dayServices, loadCalendarData }: Horaires) {
  const affiches = useRef<Lus>({ availability, dayServices })
  useEffect(() => { affiches.current = { availability, dayServices } }, [availability, dayServices])
  /** Les listes d'avant la première lecture. */
  const [avant, setAvant] = useState<Lus | null>(null)
  const [finie, setFinie] = useState(false)

  const lireHoraires = useCallback(async (...demande: Parameters<Horaires['loadCalendarData']>) => {
    const depart = affiches.current
    setAvant((premiere) => premiere ?? depart)
    setFinie(false)
    const absences = await loadCalendarData(...demande)
    // Sans réponse, rien n'a été lu : c'est déjà fait, ou une autre lecture est en route.
    if (absences) setFinie(true)
    return absences
  }, [loadCalendarData])

  const lue = avant !== null && availability !== avant.availability && dayServices !== avant.dayServices
  let lectureHoraires: LectureHoraires = finie ? 'non lue' : 'en cours'
  // Dès que les deux listes sont là : les absences de l'agenda, lues par la même demande, peuvent encore se faire attendre.
  if (lue) lectureHoraires = 'lue'
  return { lectureHoraires, lireHoraires }
}

import { useEffect, useState } from 'react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { dateDeCle } from '@/lib/agenda/dates'
import { lireAbsencesArtisan } from '@/lib/absences-artisan'
import { lireAgenda } from '@/lib/btp/agenda-client'
import type { EvenementEcran } from '@/lib/btp/agenda-regles'
import type { Booking } from '@/lib/types'
import { evenementsDuJour, heuresLibres, reservationsDuJour, type Occupation } from './creneaux'
import type { Ordre } from './ordre'
import { DUREE_DE_DEPART } from './textes'

export interface EntreeAgenda {
  reservations: readonly Booking[]
  lectureReservations: EtatLecture
  /** Jour d'absence ou de fermeture que la page connaît : elle ne lit ceux de la base qu'avec l'Agenda. */
  isDateAbsent: (date: Date) => { absent: boolean }
}

export interface Creneaux {
  /** Trois heures libres au plus. */
  heures: string[]
  /** Moments pris ce jour-là ; `null` si l'agenda n'est pas lisible par ce compte, ou pas lu : rien n'est dit libre. */
  occupations: Occupation[] | null
  absent: boolean
  /** L'agenda n'a pas encore répondu. */
  enLecture: boolean
}

/** Une absence enregistrée en base couvre-t-elle ce jour ? `null` si elles n'ont pas pu être lues. */
async function absentEnBase(ficheId: string, jour: string): Promise<boolean | null> {
  try {
    const res = await lireAbsencesArtisan(ficheId)
    const { data } = await res.json() as { data?: { start_date: string; end_date: string }[] | null }
    return res.ok && Array.isArray(data) ? data.some(({ start_date: debut, end_date: fin }) => jour >= debut && jour <= fin) : null
  } catch (e) {
    console.error('[messagerie] absences non lues :', e)
    return null
  }
}

interface JourLu { jour: string; evenements: readonly EvenementEcran[] | null; absent: boolean }

async function lireLeJour(ficheId: string, jour: string): Promise<JourLu> {
  const [agenda, absent] = await Promise.all([lireAgenda(jour, jour), absentEnBase(ficheId, jour)])
  return { jour, evenements: agenda.ok && absent !== null ? agenda.valeur.evenements ?? [] : null, absent: absent === true }
}

/** Place dans l'agenda le jour demandé par un ordre qui attend une réponse. `ficheId` : fiche dont l'agenda se lit, vide sinon. */
export function useCreneaux(ordre: Ordre | undefined, ordres: readonly Ordre[], ficheId: string, { reservations, lectureReservations, isDateAbsent }: Readonly<EntreeAgenda>): Creneaux {
  const jour = ficheId && ordre?.etape === 'en_attente' ? ordre.date : ''
  const [lu, setLu] = useState<JourLu>()
  useEffect(() => {
    if (!jour) return
    let quitte = false
    void lireLeJour(ficheId, jour).then((reponse) => { if (!quitte) setLu(reponse) })
    return () => { quitte = true }
  }, [ficheId, jour])

  const evenements = lu?.jour === jour ? lu.evenements : undefined
  if (!ordre || !jour || !evenements || lectureReservations !== 'faite') {
    const enLecture = jour !== '' && evenements !== null && (evenements === undefined || lectureReservations === 'en cours')
    return { heures: [], occupations: null, absent: false, enLecture }
  }
  const absent = lu?.absent === true || isDateAbsent(dateDeCle(jour)).absent
  const occupations = [...reservationsDuJour(jour, reservations, ordres, ordre), ...evenementsDuJour(jour, evenements)]
  return { heures: absent ? [] : heuresLibres(jour, occupations, DUREE_DE_DEPART.minutes, new Date()), occupations, absent, enLecture: false }
}

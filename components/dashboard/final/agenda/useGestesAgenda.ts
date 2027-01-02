'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { dateDeCle } from '@/lib/agenda/dates'
import { messageAgenda, type EvenementAEnvoyer, type ResultatAgenda } from '@/lib/btp/agenda-client'
import type { AgendaEcran, StatutEvenement } from '@/lib/btp/agenda-regles'
import { apostropheDroite, INSECABLE, jourMoisAnnee } from '../commun/formats'
import { titreDeLAbsence } from './bulles'
import type { SaisieAgenda } from './FenetreAgenda'
import type { DonneesAgenda, EntreeAgendaFinal, SaisieAbsence } from './useDonneesAgenda'

const REUSSITES = {
  cree: { pt: 'Marcação criada', fr: 'Rendez-vous créé' },
  modifie: { pt: 'Marcação guardada', fr: 'Rendez-vous enregistré' },
  supprime: { pt: 'Marcação eliminada', fr: 'Rendez-vous supprimé' },
  prevu: { pt: 'Marcação de novo prevista', fr: 'Rendez-vous remis à prévu' },
  fait: { pt: 'Marcação terminada', fr: 'Rendez-vous terminé' },
  annule: { pt: 'Marcação cancelada', fr: 'Rendez-vous annulé' },
  // Demande d'un client : le statut de la réservation.
  confirmed: { pt: 'Marcação confirmada', fr: 'Rendez-vous confirmé' },
  cancelled: { pt: 'Marcação cancelada', fr: 'Rendez-vous annulé' },
  completed: { pt: 'Marcação terminada', fr: 'Rendez-vous terminé' },
  agendaCree: { pt: 'Agenda criada', fr: 'Agenda créé' },
  agendaModifie: { pt: 'Agenda guardada', fr: 'Agenda enregistré' },
  agendaRetire: { pt: 'Agenda retirada', fr: 'Agenda retiré' },
} as const

/** Ce que l'écran écrit, avec un message à chaque réussite ; un refus revient en toutes lettres, pour la fenêtre qui l'a demandé. */
export function useGestesAgenda(donnees: DonneesAgenda, { updateBookingStatus, createAbsence, newAbsence, absences }: Pick<EntreeAgendaFinal, 'updateBookingStatus' | 'createAbsence' | 'newAbsence' | 'absences'>) {
  const { isPt, setReference, absenceDe } = donnees
  const reponsesEnCours = useRef(new Set<string>())
  const noterUneAbsence = useAbsenceEnregistree(absences, isPt)
  const refusDe = <T>(resultat: ResultatAgenda<T>): string | undefined => (resultat.ok ? undefined : apostropheDroite(messageAgenda(resultat.code, isPt)))
  /** Rien si le geste a réussi ; sinon pourquoi il est refusé. */
  const suite = <T>(resultat: ResultatAgenda<T>, reussite: keyof typeof REUSSITES): string | undefined => {
    if (resultat.ok) toast.success(REUSSITES[reussite][isPt ? 'pt' : 'fr'])
    return refusDe(resultat)
  }
  /** Vrai après une réussite ; un refus se lit au-dessus de l'écran. */
  const reussit = (refus: string | undefined): boolean => {
    if (refus) toast.error(refus)
    return !refus
  }

  return {
    enregistrer: async (id: string | null, evenement: EvenementAEnvoyer) => {
      const refus = refusDe(await donnees.enregistrer(id, evenement))
      if (refus) return refus
      // Le calendrier va au jour du rendez-vous : on le voit à sa place.
      setReference(evenement.date)
      const absence = evenement.statut === 'prevu' && absenceDe(evenement.date)
      const { pt, fr } = REUSSITES[id ? 'modifie' : 'cree']
      const jourDAbsence = isPt ? `${pt} num dia de ausência` : `${fr} un jour d'absence`
      if (absence) toast.warning(`${jourDAbsence} (${titreDeLAbsence(absence, isPt)})`)
      else toast.success(isPt ? pt : fr)
      return undefined
    },
    changerStatut: async (id: string, statut: StatutEvenement) => reussit(suite(await donnees.changerStatut(id, statut), statut)),
    supprimer: async (id: string) => reussit(suite(await donnees.supprimer(id), 'supprime')),
    // L'employé d'un agenda n'a pas de champ : il est gardé tel quel.
    enregistrerAgenda: async (agenda: AgendaEcran | undefined, { nom, couleur }: SaisieAgenda) =>
      suite(await donnees.enregistrerAgenda(agenda?.id ?? null, { nom, couleur, membreId: agenda?.membreId ?? null }), agenda ? 'agendaModifie' : 'agendaCree'),
    retirerAgenda: async ({ id }: AgendaEcran) => suite(await donnees.retirerAgenda(id), 'agendaRetire'),
    creerAbsence: () => { noterUneAbsence(newAbsence); return createAbsence() },
    /** Même action que l'écran actuel. Une réponse déjà partie ne part pas deux fois. */
    changerReservation: async (id: string, statut: 'confirmed' | 'cancelled' | 'completed') => {
      if (reponsesEnCours.current.has(id)) return false
      reponsesEnCours.current.add(id)
      try {
        const enregistree = await updateBookingStatus(id, statut)
        if (enregistree) toast.success(REUSSITES[statut][isPt ? 'pt' : 'fr'])
        return enregistree
      } finally {
        reponsesEnCours.current.delete(id)
      }
    },
  }
}

/** La page ne dit que ses échecs : une absence est enregistrée quand elle apparaît dans la liste. Rend de quoi l'annoncer. */
function useAbsenceEnregistree(absences: EntreeAgendaFinal['absences'], isPt: boolean) {
  const attendue = useRef<SaisieAbsence & { connues: ReadonlySet<string> }>(undefined)
  useEffect(() => {
    const demande = attendue.current
    if (!demande || !absences.some(({ id, start_date, end_date }) => !demande.connues.has(id) && start_date === demande.start_date && end_date === demande.end_date)) return
    attendue.current = undefined
    const [debut, fin] = [demande.start_date, demande.end_date].map((jour) => jourMoisAnnee(dateDeCle(jour)))
    const annonce = isPt ? 'Datas bloqueadas:' : `Dates bloquées${INSECABLE}:`
    const suite = `${isPt ? 'a' : 'au'} ${fin}`
    toast.success([annonce, debut, debut !== fin && suite].filter(Boolean).join(' '))
  }, [absences, isPt])
  return (saisie: SaisieAbsence) => { attendue.current = { ...saisie, connues: new Set(absences.map(({ id }) => id)) } }
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import {
  EVENEMENT_AGENDA_MODIFIE, changerStatutEvenement, creerAgenda, creerEvenement, lireAgenda, modifierAgenda, modifierEvenement, retirerAgenda,
  supprimerEvenement, type EvenementAEnvoyer, type ResultatAgenda,
} from '@/lib/btp/agenda-client'
import {
  ajouterJours, elementsDuJour, grilleDuMois, joursDeLaSemaine, plageAffichee, RAPPEL_PAR_DEFAUT,
  type AgendaSaisi, type ContexteAgenda, type ElementAgenda, type EvenementEcran, type StatutEvenement, type VueAgenda,
} from '@/lib/btp/agenda-regles'
import { ecrireAgendasMasques, lireAgendasMasques } from '@/lib/btp/rappels-agenda'
import type { Booking } from '@/lib/types'

/** Calques retenus avec les agendas masqués (mêmes clés de l'appareil). */
export const CALQUE_CHANTIERS = '__chantiers'
export const CALQUE_RESERVATIONS = '__reservations'

/** Demandes d'un autre écran, posées par la page : « RDV » d'un client (Base clients), notification « nouvelle réservation ». */
export interface DemandesAgenda {
  showNewRdv?: boolean
  setShowNewRdv?: (v: boolean) => void
  newRdv?: { client_name: string; date: string; time: string; address: string; phone: string }
  showBookingDetail?: boolean
  setShowBookingDetail?: (v: boolean) => void
  selectedBooking?: Booking | null
  setSelectedBooking?: (v: Booking | null) => void
}

interface EntreeAgenda {
  /** Fiche de la société : clé des agendas masqués sur cet appareil. */
  ficheId: string
  reservations: Booking[]
  isPt: boolean
  demandes: DemandesAgenda
  /** Jours lus après aujourd'hui, en plus de la période affichée (rappels à venir) ; aucun par défaut. */
  joursSuivants?: number
}

export function evenementVide(date: string, heure: string | null, agendaId: string | null): EvenementAEnvoyer {
  return {
    agendaId, type: 'rdv_physique', titre: '', date, journeeEntiere: false,
    heureDebut: heure ?? '09:00', heureFin: null, interlocuteur: null, telephone: null, adresse: null,
    chantierId: null, notes: null, rappelMinutes: RAPPEL_PAR_DEFAUT.rdv_physique, statut: 'prevu',
  }
}

/** Un rendez-vous tel que le formulaire le modifie, sans son identifiant. */
export function versEnvoi({ id: _id, ...e }: EvenementEcran): EvenementAEnvoyer {
  return e
}

export const elementDeReservation = (reservation: Booking): ElementAgenda =>
  ({ genre: 'reservation', cle: `r:${reservation.id}`, heure: reservation.booking_time?.slice(0, 5) ?? null, reservation })

/** Lecture de l'agenda : la période affichée, et le jour même pour ses compteurs, relus ensemble. */
function useLectureAgenda(vue: VueAgenda, reference: string, aujourdhui: string, joursSuivants: number) {
  const { du, au } = plageAffichee(vue, reference)
  const [contexte, setContexte] = useState<ContexteAgenda | null>(null)
  const [plageLue, setPlageLue] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let actif = true
    void lireAgenda(du, au).then(r => {
      if (!actif) return
      if (r.ok) { setContexte(r.valeur); setPlageLue(`${du} ${au}`); setErreur(null) } else setErreur(r.code)
    })
    return () => { actif = false }
  }, [du, au, version])

  // Le jour même, lu à part : le compteur « Aujourd'hui » reste juste quand une autre période est affichée.
  const [contexteDuJour, setContexteDuJour] = useState<ContexteAgenda | null>(null)
  const [erreurDuJour, setErreurDuJour] = useState<string | null>(null)
  useEffect(() => {
    let actif = true
    void lireAgenda(aujourdhui, ajouterJours(aujourdhui, joursSuivants)).then(r => {
      if (!actif) return
      if (r.ok) { setContexteDuJour(r.valeur); setErreurDuJour(null) } else setErreurDuJour(r.code)
    })
    return () => { actif = false }
  }, [aujourdhui, joursSuivants, version])

  const recharger = useCallback(() => setVersion(v => v + 1), [])
  /** Faux : ce qui s'affiche est encore la période d'avant. */
  const periodeLue = plageLue === `${du} ${au}`
  return { contexte, periodeLue, erreur, contexteDuJour, erreurDuJour, recharger }
}

function joursDeLaVue(vue: VueAgenda, reference: string): string[] {
  if (vue === 'month') return grilleDuMois(reference)
  return vue === 'week' ? joursDeLaSemaine(reference) : [reference]
}

/**
 * Agenda de la société BTP, partagé par l'écran actuel et celui du design final : période affichée, agendas cochés sur cet
 * appareil, ce qui figure chaque jour, et les gestes. Un geste rend sa réussite ou le code du refus (`messageAgenda`) ;
 * après une réussite, l'agenda est relu. Dates locales « AAAA-MM-JJ », jamais d'heure universelle.
 */
export function useAgendaBtp({ ficheId, reservations, isPt, demandes, joursSuivants = 0 }: EntreeAgenda) {
  const aujourdhui = cleDate(new Date())
  const [vue, setVue] = useState<VueAgenda>('week')
  const [reference, setReference] = useState(aujourdhui)
  const [masques, setMasques] = useState<Set<string>>(() => lireAgendasMasques(ficheId))
  const [enCours, setEnCours] = useState(false)
  const { contexte, periodeLue, erreur, contexteDuJour, erreurDuJour, recharger } = useLectureAgenda(vue, reference, aujourdhui, joursSuivants)

  const agendas = useMemo(() => contexte?.agendas ?? [], [contexte])
  const evenements = useMemo(() => contexte?.evenements ?? [], [contexte])
  const chantiers = useMemo(() => contexte?.chantiers ?? [], [contexte])
  const ecriture = !!contexte?.disponible && !!contexte?.ecriture

  const elementsPar = useMemo(() => new Map(joursDeLaVue(vue, reference).map(jour => [jour, elementsDuJour(jour, {
    evenements, agendas, agendasMasques: masques, reservations, chantiers,
    avecChantiers: !masques.has(CALQUE_CHANTIERS), avecReservations: !masques.has(CALQUE_RESERVATIONS), avecAnnules: true,
  })])), [vue, reference, evenements, agendas, masques, reservations, chantiers])
  const elementsDe = (jour: string): ElementAgenda[] => elementsPar.get(jour) ?? []
  const duJour = elementsDuJour(aujourdhui, {
    evenements: contexteDuJour?.evenements ?? [], agendas: contexteDuJour?.agendas ?? agendas, agendasMasques: masques, reservations, chantiers,
  })

  const basculer = (id: string) => {
    setMasques(prev => {
      const suivant = new Set(prev)
      if (suivant.has(id)) suivant.delete(id)
      else suivant.add(id)
      ecrireAgendasMasques(ficheId, suivant)
      window.dispatchEvent(new Event(EVENEMENT_AGENDA_MODIFIE))
      return suivant
    })
  }

  /** Envoie, puis relit l'agenda si le serveur a accepté. */
  const envoyer = async <T>(geste: () => Promise<ResultatAgenda<T>>): Promise<ResultatAgenda<T>> => {
    setEnCours(true)
    const resultat = await geste()
    setEnCours(false)
    if (resultat.ok) recharger()
    return resultat
  }

  // Rangé d'office dans le premier agenda affiché.
  const premierAgenda = (agendas.find(a => !masques.has(a.id)) ?? agendas[0])?.id ?? null
  const nouveau = (date: string, heure: string | null) => evenementVide(date, heure, premierAgenda)

  return {
    aujourdhui, vue, setVue, reference, setReference,
    contexte, periodeLue, erreur, contexteDuJour, erreurDuJour, recharger,
    agendas, evenements, chantiers, ecriture, enCours,
    masques, basculer, elementsDe, duJour, nouveau,
    enregistrer: (id: string | null, e: EvenementAEnvoyer) => envoyer(() => (id ? modifierEvenement(id, e) : creerEvenement(e, isPt))),
    changerStatut: (id: string, statut: StatutEvenement) => envoyer(() => changerStatutEvenement(id, statut)),
    supprimer: (id: string) => envoyer(() => supprimerEvenement(id)),
    enregistrerAgenda: (id: string | null, a: AgendaSaisi) => envoyer(() => (id ? modifierAgenda(id, a) : creerAgenda(a))),
    retirerAgenda: (id: string) => envoyer(() => retirerAgenda(id)),
    ...demandesDeLaPage(demandes, ecriture, aujourdhui, nouveau),
  }
}

/** Demandes d'un autre écran, déduites des propriétés ; closes quand leur fenêtre ou leur bulle se ferme. */
function demandesDeLaPage(d: DemandesAgenda, ecriture: boolean, aujourdhui: string, nouveau: (date: string, heure: string | null) => EvenementAEnvoyer) {
  const { showNewRdv, setShowNewRdv, newRdv, showBookingDetail, setShowBookingDetail, selectedBooking, setSelectedBooking } = d
  const rendezVousDemande: EvenementAEnvoyer | null = showNewRdv && ecriture && newRdv ? {
    ...nouveau(newRdv.date || aujourdhui, newRdv.time || null),
    interlocuteur: newRdv.client_name || null, telephone: newRdv.phone || null, adresse: newRdv.address || null,
  } : null
  return {
    rendezVousDemande,
    clore: () => { if (showNewRdv) setShowNewRdv?.(false) },
    reservationDemandee: showBookingDetail && selectedBooking ? elementDeReservation(selectedBooking) : null,
    cloreReservation: () => {
      if (!showBookingDetail) return
      setShowBookingDetail?.(false)
      setSelectedBooking?.(null)
    },
  }
}

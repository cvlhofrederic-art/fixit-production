'use client'

import { useMemo } from 'react'
import { useAgendaBtp, type DemandesAgenda } from '@/hooks/dashboard/useAgendaBtp'
import { useLectureDeLEcran, type EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import type { AbsenceAffichee } from '@/lib/absences-artisan'
import { dateDeCle } from '@/lib/agenda/dates'
import type { ElementAgenda, JalonChantier } from '@/lib/btp/agenda-regles'
import type { FacturePainel } from '@/lib/btp/painel'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { tousLesRappels, type RappelAgenda } from '@/lib/btp/rappels-agenda'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import type { Booking } from '@/lib/types'
import { decrireChantier, type Chantier } from '../commun/chantier'
import type { EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, type Manque } from '../commun/manque'
import { usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObrasDecrites } from '../commun/useObrasDecrites'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { datePlausible, decrireRendezVous, deLaReservation, jourDecrit, type ElementRendezVous, type RendezVous } from './lignes'

/** Saisie de la fenêtre « Ajouter une absence », tenue par la page. */
export interface SaisieAbsence {
  start_date: string
  end_date: string
  reason: string
  label: string
}

export interface EntreeAgendaFinal extends EntreeEcran, Pick<EntreeFacturation, 'documents'>, DemandesAgenda {
  /** Réservations des clients ; vide pour un compte invité, qui n'en lit pas. */
  bookings: Booking[]
  lectureReservations: EtatLecture
  relireReservations: () => void
  /** Heures d'ouverture de la société : la grille les montre toutes. */
  getCalendarHours: () => string[]
  absences: readonly AbsenceAffichee[]
  isDateAbsent: (date: Date) => { absent: boolean; reason: string; label: string; source: string; id: string }
  /** Dit lui-même son échec. */
  deleteAbsence: (id: string) => Promise<void>
  showAbsenceModal: boolean
  setShowAbsenceModal: (ouverte: boolean) => void
  newAbsence: SaisieAbsence
  setNewAbsence: (saisie: SaisieAbsence) => void
  /** Ferme la fenêtre une fois l'absence enregistrée ; sinon dit pourquoi et la laisse ouverte. */
  createAbsence: () => Promise<void>
  /** Vrai une fois enregistré ; un refus est déjà dit à l'écran. */
  updateBookingStatus: (id: string, statut: string) => Promise<boolean>
  openDashMessages: (reservation: Booking) => void
  transformBookingToDevis: (reservation: Booking) => void
}

/** Rappels montrés : sept jours, celui d'aujourd'hui compris. On lit aussi les rendez-vous du huitième : ils sonnent dès la veille. */
const JOURS_DE_RAPPELS = 7

/** Absence d'un jour, avec sa période quand elle est connue. */
export interface AbsenceDuJour {
  id: string
  /** Motif enregistré ; vide pour un chantier accepté, que `description` nomme. */
  motif: string
  description: string
  debut: string
  fin: string
}

const plausible = (cle: string | null): string => (datePlausible(cle) ? cle : '')

/** Ce que l'agenda sait d'un chantier, dans la forme attendue par `decrireChantier`. */
const obraDuJalon = ({ chantierId, titre, client, adresse, dateDebut, dateFin, statut, codePostal, joursTravail }: JalonChantier) => ({
  id: chantierId, titre, client: client ?? '', adresse: adresse ?? '', dateDebut: plausible(dateDebut), dateFin: plausible(dateFin),
  statut: statut ?? '', codePostal: codePostal ?? '', joursTravail, budget: '', equipe: '',
})

/** Chantiers de l'agenda, complétés de ce que l'écran Chantiers en sait (numéro, chef, équipe, téléphone). */
function useChantiers({ artisan, droits, documents }: Pick<EntreeAgendaFinal, 'artisan' | 'droits' | 'documents'>, jalons: readonly JalonChantier[], isPt: boolean) {
  const lues = useObrasDecrites({ artisan, droits, documents: documents as FacturePainel[] })
  const { chantiers: connus, numeros, aujourdhui, toutesLesObras, enLecture } = lues
  const paysSociete = paysDeLaSociete(artisan, isPt)
  const chantiers = useMemo(() => new Map(jalons.map((jalon): [string, Chantier] => [
    jalon.chantierId, connus.get(jalon.chantierId) ?? decrireChantier(obraDuJalon(jalon), { aujourdhui, paysSociete, numeros }),
  ])), [jalons, connus, numeros, aujourdhui, paysSociete])
  return { chantiers, coupes: toutesLesObras === 'incomplète', enLecture }
}

const parFin = (a: Chantier, b: Chantier): number => (a.fin?.getTime() ?? 0) - (b.fin?.getTime() ?? 0)
/** Chantiers en cours ou en attente dont la fin est prévue, le plus en retard d'abord. */
const finsPrevues = (chantiers: Iterable<Chantier>): Chantier[] => [...chantiers].filter(({ actif, fin }) => actif && fin).sort(parFin)

function rappelsAVenir(contexte: Pick<Parameters<typeof tousLesRappels>[0], 'evenements' | 'agendas' | 'chantiers'>, agendasMasques: ReadonlySet<string>, aujourdhui: string): RappelAgenda[] {
  const debut = dateDeCle(aujourdhui)
  const fin = dateDeCle(aujourdhui)
  fin.setDate(fin.getDate() + JOURS_DE_RAPPELS)
  return tousLesRappels({ ...contexte, agendasMasques }).filter(({ a }) => a >= debut && a < fin).sort((x, y) => x.a.getTime() - y.a.getTime())
}

const parDate = (a: RendezVous, b: RendezVous): number => `${a.date} ${a.heure ?? ''}`.localeCompare(`${b.date} ${b.heure ?? ''}`)

/** Tout ce que montre l'écran Agenda : la période affichée, les prochains jours, les réservations, les chantiers et les absences. */
export function useDonneesAgenda(entree: EntreeAgendaFinal) {
  const isPt = useLocale() === 'pt'
  const { artisan, droits, bookings, lectureReservations, relireReservations, isDateAbsent, absences, getCalendarHours } = entree
  const agenda = useAgendaBtp({ ficheId: artisan.id, reservations: bookings, isPt, demandes: entree, joursSuivants: JOURS_DE_RAPPELS })
  const { contexte, contexteDuJour, erreur, erreurDuJour, aujourdhui, masques, agendas } = agenda
  const { chantiers, coupes, enLecture } = useChantiers(entree, agenda.chantiers, isPt)

  const lecture = useLectureDeLEcran(lectureReservations, relireReservations)
  const enAttente: RendezVous[] | Manque = donneeOuManque(
    !estSousCompteSociete(artisan), lecture === 'faite',
    bookings.filter(({ status }) => status === 'pending').map((reservation) => deLaReservation(reservation, isPt)).sort(parDate),
  )
  const fins: Chantier[] | Manque = donneeOuManque(droits.modifie('chantiers'), contexte !== null, finsPrevues(chantiers.values()))
  const rappels: RappelAgenda[] | Manque = donneeOuManque(true, contexteDuJour !== null, contexteDuJour ? rappelsAVenir(contexteDuJour, masques, aujourdhui) : [])
  // Des réservations pas encore lues manqueraient au total du jour ; celles qu'un compte ne lit jamais n'en font pas partie pour lui.
  const duJour: ElementAgenda[] | Manque = donneeOuManque(true, contexteDuJour !== null && enAttente !== 'non lue', agenda.duJour)

  /** Rendez-vous d'une bulle ou d'une fenêtre ouverte, relu à chaque changement ; absent s'il a été supprimé. */
  const rendezVousDe = (cle: string): RendezVous | undefined => {
    const id = cle.slice(2)
    if (cle.startsWith('r:')) {
      const reservation = bookings.find((une) => une.id === id)
      return reservation && deLaReservation(reservation, isPt)
    }
    const evenement = [...agenda.evenements, ...contexteDuJour?.evenements ?? []].find((un) => un.id === id)
    const element: ElementRendezVous | undefined = evenement && { genre: 'evenement', cle, heure: evenement.heureDebut, evenement, agenda: agendas.find((un) => un.id === evenement.agendaId) ?? null }
    return element && decrireRendezVous(element, isPt)
  }

  const absenceDe = (jour: string): AbsenceDuJour | undefined => {
    const { absent, id, reason, label, source } = isDateAbsent(dateDeCle(jour))
    if (!absent) return undefined
    const periode = absences.find((une) => une.id === id)
    // Un devis accepté bloque les jours de son chantier : son libellé dit tout.
    return { id, motif: source === 'devis' ? '' : reason, description: label, debut: periode?.start_date ?? jour, fin: periode?.end_date ?? jour }
  }

  const patienceEpuisee = usePatienceEpuisee()
  const pret = useUneFoisVrai(patienceEpuisee || ((contexte !== null || erreur !== null) && (contexteDuJour !== null || erreurDuJour !== null) && lecture !== 'en cours' && !enLecture))
  // Une base pas encore mise à jour ferme les rendez-vous, pas les absences ni les réservations.
  const modifiable = droits.modifie('calendar') && (contexte === null || !contexte.disponible || contexte.ecriture)
  return {
    ...agenda, isPt, pret, modifiable,
    /** Réservation d'origine, pour les gestes de la page. */
    reservationDe: (id: string) => bookings.find((une) => une.id === id),
    invite: enAttente === 'ferme', enAttente, fins, finsCoupees: coupes, rappels, duJour,
    chantierDe: (id: string | null | undefined): Chantier | undefined => (id ? chantiers.get(id) : undefined),
    voitLesChantiers: fins !== 'ferme',
    rendezVousDe, absenceDe, jourDe: (jour: string) => jourDecrit(agenda.elementsDe(jour), isPt), ouverture: getCalendarHours(),
  }
}

export type DonneesAgenda = ReturnType<typeof useDonneesAgenda>

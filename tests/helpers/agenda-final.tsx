/**
 * Écran Agenda du design final monté avec sa vraie logique, pour ses essais. Rien n'est réel : rendez-vous, réservations
 * et chantiers sont fictifs, mercredi 2 décembre 2026 à 10 h. La page est simulée avec ses états (absences, réservations).
 */
import { StrictMode, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import AgendaFinal from '@/components/dashboard/final/agenda/AgendaFinal'
import type { JalonChantier } from '@/lib/btp/agenda-regles'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Booking } from '@/lib/types'
import { compteCourant, preparer as preparerLesChantiers, type Langue } from './chantiers-finaux'
import { propre, toutOuvrir } from './ecran-final'
import { etat, evenement } from './serveur-agenda'

export type Props = Parameters<typeof AgendaFinal>[0]

export const BUREAU = { id: 'a-1', nom: 'Bureau', couleur: '#2563EB', membreId: 'm-1', position: 0 }
export const TERRAIN = { id: 'a-2', nom: 'Terrain', couleur: '#16A34A', membreId: null, position: 1 }

export const VISITE = evenement('visite', {
  agendaId: 'a-2', type: 'rdv_physique', titre: 'Visite', heureDebut: '10:00', heureFin: '11:15', interlocuteur: 'Mme Exemple', telephone: '910 000 001', adresse: '1 rue du Test',
  chantierId: 'c-villa', notes: 'Portail bleu', rappelMinutes: 60,
})
export const APPEL = evenement('appel', { type: 'rdv_telephone', titre: 'Relance', heureDebut: '10:30', heureFin: null, interlocuteur: 'M. Test', telephone: '910 000 002', rappelMinutes: 15 })
export const SALON = evenement('salon', { type: 'autre', titre: 'Salon', date: '2026-12-04', journeeEntiere: true, heureDebut: null, heureFin: null, statut: 'fait' })

const jalon = (chantierId: string, plus: Partial<JalonChantier>): JalonChantier => ({ chantierId, titre: 'Chantier', client: null, adresse: null, dateDebut: null, dateFin: null, statut: 'En cours', ...plus })
export const CHANTIERS = [
  jalon('c-villa', { titre: 'Terraço · Casa Lilás, Porto', client: 'Cliente Alfa', adresse: 'Rua do Ensaio 1', dateDebut: '2026-11-30', dateFin: '2026-12-04' }),
  jalon('c-garage', { titre: 'Garagem', client: 'Cliente Beta', dateDebut: '2026-11-23', dateFin: '2026-11-27' }),
  jalon('c-toit', { titre: 'Telhado', client: 'Cliente Alfa', dateDebut: '2026-10-05', dateFin: '2026-10-16', statut: 'Terminé' }),
]

export const reservation = (id: string, plus: Record<string, unknown> = {}): Booking => ({
  id, artisan_id: 'f', status: 'pending', booking_date: '2026-12-03', booking_time: '15:00:00', duration_minutes: 60, notes: 'Client: Jean Essai | Tel: 910 000 003 | Sonner deux fois', address: '2 rue du Test',
  services: { name: 'Devis sur place' }, ...plus,
}) as unknown as Booking

/** Avant chaque essai : tout répond, rien n'est écrit. */
export function preparer(): void {
  preparerLesChantiers()
  Object.assign(etat, {
    disponible: true, ecriture: true, agendas: [BUREAU, TERRAIN], evenements: [VISITE, APPEL, SALON], chantiers: CHANTIERS, panne: () => null, refus: null, attente: null, lectures: [], gestes: [],
  })
}

const PRESENT = { absent: false, reason: '', label: '', source: '', id: '' }

/** Rendu par `createAbsence` ou `deleteAbsence` : le serveur a refusé, la page l'a dit. */
export const REFUS = 'refus'

/** La page du tableau de bord, réduite à ce que l'écran lui demande. */
function Page({ props }: Readonly<{ props: Props }>) {
  const [absence, setAbsence] = useState(props.newAbsence)
  const [ouverte, setOuverte] = useState(false)
  const [reservations, setReservations] = useState(props.bookings)
  const [nouveau, setNouveau] = useState(props.showNewRdv ?? false)
  const [detail, setDetail] = useState(props.showBookingDetail ?? false)
  const [absences, setAbsences] = useState(props.absences)
  // Comme la page : une fois enregistrée, l'absence entre dans la liste et la fenêtre se ferme.
  const enregistrerAbsence = async () => {
    if (REFUS === await props.createAbsence() as unknown) return
    const { start_date, end_date, reason, label } = absence
    setAbsences((liste) => [...liste, { id: `absence-${liste.length}`, artisan_id: 'f', start_date, end_date, reason, label, source: 'manual' } as unknown as Props['absences'][number]])
    setOuverte(false)
    setAbsence({ start_date: '', end_date: '', reason: 'Vacances', label: '' })
  }
  return (
    <AgendaFinal
      {...props} bookings={reservations} newAbsence={absence} setNewAbsence={(saisie) => { props.setNewAbsence(saisie); setAbsence(saisie) }} showAbsenceModal={ouverte} setShowAbsenceModal={setOuverte}
      absences={absences} createAbsence={enregistrerAbsence}
      deleteAbsence={async (id) => { if (REFUS !== await props.deleteAbsence(id) as unknown) setAbsences((liste) => liste.filter((une) => une.id !== id)) }} showNewRdv={nouveau} setShowNewRdv={setNouveau} showBookingDetail={detail} setShowBookingDetail={setDetail}
      updateBookingStatus={async (id, statut) => {
        const enregistree = await props.updateBookingStatus(id, statut)
        if (enregistree) setReservations((liste) => liste.map((une) => (une.id === id ? { ...une, status: statut } as Booking : une)))
        return enregistree
      }}
    />
  )
}

export async function ouvrirAgenda(langue: Langue = 'fr', plus: Partial<Props> = {}) {
  const props: Props = {
    artisan: { ...compteCourant(), language: langue } as unknown as Props['artisan'], documents: [], droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(),
    ouvrirChantier: vi.fn(), bookings: [reservation('r-1')], lectureReservations: 'faite', relireReservations: vi.fn(), getCalendarHours: () => ['08:00', '17:00'], absences: [], isDateAbsent: () => PRESENT,
    deleteAbsence: vi.fn(), showAbsenceModal: false, setShowAbsenceModal: vi.fn(), newAbsence: { start_date: '', end_date: '', reason: langue === 'pt' ? 'Férias' : 'Vacances', label: '' }, setNewAbsence: vi.fn(),
    createAbsence: vi.fn(), updateBookingStatus: vi.fn(async () => true), openDashMessages: vi.fn(), transformBookingToDevis: vi.fn(), ...plus,
  }
  const rendu = render(<StrictMode><LanguageProvider initialLocale={langue}><div className="v5-ct"><Page props={props} /></div></LanguageProvider></StrictMode>)
  await waitFor(() => expect(rendu.container.querySelector('.ag-card, .am-vazio')).not.toBeNull(), { timeout: 15_000 })
  await act(async () => undefined)
  return { ...rendu, props }
}

/** Compte invité : il travaille dans la fiche de la société, dont il ne lit pas les réservations. */
export const INVITE = { id: 'fiche-invite', user_id: 'invite', fiche_societe_id: 'fiche-societe' }

export const cliquer = async (element: Element) => { await act(async () => { fireEvent.click(element) }) }
export const fenetre = () => within(screen.getByRole('dialog'))
export const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
/** Remplit un champ de la fenêtre ouverte. */
export const remplir = async (libelle: string | RegExp, valeur: string) => { await act(async () => { fireEvent.change(fenetre().getByLabelText(libelle), { target: { value: valeur } }) }) }
export const valeurDe = (libelle: string | RegExp): string => (fenetre().getByLabelText(libelle) as HTMLInputElement).value
export const lignesDe = (racine: ParentNode, selecteur: string): (string | undefined)[] => [...racine.querySelectorAll(selecteur)].map((e) => propre(e.textContent))
/** Les rendez-vous de la grille des heures, colonne par colonne. */
export const colonnes = (racine: ParentNode) => [...racine.querySelectorAll('.agg-col')].map((colonne) => lignesDe(colonne, '.ag-ev'))

/**
 * Écran Agenda de la société BTP (29/11/2026) : case du jour en vue Mois (heure et nom en petit), bulle d'info au clic,
 * agendas affichés ou masqués, chronogramme des fins de chantier, création d'un rendez-vous téléphonique.
 * Fuseau Europe/Paris ; aujourd'hui = 16/12/2026. Lecture et écriture de /api/btp/agenda simulées. Données fictives.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ContexteAgenda } from '@/lib/btp/agenda-regles'

const TZ_INITIAL = process.env.TZ
process.env.TZ = 'Europe/Paris'
afterAll(() => { process.env.TZ = TZ_INITIAL })

const simul = vi.hoisted(() => ({
  lireAgenda: vi.fn(),
  creerEvenement: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => 'fr' }))
vi.mock('@/lib/app-mobile', () => ({ estAppMobile: () => false }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/btp/agenda-client', async (original) => ({
  ...(await original<typeof import('@/lib/btp/agenda-client')>()),
  lireAgenda: simul.lireAgenda,
  creerEvenement: simul.creerEvenement,
}))

import AgendaBtpSection, { type AgendaBtpSectionProps } from '@/components/dashboard/btp/agenda/AgendaBtpSection'

const CONTEXTE: ContexteAgenda = {
  disponible: true,
  ecriture: true,
  agendas: [
    { id: 'a1', nom: 'Agenda du gérant', couleur: '#2563EB', membreId: null, position: 0 },
    { id: 'a2', nom: 'Commercial', couleur: '#16A34A', membreId: null, position: 1 },
  ],
  evenements: [
    { id: 'e1', agendaId: 'a1', type: 'rdv_telephone', titre: 'Devis cuisine', date: '2026-12-16', journeeEntiere: false, heureDebut: '09:30', heureFin: '09:45',
      interlocuteur: 'M. Dupont', telephone: '06 00 00 00 00', adresse: null, chantierId: null, notes: 'Rappeler pour le carrelage', rappelMinutes: 10, statut: 'prevu' },
    { id: 'e2', agendaId: 'a2', type: 'rdv_physique', titre: 'Métré', date: '2026-12-16', journeeEntiere: false, heureDebut: '14:00', heureFin: null,
      interlocuteur: 'Mme Martin', telephone: null, adresse: '2 rue Exemple', chantierId: 'c1', notes: null, rappelMinutes: 60, statut: 'prevu' },
  ],
  chantiers: [
    { chantierId: 'c1', titre: 'Moradia Exemplo', client: 'Client Exemple', adresse: '1 rue Exemple', dateDebut: '2026-12-01', dateFin: '2026-12-21', statut: 'En cours' },
    { chantierId: 'c2', titre: 'Garagem', client: null, adresse: null, dateDebut: '2026-11-01', dateFin: '2026-12-10', statut: 'En cours' },
  ],
}

const props = (): AgendaBtpSectionProps => ({
  artisan: { id: 'fiche-1' } as never,
  bookings: [], pendingBookings: [], getCalendarHours: () => ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00'],
  availability: [1, 2, 3, 4, 5].map(day_of_week => ({ day_of_week, is_available: true })),
  isDateAbsent: () => ({ absent: false, reason: '', label: '', source: '', id: '' }), deleteAbsence: vi.fn(),
  showAbsenceModal: false, setShowAbsenceModal: vi.fn(), newAbsence: { start_date: '', end_date: '', reason: '', label: '' }, setNewAbsence: vi.fn(), createAbsence: vi.fn(),
  updateBookingStatus: vi.fn(), openDashMessages: vi.fn(), transformBookingToDevis: vi.fn(), onNavigate: vi.fn(),
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 8, 0))
  localStorage.clear()
  simul.lireAgenda.mockReset().mockResolvedValue({ ok: true, valeur: CONTEXTE })
  simul.creerEvenement.mockReset().mockResolvedValue({ ok: true, valeur: CONTEXTE.evenements[0] })
})
afterEach(() => { vi.useRealTimers() })

const passerEnMois = async () => {
  render(<AgendaBtpSection {...props()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Mois' }))
  await waitFor(() => expect(simul.lireAgenda).toHaveBeenLastCalledWith('2026-11-30', '2027-01-10'))
}

describe('agenda de la société BTP', () => {
  it('montre dans la case du 16 l’heure et le nom en petit, et ouvre la bulle d’info au clic', async () => {
    await passerEnMois()
    const appel = await screen.findByRole('button', { name: /^09:30 📞 M\. Dupont \(Rendez-vous téléphonique\)$/ })
    expect(within(appel).getByText('09:30')).toBeTruthy()
    expect(within(appel).getByText('M. Dupont')).toBeTruthy()

    fireEvent.click(appel)
    const bulle = screen.getByRole('dialog', { name: 'Rendez-vous téléphonique : Devis cuisine' })
    expect(within(bulle).getByText('Agenda du gérant')).toBeTruthy()
    expect(within(bulle).getByText('06 00 00 00 00').closest('a')?.getAttribute('href')).toBe('tel:0600000000')
    expect(within(bulle).getByText('Rappeler pour le carrelage')).toBeTruthy()
    expect(within(bulle).getByText('10 min avant')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('distingue sur la même journée le rendez-vous sur place et la fin de chantier, avec leur bulle', async () => {
    await passerEnMois()
    fireEvent.click(await screen.findByRole('button', { name: /^14:00 📍 Mme Martin \(Rendez-vous sur place\)$/ }))
    const bulle = screen.getByRole('dialog', { name: 'Rendez-vous sur place : Métré' })
    expect(within(bulle).getByText('2 rue Exemple')).toBeTruthy()
    expect(within(bulle).getByText(/Moradia Exemplo/)).toBeTruthy()
    fireEvent.click(within(bulle).getByRole('button', { name: 'Fermer' }))

    fireEvent.click(screen.getAllByRole('button', { name: /🏁 Moradia Exemplo/ })[0])
    expect(screen.getByRole('dialog', { name: 'Fin du chantier : Moradia Exemplo' })).toBeTruthy()
  })

  it('masque un agenda décoché et le retient sur l’appareil', async () => {
    await passerEnMois()
    await screen.findByRole('button', { name: /M\. Dupont/ })
    fireEvent.click(screen.getByRole('checkbox', { name: /Agenda du gérant/ }))
    expect(screen.queryByRole('button', { name: /M\. Dupont/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Mme Martin/ })).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('vitfix_btp_agendas_masques_fiche-1') || '[]')).toEqual(['a1'])
  })

  it('classe les fins de chantier : retard d’abord, puis la plus proche', async () => {
    render(<AgendaBtpSection {...props()} />)
    await screen.findByText('Chronogramme des fins de chantier')
    // Fin le jeudi 10/12, aujourd'hui mercredi 16/12 : 4 jours de travail perdus (règle d'Obras, 30/11/2026).
    expect(await screen.findByText(/En retard de 4 jours ouvrés/)).toBeTruthy()
    expect(screen.getByText(/Encore 5 jours/)).toBeTruthy()
    expect(screen.getByText('Chantiers en retard').parentElement?.textContent).toContain('1')
  })

  it('crée un rendez-vous téléphonique : numéro à appeler, pas de lieu, rappel 10 min proposé', async () => {
    render(<AgendaBtpSection {...props()} />)
    await waitFor(() => expect(simul.lireAgenda).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: '+ Nouvel événement' }))
    fireEvent.click(screen.getByRole('radio', { name: /Rendez-vous téléphonique/ }))
    expect(screen.queryByLabelText('Lieu')).toBeNull()
    fireEvent.change(screen.getByLabelText('Titre *'), { target: { value: 'Rappeler le fournisseur' } })
    fireEvent.change(screen.getByLabelText('Numéro à appeler'), { target: { value: '0611111111' } })
    expect((screen.getByLabelText('Rappel') as HTMLSelectElement).value).toBe('10')
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(simul.creerEvenement).toHaveBeenCalledTimes(1))
    expect(simul.creerEvenement.mock.calls[0][0]).toMatchObject({
      type: 'rdv_telephone', titre: 'Rappeler le fournisseur', telephone: '0611111111', rappelMinutes: 10, date: '2026-12-16', agendaId: 'a1',
    })
  })

  it('« RDV » depuis la Base clients : « Nouvel événement » prérempli avec le client, drapeau remis à faux à la fermeture', async () => {
    const setShowNewRdv = vi.fn()
    render(<AgendaBtpSection {...props()} showNewRdv setShowNewRdv={setShowNewRdv}
      newRdv={{ client_name: 'Mme Durand', date: '', time: '', address: '', phone: '' }} />)
    const titre = await screen.findByLabelText('Titre *')
    expect((screen.getByLabelText('Avec qui') as HTMLInputElement).value).toBe('Mme Durand')
    expect(titre).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(setShowNewRdv).toHaveBeenCalledWith(false)
  })

  it('notification « nouvelle réservation » : la bulle de la réservation s’ouvre, et se referme en remettant la page à zéro', async () => {
    const setShowBookingDetail = vi.fn()
    const setSelectedBooking = vi.fn()
    const resa = { id: 'b1', booking_date: '2026-12-16', booking_time: '10:30:00', status: 'pending', notes: 'Client: Mme Durand | Tél: 0611111111', services: { name: 'Diagnostic fuite' } }
    render(<AgendaBtpSection {...props()} showBookingDetail selectedBooking={resa as never}
      setShowBookingDetail={setShowBookingDetail} setSelectedBooking={setSelectedBooking} />)
    const bulle = screen.getByRole('dialog', { name: 'Réservation client : Diagnostic fuite' })
    expect(within(bulle).getByText('Mme Durand')).toBeTruthy()
    fireEvent.click(within(bulle).getByRole('button', { name: 'Fermer' }))
    expect(setShowBookingDetail).toHaveBeenCalledWith(false)
    expect(setSelectedBooking).toHaveBeenCalledWith(null)
  })
})

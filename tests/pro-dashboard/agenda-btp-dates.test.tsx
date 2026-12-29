/**
 * Agenda de la société BTP : dates des rendez-vous, des réservations clients et des chantiers. Règle retenue par
 * Frédéric le 18/12/2026 pour l'agenda artisan (PR #1035), appliquée ici : l'année s'affiche quand la date n'est pas de
 * l'année en cours, et le premier du mois s'écrit « 1er » en français (le portugais garde « 1 »).
 * Défauts relevés le 19/12/2026 : la bulle d'info écrivait ses dates sans l'année, la liste des réservations à valider
 * la date brute de la base (« 2027-01-04 09:00 »), le chronogramme des fins de chantier et les cases de la vue Mois
 * leurs dates sans l'année ; à la lecture d'écran, les cases vides disaient la date brute (« Nouvel événement
 * 2026-12-18 09:00 »), à côté du jour désormais lisible (relecture adverse du même jour).
 * Aujourd'hui = 18/12/2026, fuseau de la Martinique (UTC-4) : une date lue à minuit UTC puis affichée à l'heure locale y
 * tomberait la veille. Portugais d'abord : les sociétés BTP sont surtout portugaises. Données fictives.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ContexteAgenda } from '@/lib/btp/agenda-regles'

const TZ_INITIAL = process.env.TZ
process.env.TZ = 'America/Martinique'
afterAll(() => {
  if (TZ_INITIAL === undefined) delete process.env.TZ
  else process.env.TZ = TZ_INITIAL
})

const h = vi.hoisted(() => ({ locale: 'pt', lireAgenda: vi.fn() }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => h.locale }))
vi.mock('@/lib/app-mobile', () => ({ estAppMobile: () => false }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/btp/agenda-client', async (original) => ({
  ...(await original<typeof import('@/lib/btp/agenda-client')>()),
  lireAgenda: h.lireAgenda,
}))

import AgendaBtpSection, { type AgendaBtpSectionProps } from '@/components/dashboard/btp/agenda/AgendaBtpSection'

const CONTEXTE: ContexteAgenda = {
  disponible: true,
  ecriture: true,
  agendas: [{ id: 'a1', nom: 'Agenda da empresa', couleur: '#2563EB', membreId: null, position: 0 }],
  evenements: [
    { id: 'e1', agendaId: 'a1', type: 'rdv_physique', titre: 'Medição', date: '2027-01-04', journeeEntiere: false, heureDebut: '10:00', heureFin: null,
      interlocuteur: 'Sr. Silva', telephone: null, adresse: null, chantierId: null, notes: null, rappelMinutes: 60, statut: 'prevu' },
    { id: 'e2', agendaId: 'a1', type: 'reunion', titre: 'Ponto de obra', date: '2026-12-22', journeeEntiere: false, heureDebut: '15:00', heureFin: null,
      interlocuteur: 'Sra. Costa', telephone: null, adresse: null, chantierId: null, notes: null, rappelMinutes: 30, statut: 'prevu' },
  ],
  chantiers: [
    { chantierId: 'c1', titre: 'Moradia Exemplo', client: 'Cliente Exemplo', adresse: null, dateDebut: '2026-12-01', dateFin: '2027-03-01', statut: 'En cours' },
  ],
}

const RESERVATION = {
  id: 'r1', artisan_id: 'fiche-1', status: 'pending', booking_date: '2027-01-04', booking_time: '09:00:00',
  address: 'Rua Exemplo 1, Porto', services: { name: 'Diagnóstico' },
}
const RESERVATION_DEZEMBRO = { ...RESERVATION, id: 'r2', booking_date: '2026-12-22', booking_time: '15:30:00' }

const props = (extra: Partial<AgendaBtpSectionProps> = {}): AgendaBtpSectionProps => ({
  artisan: { id: 'fiche-1' } as never,
  bookings: [RESERVATION, RESERVATION_DEZEMBRO] as never, pendingBookings: [RESERVATION, RESERVATION_DEZEMBRO] as never,
  getCalendarHours: () => ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'],
  availability: [1, 2, 3, 4, 5].map(day_of_week => ({ day_of_week, is_available: true })),
  isDateAbsent: () => ({ absent: false, reason: '', label: '', source: '', id: '' }), deleteAbsence: vi.fn(),
  showAbsenceModal: false, setShowAbsenceModal: vi.fn(), newAbsence: { start_date: '', end_date: '', reason: '', label: '' }, setNewAbsence: vi.fn(), createAbsence: vi.fn(),
  updateBookingStatus: vi.fn(), openDashMessages: vi.fn(), transformBookingToDevis: vi.fn(), onNavigate: vi.fn(),
  ...extra,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))
  localStorage.clear()
  h.lireAgenda.mockReset().mockResolvedValue({ ok: true, valeur: CONTEXTE })
})
afterEach(() => { vi.useRealTimers() })

const passerEnMois = async (libelle: string) => {
  fireEvent.click(screen.getByRole('button', { name: libelle }))
  await waitFor(() => expect(h.lireAgenda).toHaveBeenLastCalledWith('2026-11-30', '2027-01-10'))
}

describe('agenda de la société BTP : l’année hors de l’année en cours, « 1er » en français', () => {
  it('réservations à valider : date lisible au lieu de la date brute de la base', async () => {
    h.locale = 'pt'
    render(<AgendaBtpSection {...props()} />)
    const liste = screen.getByText(/^Marcações de clientes por confirmar/).closest('.v5-card') as HTMLElement
    expect(within(liste).getByText('4/01/2027 09:00')).toBeTruthy()
    expect(within(liste).getByText('22/12 15:30')).toBeTruthy()
    expect(within(liste).queryByText(/2027-01-04|2026-12-22/)).toBeNull()
    await waitFor(() => expect(h.lireAgenda).toHaveBeenCalled())
    cleanup()

    h.locale = 'fr'
    render(<AgendaBtpSection {...props()} />)
    const listeFr = screen.getByText(/^Réservations clients à valider/).closest('.v5-card') as HTMLElement
    expect(within(listeFr).getByText('4 janv. 2027 09:00')).toBeTruthy()
    expect(within(listeFr).getByText('22 déc. 15:30')).toBeTruthy()
    await waitFor(() => expect(h.lireAgenda).toHaveBeenCalled())
  })

  it('bulle d’une réservation client d’une autre année : l’année s’affiche', async () => {
    const ouverte = { showBookingDetail: true, selectedBooking: RESERVATION as never, setShowBookingDetail: vi.fn(), setSelectedBooking: vi.fn() }
    h.locale = 'pt'
    render(<AgendaBtpSection {...props(ouverte)} />)
    const bulle = screen.getByRole('dialog', { name: 'Marcação de cliente : Diagnóstico' })
    expect(within(bulle).getByText('segunda-feira, 4 de janeiro de 2027 · 09:00')).toBeTruthy()
    await waitFor(() => expect(h.lireAgenda).toHaveBeenCalled())
    cleanup()

    h.locale = 'fr'
    render(<AgendaBtpSection {...props(ouverte)} />)
    const bulleFr = screen.getByRole('dialog', { name: 'Réservation client : Diagnóstico' })
    expect(within(bulleFr).getByText('lundi 4 janvier 2027 · 09:00')).toBeTruthy()
    await waitFor(() => expect(h.lireAgenda).toHaveBeenCalled())
  })

  it('bulle d’un rendez-vous : l’année seulement hors de l’année en cours', async () => {
    h.locale = 'pt'
    render(<AgendaBtpSection {...props()} />)
    await passerEnMois('Mês')
    fireEvent.click(await screen.findByRole('button', { name: /Sr\. Silva/ }))
    let bulle = screen.getByRole('dialog', { name: /: Medição$/ })
    expect(within(bulle).getByText('segunda-feira, 4 de janeiro de 2027 · 10:00')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Sra\. Costa/ }))
    bulle = screen.getByRole('dialog', { name: /: Ponto de obra$/ })
    expect(within(bulle).getByText('terça-feira, 22 de dezembro · 15:00')).toBeTruthy()
    cleanup()

    h.locale = 'fr'
    render(<AgendaBtpSection {...props()} />)
    await passerEnMois('Mois')
    fireEvent.click(await screen.findByRole('button', { name: /Sr\. Silva/ }))
    bulle = screen.getByRole('dialog', { name: /: Medição$/ })
    expect(within(bulle).getByText('lundi 4 janvier 2027 · 10:00')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Sra\. Costa/ }))
    bulle = screen.getByRole('dialog', { name: /: Ponto de obra$/ })
    expect(within(bulle).getByText('mardi 22 décembre · 15:00')).toBeTruthy()
  })

  it('chronogramme et bulle du chantier : fin prévue en 2027 avec l’année, « 1er » en français', async () => {
    h.locale = 'pt'
    render(<AgendaBtpSection {...props()} />)
    const ligne = await screen.findByText('1/12 → 1/03/2027 · Cliente Exemplo')
    fireEvent.click(ligne.closest('button') as HTMLElement)
    let bulle = screen.getByRole('dialog', { name: 'Fim da obra : Moradia Exemplo' })
    expect(within(bulle).getByText('terça-feira, 1 de dezembro')).toBeTruthy()
    expect(within(bulle).getByText('segunda-feira, 1 de março de 2027')).toBeTruthy()
    cleanup()

    h.locale = 'fr'
    render(<AgendaBtpSection {...props()} />)
    const ligneFr = await screen.findByText('1er déc. → 1er mars 2027 · Cliente Exemplo')
    fireEvent.click(ligneFr.closest('button') as HTMLElement)
    bulle = screen.getByRole('dialog', { name: 'Fin du chantier : Moradia Exemplo' })
    expect(within(bulle).getByText('mardi 1er décembre')).toBeTruthy()
    expect(within(bulle).getByText('lundi 1er mars 2027')).toBeTruthy()
  })

  it('vue Mois : chaque case dit sa date à la lecture d’écran, l’année d’un jour d’une autre année', async () => {
    h.locale = 'pt'
    render(<AgendaBtpSection {...props()} />)
    await passerEnMois('Mês')
    expect(screen.getByRole('button', { name: 'sexta-feira, 1 de janeiro de 2027' }).textContent).toBe('1')
    expect(screen.getByRole('button', { name: 'terça-feira, 22 de dezembro' }).textContent).toBe('22')
    expect(await screen.findByRole('button', { name: 'Novo evento terça-feira, 22 de dezembro' })).toBeTruthy()
    cleanup()

    h.locale = 'fr'
    render(<AgendaBtpSection {...props()} />)
    await passerEnMois('Mois')
    expect(screen.getByRole('button', { name: 'vendredi 1er janvier 2027' }).textContent).toBe('1')
    expect(screen.getByRole('button', { name: 'mardi 22 décembre' }).textContent).toBe('22')
    expect(await screen.findByRole('button', { name: 'Nouvel événement mardi 22 décembre' })).toBeTruthy()
  })

  it('case horaire vide : « Novo evento » suivi de la date lisible, pas de la date brute', async () => {
    h.locale = 'pt'
    render(<AgendaBtpSection {...props()} />)
    expect(await screen.findByRole('button', { name: 'Novo evento sexta-feira, 18 de dezembro 09:00' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Novo evento 2026-/ })).toBeNull()
    cleanup()

    h.locale = 'fr'
    render(<AgendaBtpSection {...props()} />)
    expect(await screen.findByRole('button', { name: 'Nouvel événement vendredi 18 décembre 09:00' })).toBeTruthy()
  })
})

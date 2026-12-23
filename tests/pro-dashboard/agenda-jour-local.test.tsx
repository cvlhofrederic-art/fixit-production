/**
 * Agenda du tableau de bord pro (artisan et société), défauts corrigés le 29/11/2026 :
 * 1. Cases du mois décalées d'un jour en France : useCalendar.getBookingsForDate et useAbsences.isDateAbsent lisaient le
 *    jour d'une date locale à 0 h par toISOString, qui donne la veille à l'est de Greenwich (France toute l'année,
 *    Portugal l'été). Chaque case du mois montrait les rendez-vous et l'absence du jour d'avant.
 * 2. Rendez-vous à la demi-heure invisibles en vues Jour et Semaine : la ligne de 9 h ne prenait que « 09:00 ».
 * 3. Fixy recevait les 15 réservations les plus LOINTAINES (liste triée du plus loin au plus ancien) : celles du jour
 *    manquaient dès qu'il y en avait plus de 10 à venir.
 * Puis, le 22/12/2026 : une demande sans montant (« Sur devis », 0 en base) écrivait un « 0 » isolé en vue Jour.
 * Fuseau Europe/Paris. Données fictives.
 */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'

const TZ_INITIAL = process.env.TZ
process.env.TZ = 'Europe/Paris'
afterAll(() => { process.env.TZ = TZ_INITIAL })

vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => 'fr' }))
vi.mock('@/lib/api-client', () => ({ authFetch: vi.fn(async () => Response.json({})) }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }))

import { useCalendar } from '@/hooks/dashboard/useCalendar'
import { useAbsences } from '@/hooks/dashboard/useAbsences'
import CalendarSection from '@/components/dashboard/CalendarSection'
import { reservationsPourFixy } from '@/lib/agenda/reservations-fixy'

const RESA = { id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', price_ttc: 0, notes: 'Client: Mme Exemple', services: { name: 'Diagnostic' } }

describe('jour local des cases de l’agenda', () => {
  it('la case du 16 (date locale à 0 h, comme la grille du mois) montre les rendez-vous du 16', () => {
    const { result } = renderHook(() => useCalendar([RESA, { ...RESA, id: 'b2', booking_date: '2026-12-15' }], [], 'fr-FR', k => k))
    expect(result.current.getBookingsForDate(new Date(2026, 11, 16)).map(b => b.id)).toEqual(['b1'])
    // Les dates de la semaine (minuit UTC, 1 h à Paris) donnent toujours le bon jour.
    expect(result.current.getBookingsForDate(new Date('2026-12-16')).map(b => b.id)).toEqual(['b1'])
  })

  it('la case du 16 est marquée absente pour une absence du 16 au 18, pas celle du 15', () => {
    const { result } = renderHook(() => useAbsences('fiche-1', false))
    act(() => {
      result.current.setAbsences([{ id: 'a1', artisan_id: 'fiche-1', start_date: '2026-12-16', end_date: '2026-12-18', reason: 'Conge', label: '' }] as never)
    })
    expect(result.current.isDateAbsent(new Date(2026, 11, 16)).absent).toBe(true)
    expect(result.current.isDateAbsent(new Date(2026, 11, 15)).absent).toBe(false)
  })
})

describe('rendez-vous à la demi-heure en vue Jour', () => {
  it('apparaît dans la ligne de 9 h', () => {
    const rien = vi.fn()
    render(
      <CalendarSection
        artisan={null} bookings={[RESA] as never} services={[]} pendingBookings={[]} completedBookings={[]} totalRevenue={0}
        calendarView="day" setCalendarView={rien} selectedDay="2026-12-16" setSelectedDay={rien}
        showNewRdv={false} setShowNewRdv={rien} newRdv={{ client_name: '', service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' }} setNewRdv={rien}
        showAbsenceModal={false} setShowAbsenceModal={rien} newAbsence={{ start_date: '', end_date: '', reason: '', label: '' }} setNewAbsence={rien}
        showBookingDetail={false} setShowBookingDetail={rien} selectedBooking={null} setSelectedBooking={rien}
        getCalendarTitle={() => 'mercredi 16 décembre 2026'} navigateCalendar={rien} getCalendarHours={() => ['08:00', '09:00', '10:00']}
        getBookingsForDate={() => [RESA] as never} isDateAbsent={() => ({ absent: false, reason: '', label: '', source: '', id: '' })}
        getWorkingWeekDates={() => []} getMonthDays={() => ({ days: [], firstDay: new Date(), lastDay: new Date() })}
        handleEmptyCellClick={rien} handleBookingClick={rien} createRdvManual={rien} createAbsence={rien} deleteAbsence={rien}
        updateBookingStatus={rien} transformBookingToDevis={rien} openDashMessages={rien}
        DAY_NAMES={['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam']} DAY_SHORT={['d', 'l', 'm', 'm', 'j', 'v', 's']} orgRole="artisan"
      />,
    )
    expect(screen.getByText('Mme Exemple')).toBeTruthy()
    expect(screen.queryByText('0')).toBeNull()
  })
})

describe('réservations envoyées à Fixy', () => {
  it('celles à venir d’abord, de la plus proche à la plus lointaine, les annulées après les autres', () => {
    const lointaines = Array.from({ length: 20 }, (_, i) => ({ id: `l${i}`, booking_date: `2027-0${1 + (i % 9)}-1${i % 10}`, booking_time: '10:00', status: 'confirmed' }))
    const liste = [
      ...lointaines,
      { id: 'aujourdhui', booking_date: '2026-12-16', booking_time: '14:00', status: 'confirmed' },
      { id: 'matin', booking_date: '2026-12-16', booking_time: '08:00', status: 'pending' },
      { id: 'annulee', booking_date: '2026-12-16', booking_time: '09:00', status: 'cancelled' },
      { id: 'hier', booking_date: '2026-12-15', booking_time: '09:00', status: 'completed' },
    ].sort((a, b) => b.booking_date.localeCompare(a.booking_date))
    const envoyees = reservationsPourFixy(liste, '2026-12-16')
    expect(envoyees).toHaveLength(15)
    expect(envoyees.slice(0, 2).map(r => r.id)).toEqual(['matin', 'aujourdhui'])
    expect(envoyees.some(r => r.id === 'annulee' || r.id === 'hier')).toBe(false)
    expect(reservationsPourFixy(liste.slice(-4), '2026-12-16').map(r => r.id)).toEqual(['matin', 'aujourdhui', 'annulee', 'hier'])
  })
})

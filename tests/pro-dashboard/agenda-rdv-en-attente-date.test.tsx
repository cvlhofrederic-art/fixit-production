/**
 * Agenda du tableau de bord pro, encadré « RDV en attente de validation » : la date du rendez-vous s'affichait brute,
 * au format de la base (« 2026-12-18 à 14:00 »), défaut antérieur relevé au banc du 18/12/2026. Elle suit désormais le
 * format de la fiche du rendez-vous du même écran (jour de la semaine, quantième, mois), lue en UTC pour tomber le même
 * jour quel que soit le fuseau de l'appareil : le test tourne à la Martinique (UTC-4), où une date lue à minuit UTC
 * puis affichée à l'heure locale donnerait la veille. Données fictives.
 */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ locale: 'fr' }))
const TZ_INITIAL = process.env.TZ
process.env.TZ = 'America/Martinique'
afterAll(() => { process.env.TZ = TZ_INITIAL })

vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => h.locale }))
vi.mock('@/lib/api-client', () => ({ authFetch: vi.fn(async () => Response.json({})) }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }))

import CalendarSection from '@/components/dashboard/CalendarSection'

const EN_ATTENTE = {
  id: 'p1', booking_date: '2026-12-18', booking_time: '14:00:00', status: 'pending',
  address: '1 rue Exemple, Marseille', services: { name: 'Diagnostic fuite' },
}

function monter() {
  const rien = vi.fn()
  render(
    <CalendarSection
      artisan={null} bookings={[]} services={[]} pendingBookings={[EN_ATTENTE] as never} completedBookings={[]} totalRevenue={0}
      calendarView="week" setCalendarView={rien} selectedDay="2026-12-16" setSelectedDay={rien}
      showNewRdv={false} setShowNewRdv={rien} newRdv={{ client_name: '', service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' }} setNewRdv={rien}
      showAbsenceModal={false} setShowAbsenceModal={rien} newAbsence={{ start_date: '', end_date: '', reason: '', label: '' }} setNewAbsence={rien}
      showBookingDetail={false} setShowBookingDetail={rien} selectedBooking={null} setSelectedBooking={rien}
      getCalendarTitle={() => 'semaine du 14 décembre 2026'} navigateCalendar={rien} getCalendarHours={() => ['08:00', '09:00']}
      getBookingsForDate={() => []} isDateAbsent={() => ({ absent: false, reason: '', label: '', source: '', id: '' })}
      getWorkingWeekDates={() => []} getMonthDays={() => ({ days: [], firstDay: new Date(), lastDay: new Date() })}
      handleEmptyCellClick={rien} handleBookingClick={rien} createRdvManual={rien} createAbsence={rien} deleteAbsence={rien}
      updateBookingStatus={rien} transformBookingToDevis={rien} openDashMessages={rien}
      DAY_NAMES={['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam']} DAY_SHORT={['d', 'l', 'm', 'm', 'j', 'v', 's']} orgRole="artisan"
    />,
  )
}

describe('encadré des rendez-vous en attente de validation : date lisible', () => {
  it('en français : « vendredi 18 décembre », au bon jour, sans la date brute', () => {
    h.locale = 'fr'
    monter()
    expect(screen.getByText('vendredi 18 décembre proDash.calendar.a 14:00')).toBeInTheDocument()
    expect(screen.queryByText(/2026-12-18/)).toBeNull()
    cleanup()
  })

  it('en portugais : « sexta-feira, 18 de dezembro »', () => {
    h.locale = 'pt'
    monter()
    expect(screen.getByText('sexta-feira, 18 de dezembro proDash.calendar.a 14:00')).toBeInTheDocument()
    expect(screen.queryByText(/2026-12-18/)).toBeNull()
    cleanup()
  })
})

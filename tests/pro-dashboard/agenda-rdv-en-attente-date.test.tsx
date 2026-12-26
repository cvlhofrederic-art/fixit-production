/**
 * Agenda du tableau de bord pro, encadré « RDV en attente de validation » : la date du rendez-vous s'affichait brute,
 * au format de la base (« 2026-12-18 à 14:00 »), défaut antérieur relevé au banc du 18/12/2026. Elle suit désormais le
 * format de la fiche du rendez-vous du même écran (jour de la semaine, quantième, mois), lue en UTC pour tomber le même
 * jour quel que soit le fuseau de l'appareil : le test tourne à la Martinique (UTC-4), où une date lue à minuit UTC
 * puis affichée à l'heure locale donnerait la veille. Données fictives.
 * Puis, décision de Frédéric du 18/12/2026 : l'année s'affiche quand le rendez-vous n'est pas de l'année en cours, dans
 * l'encadré comme sur la fiche du rendez-vous. Le test fige la date du jour au 18/12/2026.
 * Relecture adverse du même soir : le premier du mois s'écrit « 1er » en français, « 1 » en portugais.
 * Puis le prix du menu « Prestation » d'un nouveau rendez-vous (23/12/2026, lib/prix-client.ts) : celui que paie le client,
 * que le rendez-vous enregistre, et non plus le prix hors taxe d'un professionnel qui facture la TVA.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ locale: 'fr' }))
const TZ_INITIAL = process.env.TZ
process.env.TZ = 'America/Martinique'
afterAll(() => { process.env.TZ = TZ_INITIAL })
// Date du jour figée (le reste des minuteurs reste réel) : « l'année en cours » est 2026.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))
})
afterAll(() => { vi.useRealTimers() })

vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => h.locale }))
vi.mock('@/lib/api-client', () => ({ authFetch: vi.fn(async () => Response.json({})) }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }))

import type { ComponentProps } from 'react'
import CalendarSection from '@/components/dashboard/CalendarSection'

const EN_ATTENTE = {
  id: 'p1', booking_date: '2026-12-18', booking_time: '14:00:00', status: 'pending',
  address: '1 rue Exemple, Marseille', services: { name: 'Diagnostic fuite' },
}

function monter(enAttente: object = EN_ATTENTE, fiche: object | null = null, autres: Partial<ComponentProps<typeof CalendarSection>> = {}) {
  const rien = vi.fn()
  render(
    <CalendarSection
      artisan={null} bookings={[]} services={[]} pendingBookings={[enAttente] as never} completedBookings={[]} totalRevenue={0}
      calendarView="week" setCalendarView={rien} selectedDay="2026-12-16" setSelectedDay={rien}
      showNewRdv={false} setShowNewRdv={rien} newRdv={{ client_name: '', service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' }} setNewRdv={rien}
      showAbsenceModal={false} setShowAbsenceModal={rien} newAbsence={{ start_date: '', end_date: '', reason: '', label: '' }} setNewAbsence={rien}
      showBookingDetail={fiche !== null} setShowBookingDetail={rien} selectedBooking={fiche as never} setSelectedBooking={rien}
      getCalendarTitle={() => 'semaine du 14 décembre 2026'} navigateCalendar={rien} getCalendarHours={() => ['08:00', '09:00']}
      getBookingsForDate={() => []} isDateAbsent={() => ({ absent: false, reason: '', label: '', source: '', id: '' })}
      getWorkingWeekDates={() => []} getMonthDays={() => ({ days: [], firstDay: new Date(), lastDay: new Date() })}
      handleEmptyCellClick={rien} handleBookingClick={rien} createRdvManual={rien} createAbsence={rien} deleteAbsence={rien}
      updateBookingStatus={rien} transformBookingToDevis={rien} openDashMessages={rien}
      DAY_NAMES={['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam']} DAY_SHORT={['d', 'l', 'm', 'm', 'j', 'v', 's']} orgRole="artisan" {...autres}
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

  const JANVIER = { ...EN_ATTENTE, id: 'p2', booking_date: '2027-01-04' }

  it('rendez-vous d’une autre année : l’année s’affiche (français et portugais)', () => {
    h.locale = 'fr'
    monter(JANVIER)
    expect(screen.getByText('lundi 4 janvier 2027 proDash.calendar.a 14:00')).toBeInTheDocument()
    cleanup()
    h.locale = 'pt'
    monter(JANVIER)
    expect(screen.getByText('segunda-feira, 4 de janeiro de 2027 proDash.calendar.a 14:00')).toBeInTheDocument()
    cleanup()
  })

  it('fiche du rendez-vous : même règle, année seulement hors de l’année en cours', () => {
    h.locale = 'fr'
    monter(EN_ATTENTE, { ...JANVIER, id: 'f1', status: 'confirmed' })
    expect(screen.getByText('lundi 4 janvier 2027')).toBeInTheDocument()
    cleanup()
    monter(JANVIER, { ...EN_ATTENTE, id: 'f2', status: 'confirmed' })
    expect(screen.getByText('vendredi 18 décembre')).toBeInTheDocument()
    cleanup()
  })

  it('fiche d’une demande sans montant (« Sur devis », 0 en base) : ni ligne « Montant » ni « 0 » isolé (22/12/2026)', () => {
    h.locale = 'fr'
    monter(EN_ATTENTE, { ...EN_ATTENTE, id: 'f4', price_ttc: 80 })
    expect(screen.getByText('Montant')).toBeInTheDocument()
    const compteurs = screen.queryAllByText('0').length // chiffres clés de l'agenda à zéro
    cleanup()
    monter(EN_ATTENTE, { ...EN_ATTENTE, id: 'f5', price_ttc: 0 })
    expect(screen.queryByText('Montant')).toBeNull()
    expect(screen.queryAllByText('0')).toHaveLength(compteurs)
    cleanup()
  })

  it('fiche d’une demande venue de la fiche publique : e-mail et téléphone du client entiers (22/12/2026)', () => {
    h.locale = 'fr'
    const notes = 'Client: Marie Exemple | Tel: 06.00.00.00.00 | Email: marie.exemple@exemple.test | Portail vert'
    monter(EN_ATTENTE, { ...EN_ATTENTE, id: 'f6', notes })
    for (const texte of ['Marie Exemple', '06.00.00.00.00', 'marie.exemple@exemple.test', 'Portail vert']) expect(screen.getByText(texte)).toBeInTheDocument()
    cleanup()
  })

  it.each([
    ['société en France', 'fr', { legal_form: 'SARL', language: 'fr' }, /180 € TTC$/],
    ['société au Portugal', 'pt', { legal_form: 'Lda', language: 'pt' }, /184,50 € c\/ IVA$/],
    ['sans TVA', 'fr', { legal_form: 'EI', language: 'fr' }, /150 €$/],
  ])('nouveau rendez-vous, professionnel : %s : le menu montre le prix que paie le client', (_cas, langue, forme, prix) => {
    h.locale = langue
    const prestation = { id: 's1', name: 'Pose de prise', description: '[unit:forfait|min:100|max:150]', price_ht: 100, price_ttc: 150, active: true }
    monter(EN_ATTENTE, null, { showNewRdv: true, services: [prestation] as never, artisan: { id: 'fiche-1', ...forme } as never })
    expect(screen.getByRole('option', { name: /^Pose de prise/ }).textContent?.replaceAll('\u00a0', ' ')).toMatch(prix)
    cleanup()
  })

  it('premier du mois : « 1er » en français, dans l’encadré et sur la fiche ; « 1 » en portugais', () => {
    const PREMIER = { ...EN_ATTENTE, id: 'p3', booking_date: '2027-01-01' }
    h.locale = 'fr'
    monter(PREMIER, { ...EN_ATTENTE, id: 'f3', status: 'confirmed', booking_date: '2026-12-01' })
    expect(screen.getByText('vendredi 1er janvier 2027 proDash.calendar.a 14:00')).toBeInTheDocument()
    expect(screen.getByText('mardi 1er décembre')).toBeInTheDocument()
    cleanup()
    h.locale = 'pt'
    monter(PREMIER)
    expect(screen.getByText('sexta-feira, 1 de janeiro de 2027 proDash.calendar.a 14:00')).toBeInTheDocument()
    cleanup()
  })
})

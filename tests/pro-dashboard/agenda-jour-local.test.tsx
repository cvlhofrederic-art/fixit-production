/**
 * Agenda du tableau de bord pro (artisan et société), défauts corrigés le 29/11/2026 :
 * 1. Cases du mois décalées d'un jour en France : useCalendar.getBookingsForDate et useAbsences.isDateAbsent lisaient le
 *    jour d'une date locale à 0 h par toISOString, qui donne la veille à l'est de Greenwich (France toute l'année,
 *    Portugal l'été). Chaque case du mois montrait les rendez-vous et l'absence du jour d'avant.
 * 2. Rendez-vous à la demi-heure invisibles en vues Jour et Semaine : la ligne de 9 h ne prenait que « 09:00 ».
 * 3. Fixy recevait les 15 réservations les plus LOINTAINES (liste triée du plus loin au plus ancien) : celles du jour
 *    manquaient dès qu'il y en avait plus de 10 à venir.
 * Puis, le 22/12/2026 : une demande sans montant (« Sur devis », 0 en base) écrivait un « 0 » isolé en vue Jour.
 * Puis, le 23/12/2026, les jours encore écrits en UTC (relevé du 19/12/2026) : passé le changement d'heure du 29 mars, la
 * semaine commençait un dimanche, la case du lundi 30 préparait un rendez-vous du 29 et la vue Jour restait au 29 ; entre
 * 0 h et 1 h (2 h l'été), l'agenda s'ouvrait sur la veille.
 * Puis, le 25/12/2026, la carte « Revenus du mois », qui montrait le total de toutes les années.
 * Fuseau Europe/Paris. Données fictives.
 */
import type { ComponentProps } from 'react'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'

const TZ_INITIAL = process.env.TZ
process.env.TZ = 'Europe/Paris'
afterAll(() => { process.env.TZ = TZ_INITIAL })

vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => 'fr' }))
vi.mock('@/lib/api-client', () => ({ authFetch: vi.fn(async () => Response.json({})) }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }))

import { useCalendar } from '@/hooks/dashboard/useCalendar'
import { useAbsences } from '@/hooks/dashboard/useAbsences'
import { useBookings } from '@/hooks/dashboard/useBookings'
import CalendarSection from '@/components/dashboard/CalendarSection'
import { reservationsPourFixy } from '@/lib/agenda/reservations-fixy'
import { dansLeFuseau } from '../helpers/fuseau'

const RESA = { id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', price_ttc: 0, notes: 'Client: Mme Exemple', services: { name: 'Diagnostic' } }

/** Écran de l'agenda d'un artisan, vide, sur les seules propriétés données. */
function Agenda(props: Partial<ComponentProps<typeof CalendarSection>>) {
  const rien = vi.fn()
  return (
    <CalendarSection
      artisan={null} bookings={[]} services={[]} pendingBookings={[]} completedBookings={[]}
      calendarView="day" setCalendarView={rien} selectedDay="2026-12-16" setSelectedDay={rien}
      showNewRdv={false} setShowNewRdv={rien} newRdv={{ client_name: '', service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' }} setNewRdv={rien}
      showAbsenceModal={false} setShowAbsenceModal={rien} newAbsence={{ start_date: '', end_date: '', reason: '', label: '' }} setNewAbsence={rien}
      showBookingDetail={false} setShowBookingDetail={rien} selectedBooking={null} setSelectedBooking={rien}
      getCalendarTitle={() => 'mercredi 16 décembre 2026'} navigateCalendar={rien} getCalendarHours={() => ['08:00', '09:00', '10:00']}
      getBookingsForDate={() => []} isDateAbsent={() => ({ absent: false, reason: '', label: '', source: '', id: '' })}
      getWorkingWeekDates={() => []} getMonthDays={() => ({ days: [], firstDay: new Date(), lastDay: new Date() })}
      handleEmptyCellClick={rien} handleBookingClick={rien} createRdvManual={rien} createAbsence={rien} deleteAbsence={rien}
      updateBookingStatus={rien} transformBookingToDevis={rien} openDashMessages={rien}
      DAY_NAMES={['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam']} DAY_SHORT={['d', 'l', 'm', 'm', 'j', 'v', 's']} orgRole="artisan"
      {...props}
    />
  )
}

describe('jour local des cases de l’agenda', () => {
  it('la case du 16 (date locale à 0 h, comme la grille du mois) montre les rendez-vous du 16', () => {
    const { result } = renderHook(() => useCalendar([RESA, { ...RESA, id: 'b2', booking_date: '2026-12-15' }], [], 'fr-FR', k => k))
    expect(result.current.getBookingsForDate(new Date(2026, 11, 16)).map(b => b.id)).toEqual(['b1'])
    // Une date à minuit UTC (1 h à Paris) donne aussi le bon jour.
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
    render(<Agenda bookings={[RESA] as never} getBookingsForDate={() => [RESA] as never} />)
    expect(screen.getByText('Mme Exemple')).toBeTruthy()
    expect(screen.queryByText('0')).toBeNull()
  })
})

describe('agenda branché sur ses hooks, comme dans le tableau de bord', () => {
  function AgendaBranche() {
    return <Agenda {...useBookings({ id: 'fiche-1' }, [], false)} {...useCalendar([], [], 'fr-FR', (k) => k)} />
  }
  const ouvrir = (maintenant: string) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(maintenant) })
    render(<AgendaBranche />)
  }
  const cliquer = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }))
  /** Touche la première case vide de 8 h, et rend le champ date du rendez-vous qu'elle prépare. */
  const dateDeLaPremiereCase = () => {
    fireEvent.click(screen.getByText('08:00').nextElementSibling!)
    return document.querySelector<HTMLInputElement>('input[type="date"]')!
  }
  afterEach(() => { vi.useRealTimers() })

  it('semaine qui suit le passage à l’heure d’été : du lundi 30 mars, et sa première case prépare un rendez-vous du 30', () => {
    ouvrir('2026-03-27T10:00:00Z')
    cliquer('Suivant')
    expect(screen.getByText('proDash.weekOf 30 proDash.to 5 avril 2026')).toBeInTheDocument()
    expect(dateDeLaPremiereCase().value).toBe('2026-03-30')
  })

  it('vue Jour : la flèche passe du dimanche 29 au lundi 30 mars, et revient', () => {
    ouvrir('2026-03-29T10:00:00Z')
    cliquer('proDash.calendar.jour')
    cliquer('Suivant')
    expect(screen.getByText('lundi 30 mars 2026')).toBeInTheDocument()
    cliquer('Précédent')
    expect(screen.getByText('dimanche 29 mars 2026')).toBeInTheDocument()
  })

  it('ouvert le lundi 21 décembre à 0 h 30 : semaine du 21, jour du 21, et aucun rendez-vous à dater de la veille', () => {
    ouvrir('2026-12-20T23:30:00Z')
    expect(screen.getByText('proDash.weekOf 21 proDash.to 27 décembre 2026')).toBeInTheDocument()
    cliquer('proDash.calendar.jour')
    expect(screen.getByText('lundi 21 décembre 2026')).toBeInTheDocument()
    expect(dateDeLaPremiereCase().min).toBe('2026-12-21')
  })

  // À l'ouest de Greenwich, c'est la relecture d'une date en UTC qui donne la veille.
  describe('aux Açores (UTC-1)', () => {
    dansLeFuseau('Atlantic/Azores')

    it('semaine et jour en cours, les suivants, et la case vide prépare un rendez-vous du bon jour', () => {
      ouvrir('2026-12-22T12:00:00Z')
      expect(screen.getByText('proDash.weekOf 21 proDash.to 27 décembre 2026')).toBeInTheDocument()
      cliquer('Suivant')
      expect(screen.getByText('proDash.weekOf 28 proDash.to 3 janvier 2027')).toBeInTheDocument()
      cliquer('proDash.calendar.jour')
      expect(screen.getByText('mardi 22 décembre 2026')).toBeInTheDocument()
      expect(dateDeLaPremiereCase().value).toBe('2026-12-22')
      cliquer('Suivant')
      expect(screen.getByText('mercredi 23 décembre 2026')).toBeInTheDocument()
    })
  })
})

describe('carte « Revenus du mois »', () => {
  const FICHE = { id: 'fiche-1', legal_form: 'SARL', language: 'fr' }
  afterEach(() => { vi.useRealTimers() })

  // La société BTP a un autre agenda (AgendaBtpSection), sans cette carte.
  it.each(['artisan', 'pro_conciergerie', 'pro_gestionnaire'] as const)('%s : le mois seulement, montant hors taxe et nombre', (orgRole) => {
    const { result } = renderHook(() => useBookings(FICHE, [], false))
    act(() => result.current.setBookings(['2026-01-20', '2026-12-31', '2027-01-01'].map((jour) => ({ ...RESA, id: jour, booking_date: jour, status: 'completed', price_ttc: 120 }))))
    const carteLe = (jour: Date) => {
      vi.useFakeTimers({ toFake: ['Date'], now: jour })
      const { unmount } = render(<Agenda {...result.current} artisan={FICHE as never} orgRole={orgRole} />)
      const lue = screen.getByText('proDash.calendar.revenusMois').parentElement?.textContent?.replaceAll(/\s/g, ' ')
      unmount()
      return lue
    }
    expect(carteLe(new Date(2027, 0, 1, 0, 30))).toBe('proDash.calendar.revenusMois100 €1 proDash.home.terminees')
    expect(carteLe(new Date(2027, 1, 1, 0, 30))).toBe('proDash.calendar.revenusMois0 €0 proDash.home.terminees')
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

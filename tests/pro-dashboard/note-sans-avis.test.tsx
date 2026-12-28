/**
 * Note moyenne des tableaux de bord pros sans aucun avis (26/12/2026) : l'accueil, l'agenda, les statistiques et l'écran
 * mobile affichaient « 5.0 » à un professionnel que personne n'a noté. Un tiret dans les cases de chiffres, « Pas encore
 * d'avis » sous son nom dans les réglages mobiles. Avec des avis, rien ne change. Données fictives.
 */
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
  useLocale: () => etat.locale,
  traducteurPour: () => (cle: string) => cle,
}))
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: [] }) }))
vi.mock('@/components/dashboard/btp/seguros/useSegurosAccueil', () => ({ useSegurosAccueil: () => null }))
vi.mock('@/components/stats/ResumeActivite', () => ({ default: () => null }))

import CalendarSection from '@/components/dashboard/CalendarSection'
import HomeSection from '@/components/dashboard/HomeSection'
import StatsRevenusSection from '@/components/dashboard/StatsRevenusSection'
import MobileHomeSection from '@/components/pro-mobile/pages/MobileHomeSection'
import MobileSettingsSection from '@/components/pro-mobile/pages/MobileSettingsSection'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'

const LOCALES = ['fr', 'pt'] as const
const rien = vi.fn()
const cle = (valeur: string) => valeur
const vide = { bookings: [], services: [], pendingBookings: [], completedBookings: [], confirmedBookings: [], totalRevenue: 0 }
const fiche = (note: object) => ({ id: 'art-1', user_id: 'usr-1', company_name: 'Atelier Exemple', ...note })
const NOTE = { rating_avg: 4.8, rating_count: 12 }
const SANS_AVIS: Array<[string, object]> = [
  ['valeurs par défaut de la base', { rating_avg: 0, rating_count: 0 }],
  ['valeurs absentes', {}],
  ['une note sans aucun avis', { rating_avg: 4.9, rating_count: 0 }],
]

beforeEach(() => {
  localStorage.clear()
  etat.locale = 'fr'
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
})

/** Valeur écrite sous (ou à côté de) son intitulé. */
const valeur = (intitule: string) => screen.getByText(intitule).nextElementSibling?.textContent

describe.each(LOCALES)('accueil sous la locale %s', (locale) => {
  const [moyenne, derniers] = locale === 'pt' ? ['Nota média', 'Últimas avaliações'] : ['Note moyenne', 'Derniers avis']

  // Deux mises en page : celle de l'artisan et celle des autres comptes pros (conciergerie, gestionnaire).
  describe.each(['artisan', 'pro_conciergerie'] as const)('%s', (orgRole) => {
    function lire(note: object) {
      etat.locale = locale
      const props = {
        ...vide, artisan: fiche(note), orgRole, firstName: 'Essai', navigateTo: rien, setActivePage: rien, setShowNewRdv: rien, setShowDevisForm: rien,
        setShowFactureForm: rien, openDevisForm: rien, openFactureForm: rien, setSidebarOpen: rien, openNewMotif: rien,
      }
      render(<HomeSection {...(props as unknown as ComponentProps<typeof HomeSection>)} />)
      return [valeur(moyenne), valeur(derniers)]
    }

    it.each(SANS_AVIS)('sans avis (%s) : un tiret', (_cas, note) => {
      expect(lire(note)).toEqual(['—', '—'])
    })
    it('avec des avis : inchangé', () => {
      expect(lire(NOTE)).toEqual(['4.8 ★', '4.8 / 5'])
    })
  })
})

describe.each(['artisan', 'pro_conciergerie'] as const)('agenda, %s', (orgRole) => {
  function lire(note: object) {
    const props = {
      ...vide, artisan: fiche(note), orgRole, calendarView: 'day', selectedDay: '2026-12-16', newRdv: {}, newAbsence: {}, setCalendarView: rien, setSelectedDay: rien,
      getCalendarTitle: () => '', getCalendarHours: () => [], getBookingsForDate: () => [], isDateAbsent: () => ({ absent: false }), getWorkingWeekDates: () => [],
      getMonthDays: () => ({ days: [], firstDay: new Date(), lastDay: new Date() }), DAY_NAMES: [...'DLMMJVS'], DAY_SHORT: [...'DLMMJVS'],
    }
    render(<CalendarSection {...(props as unknown as ComponentProps<typeof CalendarSection>)} />)
    return valeur('proDash.calendar.noteMoyenne')
  }

  it.each(SANS_AVIS)('sans avis (%s) : un tiret', (_cas, note) => {
    expect(lire(note)).toBe('—')
  })
  it('avec des avis : inchangé', () => {
    expect(lire(NOTE)).toBe('4.8/5')
  })
})

describe('statistiques', () => {
  function lire(note: object) {
    const props = { ...vide, artisan: fiche(note), orgRole: 'pro_conciergerie', activePage: 'stats' }
    render(<StatsRevenusSection {...(props as unknown as ComponentProps<typeof StatsRevenusSection>)} />)
    return valeur('proDash.stats.noteMoyenne')
  }

  it.each(SANS_AVIS)('sans avis (%s) : un tiret', (_cas, note) => {
    expect(lire(note)).toBe('—')
  })
  it('avec des avis : inchangé', () => {
    expect(lire(NOTE)).toBe('4.8/5')
  })
})

describe('accueil de l’écran mobile', () => {
  function lire(note: object) {
    const props = {
      ...vide, artisan: fiche(note), serviceRanges: {}, locale: 'fr', dateFmtLocale: 'fr-FR', t: cle, todayBookings: [], tomorrowBookings: [], artisanNotifs: [],
      activeTrackings: {}, isModuleEnabled: () => false, BookingCard: () => null, QuickBtn: () => null,
    }
    render(<MobileHomeSection {...(props as unknown as ComponentProps<typeof MobileHomeSection>)} />)
    return screen.getByText('mob.averageRating').previousElementSibling?.textContent
  }

  it.each(SANS_AVIS)('sans avis (%s) : un tiret, sans étoile', (_cas, note) => {
    expect(lire(note)).toBe('—')
  })
  it('avec des avis : inchangé', () => {
    expect(lire(NOTE)).toBe('⭐ 4.8')
  })
})

describe.each(LOCALES)('réglages de l’écran mobile sous la locale %s', (locale) => {
  /** Ligne écrite sous le nom et le métier. */
  function lire(note: object) {
    const textes = (locale === 'pt' ? pt : fr).mob as Record<string, unknown>
    const props = {
      artisan: fiche(note), initials: 'AE', locale, dateFmtLocale: 'fr-FR', t: (c: string) => String(textes[c.replace('mob.', '')] ?? c), settingsForm: {}, setSettingsForm: rien,
      availability: [], enabledModules: {}, isModuleEnabled: () => false, DAY_NAMES: [...'DLMMJVS'], MobilePasswordChange: () => null,
    }
    render(<MobileSettingsSection {...(props as unknown as ComponentProps<typeof MobileSettingsSection>)} />)
    return screen.getByText('Atelier Exemple').parentElement?.lastElementChild?.textContent
  }

  it.each(SANS_AVIS)('sans avis (%s) : le texte, ni note ni étoile', (_cas, note) => {
    expect(lire(note)).toBe(locale === 'pt' ? 'Ainda sem avaliações' : "Pas encore d'avis")
  })
  it('avec des avis : la note et leur nombre, dans la langue du pro', () => {
    expect(lire(NOTE)).toBe(`⭐4.8/5(12 ${locale === 'pt' ? 'avaliações' : 'avis'})`)
  })
})

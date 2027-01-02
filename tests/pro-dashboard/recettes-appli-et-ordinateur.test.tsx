// Accueil de l'appli des artisans (components/pro-mobile/pages/MobileHomeSection.tsx) : « Chiffre d'affaires » et carte
// « Revenus » (ce mois, mois précédent) donnent les mêmes chiffres que Statistiques et Revenus sur l'ordinateur
// (components/dashboard/StatsRevenusSection.tsx) pour les mêmes factures. Textes lus dans les vraies traductions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { ComponentProps } from 'react'

import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'

type Langue = 'fr' | 'pt'
const etat = vi.hoisted(() => ({ locale: 'fr' as Langue }))
const traduire = (cle: string): string => {
  const trouve = cle.split('.').reduce<unknown>((noeud, partie) => (noeud as Record<string, unknown> | undefined)?.[partie], etat.locale === 'pt' ? pt : fr)
  return typeof trouve === 'string' ? trouve : cle
}
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: traduire, locale: etat.locale }), useLocale: () => etat.locale,
}))
vi.mock('@/components/stats/ResumeActivite', () => ({ default: () => null }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: [] }) }))

import StatsRevenusSection from '@/components/dashboard/StatsRevenusSection'
import MobileHomeSection from '@/components/pro-mobile/pages/MobileHomeSection'
import { recettesDesFactures } from '@/lib/documents/recettes-factures'

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Atelier Test', legal_form: 'EI', language: 'fr' }
const TERMINE = { id: 'rdv-1', status: 'completed', booking_date: '2026-12-10', price_ht: 300, price_ttc: 300, services: { name: 'Dépannage' } }

const facture = (docNumber: string, status: string, montant: number, docDate = '2026-12-02', reste: object = {}) => ({
  id: docNumber, docType: 'facture', docNumber, status, docDate, ...reste,
  lines: [{ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: montant, tvaRate: 20, totalHT: montant }],
})
/** Facture réglée en partie par un acompte, avoir, facture du mois précédent, de l'an dernier, en attente, annulée. */
const FACTURES = [
  facture('F-1', 'paid', 7000), facture('F-2', 'envoye', 1200), facture('F-3', 'cancelled', 500),
  facture('F-4', 'pending', 10000), facture('A-1', 'paid', 3000, '2026-12-05', { factureSubType: 'acompte', parentInvoiceNumber: 'F-4' }),
  facture('AV-1', 'paid', -1000, '2026-12-06', { factureSubType: 'avoir', parentInvoiceNumber: 'F-1' }),
  facture('F-5', 'paid', 4000, '2026-11-30T09:00:00.000Z'), facture('F-6', 'paid', 800, '2025-12-15'),
]

const lisible = (element: Element | null | undefined) => (element?.textContent ?? '').replaceAll(/\s/g, ' ')

function ordinateur(activePage: 'stats' | 'revenus', documents: object[]) {
  localStorage.setItem('fixit_documents_fiche-1', JSON.stringify(documents))
  const props = {
    artisan: FICHE, activePage, orgRole: 'artisan', services: [], bookings: [TERMINE], completedBookings: [TERMINE], pendingBookings: [], totalRevenue: 300,
  }
  const { container } = render(<StatsRevenusSection {...(props as unknown as ComponentProps<typeof StatsRevenusSection>)} />)
  const lus = (selecteur: string) => [...container.querySelectorAll(selecteur)].map(lisible)
  return { valeurs: lus('.v5-kpi-v'), details: lus('.v5-kpi-s') }
}

function appli(documents: object[]) {
  const sansEffet = () => undefined
  const props = {
    artisan: FICHE, services: [], initials: 'AT', locale: etat.locale, dateFmtLocale: 'fr-FR', t: traduire,
    bookings: [TERMINE], completedBookings: [TERMINE], totalRevenue: 300, recettesFactures: recettesDesFactures(documents),
    todayBookings: [], tomorrowBookings: [], pendingBookings: [], confirmedBookings: [], artisanNotifs: [], activeTrackings: {},
    trackingCopied: null, serviceRanges: {}, isModuleEnabled: (module: string) => module === 'revenus',
    BookingCard: () => null, QuickBtn: () => null, setActiveTab: sansEffet,
  }
  const { container } = render(<MobileHomeSection {...(props as unknown as ComponentProps<typeof MobileHomeSection>)} />)
  const bloc = (cle: string) => [...container.querySelectorAll('div')].filter((e) => e.childElementCount === 0 && lisible(e) === traduire(cle)).map((e) => e.parentElement!)
  const enfants = (element: Element | undefined) => [...(element?.children ?? [])].map(lisible)
  return {
    chiffreAffaires: enfants(bloc('mob.revenue')[0]),
    ceMois: enfants(bloc('mob.thisMonth')[0]),
    moisPrecedent: enfants(bloc('mob.prevMonth')[0]),
    evolution: [...container.querySelectorAll('span')].map(lisible).find((texte) => texte.includes('% vs')),
  }
}

beforeEach(() => {
  localStorage.clear()
  etat.locale = 'fr'
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 12) })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('mêmes factures, mêmes chiffres', () => {
  it('« Chiffre d’affaires » de l’appli = « CA facturé » de l’ordinateur', () => {
    const [montant, , detail] = appli(FACTURES).chiffreAffaires
    const { valeurs, details } = ordinateur('stats', FACTURES)
    expect(montant).toBe('22 000 €')
    expect(valeurs[0]).toBe(montant)
    expect(details[0]).toBe(detail)
  })

  it('« Ce mois » de l’appli = « Encaissements » du mois de l’ordinateur', () => {
    const [, montant, detail] = appli(FACTURES).ceMois
    const { valeurs, details } = ordinateur('revenus', FACTURES)
    expect(montant).toBe('9 000 €')
    expect([valeurs[1], details[1]]).toEqual([montant, detail])
  })
})

describe('ce que l’appli écrit', () => {
  it.each<[Langue, string[], string[], string[]]>([
    ['fr', ['22 000 €', 'Chiffre d\'affaires', '6 factures émises'], ['Ce mois', '9 000 €', '3 opérations'], ['mois préc.', '4 000 €', '1 opération']],
    ['pt', ['22 000 €', 'Volume de negócios', '6 faturas emitidas'], ['Este mês', '9 000 €', '3 operações'], ['mês ant.', '4 000 €', '1 operação']],
  ])('en %s, avec des factures', (langue, chiffreAffaires, ceMois, moisPrecedent) => {
    etat.locale = langue
    expect(appli(FACTURES)).toEqual({ chiffreAffaires, ceMois, moisPrecedent, evolution: `↑ 125% vs ${moisPrecedent[0]}` })
  })

  it.each<[Langue, string, string]>([['fr', '1 facture émise', '0 opération'], ['pt', '1 fatura emitida', '0 operações']])(
    'en %s, une seule facture, pas encore payée : rien de reçu', (langue, detail, operations) => {
      etat.locale = langue
      const lu = appli([facture('F-2', 'envoye', 1200)])
      expect([lu.chiffreAffaires[0], lu.chiffreAffaires[2]]).toEqual(['1 200 €', detail])
      expect(lu.ceMois.slice(1)).toEqual(['0 €', operations])
    })

  it('sans facture, ou avec des factures annulées seulement : les rendez-vous, comme avant', () => {
    for (const documents of [[], [facture('F-3', 'cancelled', 500)]]) {
      const lu = appli(documents)
      expect([lu.chiffreAffaires[0], lu.chiffreAffaires[2]]).toEqual(['300 €', '1 terminées'])
      expect(lu.ceMois.slice(1)).toEqual(['300 €', '1 interv.'])
      cleanup()
    }
  })
})

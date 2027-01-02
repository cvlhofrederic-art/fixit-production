// Statistiques et Revenus (components/dashboard/StatsRevenusSection.tsx, mise en page V5), artisan et société en Rétro.
// Constat du 28/12/2026 : une seule demande de rendez-vous, même en attente, cachait toutes les factures, tous les devis et
// tous les chantiers. Une facture payée de 7 000 € donnait alors 0 € de chiffre d'affaires.
//
// La règle : chaque chiffre se lit d'abord dans les documents (factures, devis, chantiers), et dans les rendez-vous
// seulement s'il n'y a aucun document de ce genre. Les deux ne s'additionnent jamais : le même travail compterait deux fois.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { ComponentProps } from 'react'

import { formatPrice } from '@/lib/utils'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt', chantiers: [] as Array<{ statut: string }> }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }), useLocale: () => etat.locale,
}))
vi.mock('@/components/stats/ResumeActivite', () => ({ default: () => null }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: etat.chantiers }) }))

import StatsRevenusSection from '@/components/dashboard/StatsRevenusSection'

type Role = 'artisan' | 'pro_societe'
const ROLES: Role[] = ['artisan', 'pro_societe']
// Sans TVA : le prix d'un rendez-vous est aussi son montant hors taxes.
const FICHE = { id: 'fiche-1', user_id: 'compte-1', legal_form: 'EI', language: 'fr' }

const document = (docType: 'facture' | 'devis', docNumber: string, status: string, montant: number) => ({
  id: docNumber, docType, docNumber, status, docDate: '2026-12-02', clientName: `Client de ${docNumber}`, docTitle: `Travaux ${docNumber}`,
  lines: [{ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: montant, tvaRate: 20, totalHT: montant }],
})
const FACTURE_PAYEE = document('facture', 'F-1', 'paid', 7000)
const DEVIS = [document('devis', 'D-1', 'signe', 5000), document('devis', 'D-2', 'envoye', 900)]

const rendezVous = (id: string, status: string, prix?: number) => ({
  id, status, booking_date: '2026-12-10', price_ht: prix, price_ttc: prix, services: { name: 'Dépannage' },
})
const DEMANDE = rendezVous('demande', 'pending')
const TERMINE = rendezVous('termine', 'completed', 300)

/** L'écran, avec les documents là où chaque rôle les lit : navigateur pour l'artisan, liste du tableau de bord pour la société. */
function ecran(activePage: 'stats' | 'revenus', role: Role, documents: object[], reservations: ReturnType<typeof rendezVous>[]) {
  if (role === 'artisan') localStorage.setItem('fixit_documents_fiche-1', JSON.stringify(documents))
  const completedBookings = reservations.filter((r) => r.status === 'completed')
  const props = {
    artisan: FICHE, activePage, orgRole: role, services: [{ id: 's1', name: 'Dépannage', active: true }],
    savedDocuments: role === 'pro_societe' ? documents : undefined,
    bookings: reservations, completedBookings, pendingBookings: reservations.filter((r) => r.status === 'pending'),
    totalRevenue: completedBookings.reduce((somme, r) => somme + (r.price_ttc ?? 0), 0),
  }
  const { container } = render(<StatsRevenusSection {...(props as unknown as ComponentProps<typeof StatsRevenusSection>)} />)
  const lus = (selecteur: string) => [...container.querySelectorAll(selecteur)].map((e) => (e.textContent ?? '').replaceAll(/\s/g, ' '))
  return { valeurs: lus('.v5-kpi-v'), details: lus('.v5-kpi-s'), barres: lus('.ch-bar-v'), parts: lus('.stats-legende span'), tuiles: lus('.tuile-chiffre'), lignes: lus('.v5-dt tbody tr') }
}
const euros = (montant: number) => formatPrice(montant, etat.locale).replaceAll(/\s/g, ' ')

beforeEach(() => {
  localStorage.clear()
  etat.locale = 'fr'
  etat.chantiers = []
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 12) })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe.each(ROLES)('%s : une demande de rendez-vous ne cache plus rien', (role) => {
  it.each(['fr', 'pt'] as const)('facture payée, écran en %s : Revenus et Statistiques la comptent', (locale) => {
    etat.locale = locale
    const revenus = ecran('revenus', role, [FACTURE_PAYEE], [DEMANDE])
    expect(revenus.valeurs).toEqual([euros(7000), euros(7000), euros(0), '100%'])
    expect(revenus.details.slice(1, 3)).toEqual(['1 proDash.stats.operation', '0 proDash.stats.facture'])
    expect(revenus.lignes).toHaveLength(1)
    expect(revenus.lignes[0]).toContain(`Client de F-1Travaux F-1+${euros(7000)}`)
    const statistiques = ecran('stats', role, [FACTURE_PAYEE], [DEMANDE])
    expect(statistiques.valeurs[0]).toBe(euros(7000))
    expect(statistiques.barres.at(-1)).toBe('7k')
  })

  it('facture payée et rendez-vous terminé : la facture seule, jamais les deux additionnés', () => {
    const revenus = ecran('revenus', role, [FACTURE_PAYEE], [TERMINE, DEMANDE])
    expect(revenus.valeurs).toEqual([euros(7000), euros(7000), euros(0), '100%'])
    expect(revenus.lignes).toHaveLength(1)
    const statistiques = ecran('stats', role, [FACTURE_PAYEE], [TERMINE, DEMANDE])
    expect(statistiques.valeurs[0]).toBe(euros(7000))
    expect(statistiques.barres.at(-1)).toBe('7k')
  })

  it('facture envoyée, pas encore payée : c’est elle qui attend, pas la demande', () => {
    const revenus = ecran('revenus', role, [document('facture', 'F-2', 'envoye', 1200)], [rendezVous('demande', 'pending', 80)])
    expect(revenus.valeurs).toEqual([euros(0), euros(0), euros(1200), '0%'])
    expect(revenus.details[2]).toBe('1 proDash.stats.facture')
  })

  it('devis : taux, panier moyen et répartition viennent des devis', () => {
    const { valeurs, details, parts } = ecran('stats', role, DEVIS, [TERMINE, DEMANDE])
    expect(valeurs.slice(2)).toEqual(['50%', euros(5000)])
    expect(details[2]).toBe('1/2 devis signés')
    expect(parts).toEqual([`Travaux D-1 — ${euros(5000)}`])
  })

  it('chantiers en base : ils comptent, pas les demandes', () => {
    etat.chantiers = [{ statut: 'En cours' }, { statut: 'En attente' }, { statut: 'Terminé' }]
    expect(ecran('stats', role, [], [DEMANDE]).valeurs[1]).toBe('2')
  })
})

// « CA facturé » : toutes les factures émises, payées ou non, comme le graphique du mois juste dessous. Jusqu'au 28/12/2026
// il ne comptait que l'argent encaissé, et la marge brute avec lui.
describe.each(ROLES)('%s : « CA facturé » de Statistiques', (role) => {
  const FACTURES = [FACTURE_PAYEE, document('facture', 'F-2', 'envoye', 1200), document('facture', 'F-3', 'pending', 800)]

  it('compte les factures envoyées comme les factures payées, pas les annulées', () => {
    const { valeurs, details, barres } = ecran('stats', role, [...FACTURES, document('facture', 'F-4', 'cancelled', 500)], [])
    expect(valeurs[0]).toBe(euros(9000))
    expect(details[0]).toBe('3 factures émises')
    expect(barres.at(-1)).toBe('9k')
  })

  it('un avoir se retire', () => {
    const avoir = { ...document('facture', 'AV-1', 'envoye', -1000), factureSubType: 'avoir', parentInvoiceNumber: 'F-1' }
    expect(ecran('stats', role, [...FACTURES, avoir], []).valeurs[0]).toBe(euros(8000))
  })

  it('la marge brute suit', () => {
    localStorage.setItem('fixit_expenses_fiche-1', JSON.stringify([{ amount: '1500', date: '2026-12-03' }, { amount: 300, date: '2026-12-04' }]))
    expect(ecran('stats', role, FACTURES, []).tuiles).toEqual([`CA facturé${euros(9000)}`, `Dépenses${euros(1800)}`, `Marge brute${euros(7200)} (80%)`])
  })

  it('Revenus garde l’argent encaissé d’un côté, l’attente de l’autre', () => {
    expect(ecran('revenus', role, FACTURES, []).valeurs).toEqual([euros(7000), euros(7000), euros(2000), '78%'])
  })
})

describe.each(ROLES)('%s : sans document, les rendez-vous comptent comme avant', (role) => {
  it.each([
    ['aucune facture', []],
    ['une facture annulée', [document('facture', 'F-3', 'cancelled', 7000)]],
  ])('%s', (_cas, documents) => {
    const revenus = ecran('revenus', role, documents, [TERMINE, rendezVous('demande', 'pending', 80)])
    expect(revenus.valeurs).toEqual([euros(300), euros(300), euros(80), '79%'])
    expect(revenus.lignes).toHaveLength(1)
    const { valeurs, barres, parts } = ecran('stats', role, documents, [TERMINE, DEMANDE])
    expect(valeurs).toEqual([euros(300), '1', '50%', euros(300)])
    expect(barres.at(-1)).toBe('300')
    expect(parts).toEqual([`Dépannage — ${euros(300)}`])
  })

  it('des factures mais aucun devis : taux, panier moyen, répartition et travaux en cours restent ceux des rendez-vous', () => {
    const { valeurs, parts } = ecran('stats', role, [FACTURE_PAYEE], [TERMINE, DEMANDE])
    expect(valeurs.slice(1)).toEqual(['1', '50%', euros(300)])
    expect(parts).toEqual([`Dépannage — ${euros(300)}`])
  })
})

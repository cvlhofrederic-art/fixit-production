/**
 * Écrans du professionnel qui annoncent une période et en comptaient une autre (relevé du 23/12/2026) :
 *  - accueil : « CA ce mois » montrait le total de toutes les années, et la semaine était fausse tous les jours de 2027 ;
 *  - Revenus : « CA 2027 » aussi, avec ou sans demandes, et le recouvrement comptait les demandes annulées ;
 *  - Statistiques : le mois et la répartition ajoutaient aux interventions terminées les demandes en attente et annulées.
 * Horloge au 1er janvier 2027 à 0 h 30, heure de Paris, travaux de 2026. Artisan et société BTP, France et Portugal, chacun à
 * part. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { dansLeFuseau } from '../helpers/fuseau'

const h = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt', aucune: [] as unknown[] }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (cle: string) => cle }), useLocale: () => h.langue }))
vi.mock('@/components/stats/ResumeActivite', () => ({ default: () => null }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: h.aucune }) }))
vi.mock('@/components/dashboard/btp/seguros/useSegurosAccueil', () => ({ useSegurosAccueil: () => null }))

import { useBookings } from '@/hooks/dashboard/useBookings'
import HomeSection from '@/components/dashboard/HomeSection'
import StatsRevenusSection from '@/components/dashboard/StatsRevenusSection'

dansLeFuseau('Europe/Paris')

type Langue = 'fr' | 'pt'
const fiche = (legal_form: string, language: Langue) => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Entreprise Exemple', legal_form, language })
const EI = fiche('EI', 'fr')
const ENI = fiche('ENI', 'pt')
const SARL = fiche('SARL', 'fr')
const LDA = fiche('Sociedade por Quotas (Lda.)', 'pt')
/** Rôle, langue de l'écran, fiche, et montant lu par le client d'une prestation à 100 € hors taxe. */
const COMPTES = [
  ['artisan en France', 'artisan', 'fr', EI, 100],
  ['artisan au Portugal', 'artisan', 'pt', ENI, 100],
  ['société BTP en France', 'pro_societe', 'fr', SARL, 120],
  ['société BTP au Portugal', 'pro_societe', 'pt', LDA, 123],
] as const

const demande = (status: string, booking_date: string, montant: number, prestation = 'Dépannage') => ({
  id: `${status}-${booking_date}`, status, booking_date, booking_time: '09:00', price_ht: montant, price_ttc: montant, services: { name: prestation },
})
const facture = (docNumber: string, docDate: string, totalHT: number) => ({
  id: docNumber, docType: 'facture', docNumber, status: 'paid', docDate, clientName: 'M. Exemple', docTitle: 'Travaux',
  lines: [{ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: totalHT, tvaRate: 20, totalHT }],
})
const lus = (elements: Iterable<Element>) => [...elements].map((e) => (e.textContent ?? '').replaceAll(/[\u00a0\u202f]/g, ' '))

/** Ce que la page donne à ses écrans : les demandes du compte, triées et totalisées par useBookings. */
function demandesDuCompte(artisan: object, demandes: object[]) {
  const { result } = renderHook(() => useBookings(artisan, [], false))
  act(() => result.current.setBookings(demandes))
  const { bookings, completedBookings, pendingBookings, totalRevenue } = result.current
  return { artisan, services: [{ id: 's1', name: 'Dépannage', active: true }], bookings, completedBookings, pendingBookings, totalRevenue }
}

const accueil = (orgRole: string, artisan: object, demandes: object[] = []) => render(
  <HomeSection {...({
    ...demandesDuCompte(artisan, demandes), orgRole, firstName: 'Essai', navigateTo: vi.fn(), setActivePage: vi.fn(), setSidebarOpen: vi.fn(),
  } as unknown as ComponentProps<typeof HomeSection>)} />,
).container
const chiffres = (activePage: 'stats' | 'revenus', orgRole: string, artisan: object, demandes: object[] = []) => render(
  <StatsRevenusSection {...({ ...demandesDuCompte(artisan, demandes), orgRole, activePage } as unknown as ComponentProps<typeof StatsRevenusSection>)} />,
).container
const tuiles = (page: Element) => lus(page.querySelectorAll('.v5-kpi-v, .v22-stat-val'))
const sousTuiles = (page: Element) => lus(page.querySelectorAll('.v5-kpi-s, .v22-stat-delta'))

const horloge = (...jour: [annee: number, mois: number, jour: number, heure?: number, minute?: number]) => vi.setSystemTime(new Date(...jour))
beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 0, 30) })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('accueil : « CA ce mois »', () => {
  // La société BTP n'a pas cette carte : la sienne compte ses chantiers (tests/components/home-section-btp.test.tsx).
  it.each([
    ['artisan en France', 'artisan', 'fr', EI, 100, 'chantiers livrés'],
    ['artisan au Portugal', 'artisan', 'pt', ENI, 100, 'terminadas'],
    ['artisan en société, France', 'artisan', 'fr', SARL, 120, 'chantiers livrés'],
    ['artisan en société, Portugal', 'artisan', 'pt', LDA, 123, 'terminadas'],
    ['conciergerie', 'pro_conciergerie', 'fr', EI, 100, 'proDash.home.terminees'],
    ['gestionnaire au Portugal', 'pro_gestionnaire', 'pt', LDA, 123, 'terminadas'],
  ] as const)('%s : le mois seulement, montant et nombre', (_cas, orgRole, langue, artisan, montant, terminees) => {
    h.langue = langue
    const deDecembre = [demande('completed', '2026-12-15', 400 * montant), demande('completed', '2026-12-31', montant)]
    const auPremierJanvier = accueil(orgRole, artisan, [...deDecembre, demande('pending', '2027-01-04', montant)])
    expect(tuiles(auPremierJanvier)[1]).toBe('0 €')
    expect(sousTuiles(auPremierJanvier)[1]).toBe(`↑ 0 ${terminees}`)
    // Taux de conversion : sur tout l'historique, comme avant.
    expect(sousTuiles(auPremierJanvier)[3]).toBe('2/3')

    cleanup()
    horloge(2027, 0, 20, 12)
    const enJanvier = accueil(orgRole, artisan, [...deDecembre, demande('completed', '2027-01-01', montant), demande('completed', '2026-01-20', montant)])
    expect(tuiles(enJanvier)[1]).toBe('100 €')
    expect(sousTuiles(enJanvier)[1]).toBe(`↑ 1 ${terminees}`)
  })
})

describe('accueil : numéro de semaine, norme ISO', () => {
  it.each([
    ['artisan en France', 'artisan', 'fr', EI, 'Entreprise Exemple — Semaine 53, janvier 2027'],
    ['artisan au Portugal', 'artisan', 'pt', ENI, 'Entreprise Exemple · Semana 53, janeiro de 2027'],
    ['société BTP en France', 'pro_societe', 'fr', SARL, 'Entreprise Exemple — Semaine 53, janvier 2027'],
    ['société BTP au Portugal', 'pro_societe', 'pt', LDA, 'Entreprise Exemple · Semana 53, janeiro de 2027'],
    ['conciergerie', 'pro_conciergerie', 'fr', EI, 'Semaine 53 · janvier 2027'],
    ['gestionnaire au Portugal', 'pro_gestionnaire', 'pt', LDA, 'Semana 53 · janeiro de 2027'],
  ] as const)('%s, le 1er janvier 2027', (_cas, orgRole, langue, artisan, entete) => {
    h.langue = langue
    expect(lus(accueil(orgRole, artisan).querySelectorAll('.v5-pg-t p, .v22-page-sub'))).toEqual([entete])
  })

  // Le lundi ouvre la semaine, le dimanche la ferme ; les 28 mars et 31 octobre 2027, l'heure change en Europe.
  it.each([
    ['dimanche 27 décembre 2026', [2026, 11, 27], 52], ['lundi 28 décembre 2026', [2026, 11, 28], 53],
    ['dimanche 3 janvier 2027', [2027, 0, 3], 53], ['lundi 4 janvier 2027', [2027, 0, 4], 1],
    ['dimanche 28 mars 2027', [2027, 2, 28], 12], ['lundi 29 mars 2027', [2027, 2, 29], 13],
    ['dimanche 31 octobre 2027', [2027, 9, 31], 43], ['lundi 1er novembre 2027', [2027, 10, 1], 44],
    ['samedi 1er janvier 2028', [2028, 0, 1], 52], ['lundi 31 décembre 2029', [2029, 11, 31], 1],
  ] as const)('%s, à 0 h 30 comme à 23 h 30', (_jour, [annee, mois, jour], semaine) => {
    h.langue = 'fr'
    for (const heure of [0, 23]) {
      horloge(annee, mois, jour, heure, 30)
      expect(accueil('artisan', EI).querySelector('.v5-pg-t p')?.textContent).toContain(` — Semaine ${semaine}, `)
      cleanup()
    }
  })
})

describe.each(COMPTES)('Revenus, %s', (_cas, orgRole, langue, artisan, montant) => {
  beforeEach(() => { h.langue = langue })

  it('« CA 2027 » : rien de 2026 ; le recouvrement garde tout l’historique, sans les demandes annulées', () => {
    const page = chiffres('revenus', orgRole, artisan, [
      demande('completed', '2026-12-15', montant), demande('pending', '2026-12-20', montant), demande('cancelled', '2026-12-21', 5 * montant),
    ])
    expect(lus(page.querySelectorAll('.v5-kpi-l'))[0]).toBe('proDash.stats.ca 2027')
    expect(tuiles(page)).toEqual(['0 €', '0 €', '100 €', '50%'])
  })

  it('« CA 2027 » : les interventions terminées de l’année, et le mois à part', () => {
    horloge(2027, 1, 10, 12)
    const jours = ['2026-02-10', '2026-12-31', '2027-01-01', '2027-02-02']
    expect(tuiles(chiffres('revenus', orgRole, artisan, jours.map((jour) => demande('completed', jour, montant))))).toEqual(['200 €', '100 €', '0 €', '100%'])
  })

  it('sans demande : les factures encaissées de l’année', () => {
    localStorage.setItem('fixit_documents_fiche-1', JSON.stringify([facture('F-2026-9', '2026-12-31', 900), facture('F-2027-1', '2027-01-01', 300)]))
    expect(tuiles(chiffres('revenus', orgRole, artisan))).toEqual(['300 €', '300 €', '0 €', '100%'])
  })
})

describe.each(COMPTES)('Statistiques, %s', (_cas, orgRole, langue, artisan, montant) => {
  it('mois et répartition : les interventions terminées seulement, comme « CA facturé »', () => {
    h.langue = langue
    const page = chiffres('stats', orgRole, artisan, [
      demande('completed', '2026-12-10', montant), demande('pending', '2026-12-11', 1.5 * montant),
      demande('confirmed', '2026-12-12', montant), demande('cancelled', '2026-12-13', montant),
    ])
    expect(tuiles(page)[0]).toBe('100 €')
    expect(lus(page.querySelectorAll('.ch-bar-v'))).toEqual(['', '', '', '', '100', ''])
    expect(lus(page.querySelectorAll('.stats-legende span'))).toEqual(['Dépannage — 100 €'])
  })

  it('rien de terminé : anneau gris, et zéro au centre au lieu de « 1 € »', () => {
    h.langue = langue
    const legende = chiffres('stats', orgRole, artisan, [demande('pending', '2026-12-11', montant)]).querySelector('.stats-legende')
    expect(lus([legende!])).toEqual(['Dépannage — 0 €'])
    const anneau = legende!.previousElementSibling as HTMLElement
    expect(lus([anneau])).toEqual(['0€'])
    expect(anneau.style.background).toBe('conic-gradient(var(--tv-border, #e0e0e0) 0% 100%)')
  })
})

// « 2027-01-01 » relu en heure UTC y vaut le 31 décembre au soir : ni « CA 2027 », ni janvier.
describe.each([
  ['aux Açores', 'Atlantic/Azores', 'pt', ENI, '1 de janeiro'],
  ['en Guadeloupe', 'America/Guadeloupe', 'fr', EI, '1 janvier'],
] as const)('travaux du 1er janvier %s', (_lieu, fuseau, langue, artisan, premierJanvier) => {
  dansLeFuseau(fuseau)
  beforeEach(() => {
    h.langue = langue
    horloge(2027, 0, 15, 12)
  })

  it.each([
    ['intervention terminée', [demande('completed', '2027-01-01', 300)], []],
    ['facture payée', [], [facture('F-2027-1', '2027-01-01', 300)]],
  ])('%s : comptés en janvier 2027, dans les deux écrans', (_cas, demandes, documents) => {
    localStorage.setItem('fixit_documents_fiche-1', JSON.stringify(documents))
    const revenus = chiffres('revenus', 'artisan', artisan, demandes)
    expect(tuiles(revenus).slice(0, 2)).toEqual(['300 €', '300 €'])
    expect(lus(revenus.querySelectorAll('.v5-dt tbody td'))[0]).toBe(premierJanvier)
    expect(lus(chiffres('stats', 'artisan', artisan, demandes).querySelectorAll('.ch-bar-v'))).toEqual(['', '', '', '', '', '300'])
  })
})

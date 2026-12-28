/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx) : prix d'une prestation chez un professionnel qui facture la TVA
 * (décision de Frédéric du 23/12/2026, lib/prix-client.ts). Il saisit et relit ses prix hors taxe ; un rendez-vous qu'il
 * crée porte le prix que paie le client. L'écran ne disait ni HT ni TTC, et le rendez-vous prenait le prix hors taxe.
 */
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import MobileDocumentsSection from '@/components/pro-mobile/pages/MobileDocumentsSection'
import MobileHomeSection from '@/components/pro-mobile/pages/MobileHomeSection'
import { creerBancEcranMobile, lireVraisTextes, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

const PRESTATION = { id: 's1', artisan_id: 'fiche-artisan', name: 'Pose de prise', description: '[unit:forfait|min:100|max:150] [scope:mo]', price_ht: 100, price_ttc: 150, duration_minutes: 60, active: true }
// Fourchette gardée sur l'appareil à la création d'une prestation.
const FOURCHETTE = { priceMin: 100, priceMax: 150 }
const SOCIETE = { legal_form: 'SARL', language: 'fr' }
const SOCIETE_PT = { legal_form: 'Lda', language: 'pt' }
const SANS_TVA = { legal_form: 'EI', language: 'fr' }
const SANS_TVA_PT = { legal_form: 'ENI', language: 'pt' }

type Ouvrir = (ouvert: boolean) => void
function SectionReduite(props: { setMotifModal?: Ouvrir; setShowNewRdv?: Ouvrir; setShowDevisModal?: Ouvrir; totalRevenue?: number; serviceRanges?: object }) {
  return props.setShowNewRdv ? (
    <>
      <output>{props.totalRevenue}</output>
      <pre>{JSON.stringify(props.serviceRanges)}</pre>
      <button type="button" onClick={() => props.setMotifModal?.(true)}>Nouveau motif</button>
      <button type="button" onClick={() => props.setShowNewRdv?.(true)}>Nouveau rendez-vous</button>
      <button type="button" onClick={() => props.setShowDevisModal?.(true)}>Devis rapide</button>
    </>
  ) : null
}

const banc = creerBancEcranMobile()
const FICHE = banc.fiche
let reservations: object[] = []
// Une seule simulation par module : Vitest les résout en parallèle, et la liste vide du banc l'emportait parfois sur celle-ci.
const simulations = {
  ...simulationsEcranMobile(banc, SectionReduite),
  '@/lib/bookings-fetch': () => ({ fetchAllBookings: async () => ({ data: reservations }) }),
}
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

async function ouvrir(langue: string, forme: object, bouton: string): Promise<void> {
  await lireVraisTextes(banc, langue as 'fr' | 'pt')
  banc.fiche = { ...FICHE, ...forme }
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByRole('button', { name: bouton }, { timeout: 5000 }))
}

beforeEach(() => {
  banc.ecritures = []
  banc.prestations = [PRESTATION]
  reservations = []
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
})
afterEach(() => vi.unstubAllGlobals())

describe('nouveau rendez-vous : le prix que paie le client', () => {
  it.each([
    ['société en France', 'fr', SOCIETE, 'Pose de prise — 180 € TTC', 120, 180],
    ['société au Portugal', 'pt', SOCIETE_PT, 'Pose de prise — 184,50 € c/ IVA', 123, 184.5],
    ['sans TVA', 'fr', SANS_TVA, 'Pose de prise — 150 €', 100, 150],
  ])('%s', async (_cas, langue, forme, choix, price_ht, price_ttc) => {
    await ouvrir(langue, forme, 'Nouveau rendez-vous')
    const menu = (await screen.findByRole('option', { name: /^Pose de prise/ })).closest('select')!
    expect(menu.options[1].textContent?.replaceAll('\u00a0', ' ')).toBe(choix)
    fireEvent.change(menu, { target: { value: 's1' } })
    fireEvent.change(document.querySelector('input[type="date"]')!, { target: { value: '2026-12-28' } })
    fireEvent.change(document.querySelector('input[type="time"]')!, { target: { value: '10:00' } })
    fireEvent.click(screen.getByRole('button', { name: /^\+ (Créer le RDV|Criar marcação)$/ }))
    await waitFor(() => expect(banc.ecritures).toHaveLength(1))
    expect(banc.ecritures[0]).toMatchObject({ table: 'bookings', valeur: { service_id: 's1', price_ht, price_ttc } })
  })

  // Prestation créée sur l'appareil à 50-80 €, puis changée sur l'ordinateur : le menu annonçait l'ancien prix, le
  // rendez-vous s'enregistrait au nouveau. Les listes de ses prestations reçoivent la même fourchette.
  it.each([
    ['société en France', 'fr', SOCIETE, 100, 150, 'Pose de prise — 120€ - 180€ TTC'],
    ['société au Portugal, TVA qui tombe sur un demi-centime', 'pt', SOCIETE_PT, 29.5, 57.5, 'Pose de prise — 36,29€ - 70,73€ c/ IVA'],
    ['sans TVA en France', 'fr', SANS_TVA, 100, 150, 'Pose de prise — 100€ - 150€'],
    ['sans TVA au Portugal', 'pt', SANS_TVA_PT, 100, 150, 'Pose de prise — 100€ - 150€'],
    ['prix retiré sur l’ordinateur', 'fr', SANS_TVA, null, null, 'Pose de prise — 0€ - 0€'],
  ])('fourchette gardée sur l’appareil, %s : au prix de la base, comme le rendez-vous', async (_cas, langue, forme, price_ht, price_ttc, choix) => {
    const gardee = { s1: { priceMin: 50, priceMax: 80, durationEstimate: '1h à 2h', pricingUnit: 'heure' }, supprimee: FOURCHETTE }
    localStorage.setItem('fixit_service_ranges_fiche-artisan', JSON.stringify(gardee))
    banc.prestations = [{ ...PRESTATION, price_ht, price_ttc }, { ...PRESTATION, id: 'absente-de-la-copie' }]
    await ouvrir(langue, forme, 'Nouveau rendez-vous')
    expect(await screen.findByRole('option', { name: choix })).toBeInTheDocument()
    // L'unité suit le prix (« 45 € l'heure » n'est pas « 45 € le m² ») ; la durée n'existe que sur l'appareil.
    const lue = { priceMin: price_ht ?? 0, priceMax: price_ttc ?? 0, durationEstimate: '1h à 2h', pricingUnit: 'forfait' }
    expect(JSON.parse(document.querySelector('pre')!.textContent!)).toEqual({ ...gardee, s1: lue })
    expect(JSON.parse(localStorage.getItem('fixit_service_ranges_fiche-artisan')!)).toEqual(gardee)
  })

  it.each([
    ['sans étiquette (créée ici avant le 18/12/2026) : celle de l’appareil', 'Pose de prise', 'heure'],
    ['étiquetée au m² sur l’ordinateur : celle de la base', '[unit:m2|min:100|max:150]', 'm2'],
    ['ancienne étiquette « forfait » : celle de la base', 'Pose [forfait]', 'forfait'],
  ])('unité d’une prestation %s', async (_cas, description, pricingUnit) => {
    localStorage.setItem('fixit_service_ranges_fiche-artisan', JSON.stringify({ s1: { ...FOURCHETTE, pricingUnit: 'heure' } }))
    banc.prestations = [{ ...PRESTATION, description }]
    await ouvrir('fr', SOCIETE, 'Nouveau rendez-vous')
    expect(JSON.parse(document.querySelector('pre')!.textContent!)).toEqual({ s1: { ...FOURCHETTE, pricingUnit } })
  })

  // L'écran n'écrivait alors en base que la moyenne et son hors taxe : la fourchette saisie n'existe que sur l'appareil.
  it('prestation créée ici avant le 18/12/2026, sans étiquette en base : la fourchette saisie reste celle de l’appareil', async () => {
    const saisie = { s1: { priceMin: 80, priceMax: 120, durationEstimate: '', pricingUnit: 'heure' } }
    localStorage.setItem('fixit_service_ranges_fiche-artisan', JSON.stringify(saisie))
    banc.prestations = [{ ...PRESTATION, description: null, price_ht: 83.33, price_ttc: 100 }]
    await ouvrir('fr', SOCIETE, 'Nouveau rendez-vous')
    expect(JSON.parse(document.querySelector('pre')!.textContent!)).toEqual(saisie)
  })
})

// « Devis » de l'accueil ; les deux boutons de l'onglet Documents : tests/components/devis-rapide-mobile-taux-iva.test.tsx.
describe('devis rapide', () => {
  it.each([
    ['société en France', 'fr', SOCIETE, '20% (normal)'],
    ['société au Portugal', 'pt', SOCIETE_PT, '23% (normal)'],
    ['sans TVA en France', 'fr', SANS_TVA, '0% (exonéré)'],
    ['sans TVA au Portugal', 'pt', SANS_TVA_PT, '0% (isento)'],
    ['forme juridique inconnue', 'fr', {}, '0% (exonéré)'],
    ['société portugaise, écran français', 'fr', SOCIETE_PT, '20% (normal)'],
    ['société française, écran portugais', 'pt', SOCIETE, '23% (normal)'],
  ])('taux proposé, %s', async (_cas, langue, forme, taux) => {
    await ouvrir(langue, forme, 'Devis rapide')
    expect(await screen.findByDisplayValue(/%/)).toHaveDisplayValue(taux)
  })

  it('SMS et e-mail du client : « Valide jusqu\'au », sans code HTML', async () => {
    await ouvrir('fr', SANS_TVA, 'Devis rapide')
    fireEvent.change(await screen.findByPlaceholderText('Nom du client'), { target: { value: 'Alix Essai' } })
    fireEvent.change(screen.getByPlaceholderText(/^ex: Remplacement robinet/), { target: { value: 'Dépannage' } })
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: '✨ Générer le devis' }))
    for (const envoi of ['💬 Envoyer SMS', '📧 Envoyer par email']) {
      const texte = decodeURIComponent(screen.getByRole('link', { name: envoi }).getAttribute('href')!)
      expect(texte).toMatch(/\nValide jusqu'au : \d{2}\/\d{2}\/\d{4}\n/)
      expect(texte).toContain('Total TTC : 100.00 €')
    }
  })
})

// Suite : tests/pro-dashboard/chiffre-affaires-hors-taxe.test.tsx.
it.each([['société en France', SOCIETE, 180], ['société au Portugal', SOCIETE_PT, 184.5], ['sans TVA', SANS_TVA, 150]])(
  'chiffre d’affaires de l’accueil, %s : hors taxe', async (_cas, forme, price_ttc) => {
    reservations = [{ id: 'b1', status: 'completed', price_ttc }, { id: 'b2', status: 'pending', price_ttc }]
    await ouvrir('fr', forme, 'Nouveau motif')
    expect(document.querySelector('output')).toHaveTextContent(/^150$/)
  },
)

describe('prix du professionnel : hors taxe s’il facture la TVA', () => {
  it.each([
    ['société', SOCIETE, 'Fourchette de prix HT (€)', 'Prix hors taxe : vos clients lisent le prix TTC (TVA de 20 % comprise).'],
    ['sans TVA', SANS_TVA, 'Fourchette de prix (€)', 'Prix final : c\'est ce que votre client paie, sans TVA ajoutée.'],
  ])('nouvelle prestation, %s', async (_cas, forme, libelle, note) => {
    await ouvrir('fr', forme, 'Nouveau motif')
    expect(await screen.findByText(libelle)).toBeInTheDocument()
    expect(document.body.textContent).toContain(note)
  })

  // L'enregistrement fait un prix unique d'une seule borne et remet les bornes dans l'ordre : la note disait « 0 – 120€ ».
  it.each([
    ['maximum seul', '', '100', '120€'],
    ['minimum seul', '100', '', '120€'],
    ['bornes inversées', '150', '100', '120 – 180€'],
  ])('nouvelle prestation, %s : la note dit le prix que liront ses clients', async (_cas, min, max, lu) => {
    await ouvrir('fr', SOCIETE, 'Nouveau motif')
    fireEvent.change(await screen.findByPlaceholderText('Min'), { target: { value: min } })
    fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: max } })
    expect(document.body.textContent).toContain(`vos clients lisent ${lu} TTC`)
  })

  it.each([
    ['société en France', 'fr', SOCIETE, '150 € HT', '100€ - 150€ HT'],
    ['société au Portugal', 'pt', SOCIETE_PT, '150 € s/ IVA', '100€ - 150€ s/ IVA'],
    ['sans TVA', 'fr', SANS_TVA, '150 €', '100€ - 150€'],
  ])('listes de ses prestations, %s', (_cas, locale, forme, prix, fourchette) => {
    const communs = {
      artisan: { ...FICHE, ...forme }, services: [PRESTATION, { ...PRESTATION, id: 's2' }], serviceRanges: { s2: FOURCHETTE }, locale, t: (cle: string) => cle,
      complianceDocs: [], todayBookings: [], tomorrowBookings: [], pendingBookings: [], confirmedBookings: [], artisanNotifs: [],
      activeTrackings: {}, isModuleEnabled: (module: string) => ['documents', 'revenus'].includes(module), BookingCard: () => null, QuickBtn: () => null,
    }
    // « Prestations les plus demandées » : une réservation terminée ce mois-ci pour chacune.
    const bookings = ['s1', 's2'].map((service_id) => ({ id: `b-${service_id}`, service_id, status: 'completed', booking_date: new Date().toISOString().slice(0, 10), price_ttc: 150 }))
    const props = { ...communs, bookings, completedBookings: bookings }
    const documents = render(<MobileDocumentsSection {...(props as unknown as ComponentProps<typeof MobileDocumentsSection>)} />)
    expect([...documents.container.querySelectorAll('.text-green-600')].map((prixLu) => prixLu.textContent?.replaceAll('\u00a0', ' ')))
      .toEqual(expect.arrayContaining([prix, fourchette]))
    documents.unmount()
    render(<MobileHomeSection {...(props as unknown as ComponentProps<typeof MobileHomeSection>)} />)
    for (const lu of [prix, fourchette]) expect(screen.getByText(`1 fois · ${lu}`)).toBeInTheDocument()
  })
})

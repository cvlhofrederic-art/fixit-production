// Choix d'une prestation ou d'un matériau du catalogue dans le formulaire BTP (components/DevisFactureFormBTP.tsx),
// règle du 18/12/2026 (« fait au mieux » de Frédéric), la même que les lignes préremplies (lib/devis-prerempli.ts) : le
// catalogue enregistre une fourchette (« Prix HT vendu au client » du module Prestations, case « Fourchette ») ; un prix
// unique est repris tel quel, une fourchette ou « sur devis » reste à chiffrer (0). Les listes montrent ce prix, sinon
// la fourchette. Avant : le minimum était repris et montré comme le prix, le maximum seul était perdu.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ArtisanBasic, ServiceBasic } from '@/lib/devis-types'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'
import { CHAMP_MATERIAU, CHAMP_PRESTATION, ouvrirListe } from '../helpers/listes-catalogue-devis-btp'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

const ARTISAN: ArtisanBasic = { id: 'fiche-btp-prix-catalogue', company_name: 'BATIR TEST SAS', email: 'contact@batir.test' }
const CLE_MODULE = `fixit_prestations_btp_v5_${ARTISAN.id}`
const PRIX_LIGNE = 'Prix unitaire HT — virgule ou point acceptés, jusqu\'à 4 décimales'

// Prestations publiées de la fiche (table services), enregistrées par le module Prestations
// (prestationToServicePayload) : minimum dans price_ht, maximum dans price_ttc, étiquette dans la description.
const publiee = (id: string, name: string, min: number, max: number): ServiceBasic => ({
  id, name, description: `[unit:forfait|min:${min}|max:${max}]`, price_ht: min, price_ttc: max,
})
const PUBLIEES = [
  publiee('s-fourchette', 'Ravalement', 80, 120),
  publiee('s-unique', 'Démolition', 100, 100),
  publiee('s-sur-devis', 'Diagnostic', 0, 0),
  publiee('s-minimum', 'Terrassement', 80, 0),
  publiee('s-maximum', 'Enduit', 0, 120),
]
// Catalogue du module Prestations (navigateur) : prix { min, max }, le maximum égal au minimum sans la case « Fourchette ».
const MODULE = [
  { id: 41, name: 'Pose de carrelage', type: 'prest', lot: 'carrelage', unit: 'm²', price: { min: 40, max: 55 } },
  { id: 42, name: 'Chape', type: 'prest', lot: 'gros_oeuvre', unit: 'm²', price: { min: 30, max: 30 } },
  { id: 43, name: 'Sable', type: 'mat', lot: 'gros_oeuvre', unit: 't', price: { min: 25, max: 35 } },
  { id: 44, name: 'Ciment', type: 'mat', lot: 'gros_oeuvre', unit: 'u', price: { min: 9, max: 9 } },
]

const monter = (services: ServiceBasic[] = []) =>
  render(<DevisFactureFormBTP artisan={ARTISAN} services={services} bookings={[]} onBack={vi.fn()} />)

/** Choisit l'élément dans la liste du champ et rend le prix unitaire de sa ligne, une fois la ligne remplie. */
async function choisir(texteAide: string, nom: string): Promise<string> {
  const champ = screen.getByPlaceholderText(texteAide) as HTMLInputElement
  fireEvent.click(champ.nextElementSibling as HTMLElement)
  const liste = champ.parentElement!.querySelector('div') as HTMLElement
  fireEvent.click(Array.from(liste.children).find(n => n.textContent?.startsWith(nom)) as HTMLElement)
  await waitFor(() => expect(champ.value).toBe(nom))
  return (champ.closest('tr')!.querySelector(`input[title="${PRIX_LIGNE}"]`) as HTMLInputElement).value
}

formulaireIsoleParTest()

describe('formulaire BTP — prix repris du catalogue', () => {
  it.each([
    ['fourchette : prix à chiffrer', 'Ravalement', ''],
    ['prix unique : repris tel quel', 'Démolition', '100'],
    ['sur devis : prix à chiffrer', 'Diagnostic', ''],
    ['minimum seul : ce prix', 'Terrassement', '80'],
    ['maximum seul : ce prix', 'Enduit', '120'],
  ])('prestation publiée, %s', async (_cas, nom, prix) => {
    monter(PUBLIEES)
    expect(await choisir(CHAMP_PRESTATION, nom)).toBe(prix)
  })

  it.each([
    ['prestation du module à fourchette : prix à chiffrer', CHAMP_PRESTATION, 'Pose de carrelage', ''],
    ['prestation du module à prix unique : repris', CHAMP_PRESTATION, 'Chape', '30'],
    ['matériau à fourchette : prix à chiffrer', CHAMP_MATERIAU, 'Sable', ''],
    ['matériau à prix unique : repris', CHAMP_MATERIAU, 'Ciment', '9'],
  ])('%s', async (_cas, champ, nom, prix) => {
    localStorage.setItem(CLE_MODULE, JSON.stringify(MODULE))
    monter()
    expect(await choisir(champ, nom)).toBe(prix)
  })

  // Le montant d'une demande est celui que le client a lu, TVA comprise (23/12/2026, lib/prix-client.ts) : « Import rapide »
  // en faisait le prix hors taxe, et 120 € annoncés donnaient 144 € de devis.
  it.each([
    ['société française', {}, { price_ht: 120, price_ttc: 180 }, '120,00'],
    ['société portugaise', { language: 'pt' }, { price_ht: 123, price_ttc: 184.5 }, '123,00'],
    ['prestation au seul maximum', {}, { price_ht: 0, price_ttc: 120 }, '120,00'],
  ])('intervention importée, %s : 100 € HT, et le total annoncé au client', (_cas, forme, montants, total) => {
    const { container } = render(<DevisFactureFormBTP artisan={{ ...ARTISAN, ...forme } as ArtisanBasic} services={PUBLIEES} onBack={vi.fn()}
      bookings={[{ id: 'b1', status: 'confirmed', services: { name: 'Ravalement' }, ...montants }]} />)
    fireEvent.change(container.querySelector('option[value="b1"]')!.closest('select')!, { target: { value: 'b1' } })
    const rangee = screen.getByDisplayValue('Ravalement').closest('tr')!
    expect((rangee.querySelector(`input[title="${PRIX_LIGNE}"]`) as HTMLInputElement).value).toBe('100')
    expect(container.querySelector('.dv-resume-row.total')!.textContent).toContain(total)
  })

  // Quantité non donnée par le client : aucun montant annoncé. « Transformer en devis » reprenait le prix d'une unité,
  // « Import rapide » mettait un forfait à 0 €.
  it.each([
    ['prix unique : celui d’une unité', 40, 40, '40'],
    ['fourchette : prix à chiffrer', 40, 55, ''],
  ])('intervention importée sans montant, %s', (_cas, min, max, prix) => {
    const enduit = { id: 's-enduit', name: 'Enduit', description: `[unit:m²|min:${min}|max:${max}]`, price_ht: min, price_ttc: max }
    const { container } = render(<DevisFactureFormBTP artisan={ARTISAN} services={[enduit]} onBack={vi.fn()}
      bookings={[{ id: 'b1', status: 'confirmed', service_id: 's-enduit', services: { name: 'Enduit' }, price_ht: 0, price_ttc: 0 }]} />)
    fireEvent.change(container.querySelector('option[value="b1"]')!.closest('select')!, { target: { value: 'b1' } })
    const rangee = screen.getByDisplayValue('Enduit').closest('tr')!
    expect((rangee.querySelector(`input[title="${PRIX_LIGNE}"]`) as HTMLInputElement).value).toBe(prix)
    expect(rangee.querySelector('select')!.value).toBe('m2')
  })

  // Même règle que « Faire un devis » dans l'agenda (montantEstUnTotal) : le devis promettait « 1 forfait à 45 € » pour un
  // travail que le client avait lu à 45 € l'heure (relecture du 23/12/2026).
  it.each([
    ['au prix d’une heure', 'h', 54, 'h', '45'],
    ['au prix d’une heure, unité écrite en entier', 'heure', 54, 'h', '45'],
    ['au prix d’un m²', 'm²', 54, 'm2', '45'],
    ['au total de 50 m²', 'm²', 2700, 'f', '2250'],
  ])('intervention importée %s : unité du catalogue, forfait pour un total', (_cas, unite, montant, unit, prix) => {
    const prestation = { id: 's-unite', name: 'Main d’œuvre', description: `[unit:${unite}|min:45|max:45]`, price_ht: 45, price_ttc: 45 }
    const { container } = render(<DevisFactureFormBTP artisan={{ ...ARTISAN, legal_form: 'SAS' } as ArtisanBasic} services={[prestation]} onBack={vi.fn()}
      bookings={[{ id: 'b1', status: 'confirmed', client_id: 'client-1', service_id: 's-unite', services: { name: 'Main d’œuvre' }, price_ht: montant, price_ttc: montant }]} />)
    fireEvent.change(container.querySelector('option[value="b1"]')!.closest('select')!, { target: { value: 'b1' } })
    const rangee = screen.getByDisplayValue('Main d’œuvre').closest('tr')!
    expect(rangee.querySelector('select')!.value).toBe(unit)
    expect((rangee.querySelector(`input[title="${PRIX_LIGNE}"]`) as HTMLInputElement).value).toBe(prix)
  })

  it('listes : le prix repris par la ligne, sinon la fourchette ; rien pour une prestation sur devis', () => {
    localStorage.setItem(CLE_MODULE, JSON.stringify(MODULE))
    monter(PUBLIEES)
    expect(ouvrirListe(CHAMP_PRESTATION)).toEqual([
      'Ravalement — 80,00 € – 120,00 €', 'Démolition — 100,00 €', 'Diagnostic', 'Terrassement — 80,00 €', 'Enduit — 120,00 €',
      'Pose de carrelage — 40,00 € – 55,00 €', 'Chape — 30,00 €',
    ])
    expect(ouvrirListe(CHAMP_MATERIAU)).toEqual(['Sable — 25,00 € – 35,00 €', 'Ciment — 9,00 €'])
  })
})

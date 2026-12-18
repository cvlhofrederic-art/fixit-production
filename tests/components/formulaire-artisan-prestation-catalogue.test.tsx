// Choix d'une prestation du catalogue dans le formulaire artisan (components/DevisFactureForm.tsx), règle du 18/12/2026
// (« fait au mieux » de Frédéric), la même que les lignes préremplies (lib/devis-prerempli.ts, PR #1009). Le catalogue
// enregistre une fourchette (étiquette [unit|min|max] de la description, minimum dans price_ht, maximum dans price_ttc) :
// un prix unique est repris tel quel, avec ou sans TVA ; une fourchette ou « sur devis » reste à chiffrer (0). Le menu
// montre ce prix, sinon la fourchette, sinon « Sur devis ». Avant : le minimum était pris comme prix HT avec la TVA, le
// maximum comme prix sans TVA, et le menu montrait le minimum (« 0 € » pour une prestation sur devis).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import type { ArtisanBasic, ServiceBasic } from '@/lib/devis-types'
import { formatPrice } from '@/lib/utils'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureForm from '@/components/DevisFactureForm'

const ARTISAN = { id: 'art-catalogue-prix', company_name: 'Jardins Exemple', email: 'contact@jardins.test' } as unknown as ArtisanBasic
const PRIX_LIGNE = 'Prix unitaire HT — jusqu\'à 4 décimales (norme étude de prix)'
const MENU = 'devis.selectMotif'

// Prestations telles que l'écran des prestations les enregistre (hooks/dashboard/useServices.ts).
const prestation = (id: string, name: string, min: number, max: number): ServiceBasic => ({
  id, name, description: `[unit:forfait|min:${min}|max:${max}] [scope:mo]`, price_ht: min, price_ttc: max, duration_minutes: 60,
})
const CATALOGUE = [
  prestation('s-fourchette', 'Élagage', 80, 120),
  prestation('s-unique', 'Débouchage', 100, 100),
  prestation('s-sur-devis', 'Recherche de fuite', 0, 0),
  prestation('s-minimum', 'Tonte', 80, 0),
  prestation('s-maximum', 'Taille de haies', 0, 120),
]

/** Devis à une ligne vide : le menu des prestations du catalogue y est proposé. */
const monter = (tvaEnabled: boolean) => render(
  <DevisFactureForm artisan={ARTISAN} services={CATALOGUE} bookings={[]} onBack={vi.fn()} initialData={{
    docType: 'devis', clientName: 'Dupont', tvaEnabled,
    lines: [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tvaEnabled ? 20 : 0, totalHT: 0 }],
  } as never} />,
)

/** Choisit la prestation dans le menu et rend le prix unitaire de la ligne, une fois la ligne remplie. */
async function choisir(serviceId: string): Promise<string> {
  const { name } = CATALOGUE.find(s => s.id === serviceId) as ServiceBasic
  fireEvent.change(screen.getByDisplayValue(MENU), { target: { value: serviceId } })
  // La ligne n'est écrite qu'après la lecture des étapes du motif : son titre d'abord, puis son prix.
  await screen.findByDisplayValue(name)
  return (screen.getByTitle(PRIX_LIGNE) as HTMLInputElement).value
}

beforeEach(() => {
  localStorage.clear()
  // Étapes du motif (/api/service-etapes) et fiche de l'entreprise : aucune.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('formulaire artisan — prestation choisie dans le catalogue', () => {
  describe.each([['avec TVA', true], ['sans TVA', false]])('%s', (_titre, tvaEnabled) => {
    it.each([
      ['fourchette : prix à chiffrer', 's-fourchette', ''],
      ['prix unique : repris tel quel', 's-unique', '100'],
      ['sur devis : prix à chiffrer', 's-sur-devis', ''],
      ['minimum seul : ce prix', 's-minimum', '80'],
      ['maximum seul : ce prix', 's-maximum', '120'],
    ])('%s', async (_cas, serviceId, prix) => {
      monter(tvaEnabled)
      expect(await choisir(serviceId)).toBe(prix)
    })
  })

  it('menu : le prix repris par la ligne, sinon la fourchette, sinon « Sur devis »', () => {
    monter(true)
    const menu = screen.getByDisplayValue(MENU) as HTMLSelectElement
    expect(Array.from(menu.options).map(o => o.textContent)).toEqual([
      MENU,
      `Élagage - ${formatPrice(80)} – ${formatPrice(120)}`,
      `Débouchage - ${formatPrice(100)}`,
      'Recherche de fuite - proDash.onQuote',
      `Tonte - ${formatPrice(80)}`,
      `Taille de haies - ${formatPrice(120)}`,
      'devis.freeEntry',
    ])
  })
})

// Choix d'une prestation du catalogue dans le formulaire artisan (components/DevisFactureForm.tsx), règle du 18/12/2026
// (« fait au mieux » de Frédéric), la même que les lignes préremplies (lib/devis-prerempli.ts, PR #1009). Le catalogue
// enregistre une fourchette (étiquette [unit|min|max] de la description, minimum dans price_ht, maximum dans price_ttc) :
// un prix unique est repris tel quel, avec ou sans TVA ; une fourchette ou « sur devis » reste à chiffrer (0). Le menu
// montre ce prix, sinon la fourchette, sinon « Sur devis ». Avant : le minimum était pris comme prix HT avec la TVA, le
// maximum comme prix sans TVA, et le menu montrait le minimum (« 0 € » pour une prestation sur devis).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { ArtisanBasic, ServiceBasic } from '@/lib/devis-types'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'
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

formulaireIsoleParTest()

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

  // La fiche publique enregistre 0 quand le client ne donne pas la quantité (22/12/2026) : le prix d'une unité partait.
  // Une demande repart du bas de son estimation, comme « Transformer en devis » (23/12/2026) : ce bouton prenait le haut.
  const demande = (price_ht: number, price_ttc: number) => ({ client_id: 'client-1', price_ht, price_ttc })
  it.each([
    ['demande sans montant, prix unique au catalogue : ce prix', 's-au-metre', demande(0, 0), '25', 'm² — Mètre carré', false],
    ['demande sans montant, prix unique au catalogue, avec TVA : ce prix, hors taxe', 's-au-metre', demande(0, 0), '25', 'm² — Mètre carré', true],
    ['demande sans montant, fourchette au catalogue : à chiffrer', 's-fourchette', demande(0, 0), '', 'f — Forfait', false],
    ['demande au total de 10 m² : son minimum, au forfait', 's-facade', demande(250, 400), '250', 'f — Forfait', false],
    ['demande au total de 50 m², avec TVA : ce total sans elle, au forfait', 's-au-metre', demande(1200, 1200), '1000', 'f — Forfait', true],
    ['demande au prix de la prestation : son minimum, à l’unité', 's-facade', demande(25, 40), '25', 'm² — Mètre carré', false],
    ['demande au prix de la prestation, avec TVA : le prix saisi, à l’unité', 's-facade', demande(30, 48), '25', 'm² — Mètre carré', true],
    ['demande à l’heure, tarif changé depuis : son prix, à l’heure', 's-a-l-heure', demande(60, 60), '60', 'h — Heure', false],
    ['rendez-vous saisi par le pro, tarif changé depuis : son prix, à l’unité', 's-au-metre', { price_ht: 20, price_ttc: 20 }, '20', 'm² — Mètre carré', false],
  ])('« Importer une intervention », %s', async (_cas, service_id, rendezVous, prix, unite, tvaEnabled) => {
    const catalogue = [...CATALOGUE,
      { ...prestation('s-au-metre', 'Peinture', 25, 25), description: '[unit:m2|min:25|max:25]' },
      { ...prestation('s-facade', 'Façade', 25, 40), description: '[unit:m2|min:25|max:40]' },
      { ...prestation('s-a-l-heure', 'Dépannage', 65, 65), description: '[unit:heure|min:65|max:65]' }]
    const { name } = catalogue.find(s => s.id === service_id) as ServiceBasic
    // Avec TVA, une société : son catalogue est hors taxe, et le client le lit TVA comprise.
    const fiche = { ...ARTISAN, legal_form: tvaEnabled ? 'SARL' : 'EI' } as ArtisanBasic
    render(<DevisFactureForm artisan={fiche} services={catalogue} onBack={vi.fn()} initialData={{ docType: 'devis', tvaEnabled } as never}
      bookings={[{ id: 'b1', status: 'confirmed', service_id, services: { name }, ...rendezVous }]} />)
    const menu = screen.getByDisplayValue('devis.quickImportPlaceholder') as HTMLSelectElement
    // Le menu montre le montant dont repart le devis, s'il y en a un.
    expect(menu.options[1].textContent?.split(' – ')[2]).toBe(rendezVous.price_ht ? formatPrice(rendezVous.price_ht) : undefined)
    fireEvent.change(menu, { target: { value: 'b1' } })
    // L'intitulé va aussi dans le titre du document.
    await screen.findAllByDisplayValue((valeur) => valeur.startsWith(name))
    expect((screen.getByTitle(PRIX_LIGNE) as HTMLInputElement).value).toBe(prix)
    const rangee = screen.getByTitle(PRIX_LIGNE).closest('tr') as HTMLElement
    expect(within(rangee).getByDisplayValue(unite)).toBeInTheDocument()
  })

  // Le client a lu 120 € : la TVA activée après l'import s'y ajoutait (144 €).
  it('« Importer une intervention », puis TVA activée : le devis reste au montant annoncé', async () => {
    render(<DevisFactureForm artisan={ARTISAN} services={CATALOGUE} onBack={vi.fn()} initialData={{ docType: 'devis', tvaEnabled: false } as never}
      bookings={[{ id: 'b1', status: 'confirmed', service_id: 's-unique', services: { name: 'Débouchage' }, ...demande(120, 120) }]} />)
    fireEvent.change(screen.getByDisplayValue('devis.quickImportPlaceholder'), { target: { value: 'b1' } })
    await screen.findAllByDisplayValue('Débouchage')
    const prix = () => (screen.getByTitle(PRIX_LIGNE) as HTMLInputElement).value
    expect(prix()).toBe('120')
    fireEvent.click(screen.getByText('devis.taxDisabled').closest('.encadre-doux')!.querySelector('button')!)
    expect(prix()).toBe('100')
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

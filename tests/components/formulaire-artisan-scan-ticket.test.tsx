/**
 * Ticket de caisse scanné depuis le formulaire de l'artisan (components/DevisFactureForm.tsx), défaut corrigé le
 * 28/12/2026 : le serveur refusait chaque photo, et les prix TTC du ticket entraient dans la colonne hors taxes, la TVA
 * comptait deux fois. Le client paie le même prix que l'artisan ait la TVA ou non ; il suit le bouton TVA du document.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async () => {
  const { traductions } = await import('../helpers/mocks-formulaires-devis')
  return { ...traductions(), useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }), useLocale: () => etat.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async (url: string) => new Response(url.includes('/api/receipt-scan') ? JSON.stringify({ result: {
    store: 'Matériaux du Banc', date: '2026-12-28', totalTTC: 46, confidence: 'haute',
    lines: [
      { name: 'Ciment', qty: 3, unit: 'sac', unitPrice: 10, totalPrice: 30 },
      { name: 'Membrane', qty: 4, unit: 'm²', unitPrice: 4, totalPrice: 16 },
    ],
  } }) : '[]', { status: 200 })),
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureForm from '@/components/DevisFactureForm'

const ARTISAN = { id: 'art-scan', company_name: 'Jardins Exemple', email: 'contact@jardins.test' } as unknown as ArtisanBasic
const MOTS = {
  fr: { scanner: /Scanner ticket/, ajouter: 'Injecter 2 articles dans le devis' },
  pt: { scanner: /Digitalizar talão/, ajouter: 'Adicionar 2 artigos ao orçamento' },
}
/** Prix des lignes remplies : un devis neuf s'ouvre avec une ligne vide, que le document imprimé ignore. */
const prixDesLignes = () => screen.getAllByTitle(/^Prix unitaire HT/).map((champ) => (champ as HTMLInputElement).value).filter(Boolean)
const uniteDesLignes = (conteneur: HTMLElement) => ['sac', 'm2'].map((unite) => conteneur.querySelectorAll(`option[value="${unite}"]:checked`).length)

/** Formulaire vide, avec ou sans TVA ; un ticket y est scanné et ses deux articles ajoutés. */
async function scanner(locale: 'fr' | 'pt', tvaEnabled: boolean) {
  etat.locale = locale
  localStorage.setItem(`fixit_devis_template_${ARTISAN.id}`, JSON.stringify({ tvaEnabled }))
  const { container } = render(<DevisFactureForm artisan={ARTISAN} services={[]} bookings={[]} onBack={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: MOTS[locale].scanner }))
  const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'ticket.jpg', { type: 'image/jpeg' })
  const champ = container.querySelector('.bg-white.rounded-2xl input[type="file"]') as HTMLInputElement
  fireEvent.change(champ, { target: { files: [photo] } })
  fireEvent.click(await screen.findByRole('button', { name: MOTS[locale].ajouter }))
  return container
}

formulaireIsoleParTest()
beforeEach(() => { etat.locale = 'fr' })

describe('formulaire artisan — ticket scanné', () => {
  it.each([
    ['fr', ['9,58', '3,83'], ['11,5', '4,6']],
    ['pt', ['9,35', '3,74'], ['11,5', '4,6']],
  ] as const)('%s, avec TVA : prix hors taxes ; TVA retirée ensuite, le client paie toujours le même prix', async (locale, horsTaxes, payes) => {
    const conteneur = await scanner(locale, true)
    expect(prixDesLignes()).toEqual(horsTaxes)
    expect(uniteDesLignes(conteneur)).toEqual([1, 1])
    const boutonTva = conteneur.querySelector('.v22-toggle-on') as HTMLElement
    fireEvent.click(boutonTva)
    expect(prixDesLignes()).toEqual(payes)
  })

  it('sans TVA (franchise) : la TVA du ticket reste dans le prix', async () => {
    await scanner('fr', false)
    expect(prixDesLignes()).toEqual(['11,5', '4,6'])
  })
})

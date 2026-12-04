// Formulaire de devis artisan (components/DevisFactureForm.tsx), 03/12/2026, « Corrige côté artisan » : le champ du début
// des travaux d'un devis (« Date début prestation ») et son aide étaient écrits en dur en français, même sur /pt. Ils
// passent par les traductions (locales/fr.json, locales/pt.json, clés devis.startDate et devis.startDateHint), lues ici
// telles qu'elles sont livrées. Données fictives.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'

const langue = vi.hoisted(() => ({ locale: 'pt' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async () => {
  const dictionnaires = { fr: (await import('@/locales/fr.json')).default, pt: (await import('@/locales/pt.json')).default }
  const traduire = (cle: string) => {
    let valeur: unknown = dictionnaires[langue.locale]
    for (const morceau of cle.split('.')) valeur = (valeur as Record<string, unknown> | undefined)?.[morceau]
    return typeof valeur === 'string' ? valeur : cle
  }
  return { useTranslation: () => ({ t: traduire, locale: langue.locale }), useLocale: () => langue.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())

import DevisFactureForm from '@/components/DevisFactureForm'

const ARTISAN = { id: 'art-debut', company_name: 'Artisan Exemple', email: 'contact@artisan.test' } as unknown as ArtisanBasic
const monter = () => render(<DevisFactureForm artisan={ARTISAN} services={[]} bookings={[]} onBack={vi.fn()} initialData={{ docType: 'devis' } as never} />)

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('début des travaux d\'un devis artisan', () => {
  it('traductions livrées : français inchangé, portugais ajouté', () => {
    expect(fr.devis.startDate).toBe('Date début prestation')
    expect(fr.devis.startDateHint).toBe('Optionnelle — apparaîtra sur le PDF')
    expect(pt.devis.startDate).toBe('Início dos trabalhos')
    expect(pt.devis.startDateHint).toBe('Opcional — aparece no PDF')
  })

  it('sur /pt : « Início dos trabalhos », aide en portugais, plus aucun texte français', () => {
    langue.locale = 'pt'
    const { container } = monter()
    expect(screen.getByLabelText('Início dos trabalhos')).toHaveAttribute('type', 'date')
    expect(screen.getByText('Opcional — aparece no PDF')).toBeInTheDocument()
    expect(container.textContent).not.toContain('Date début prestation')
    expect(container.textContent).not.toContain('apparaîtra sur le PDF')
  })

  it('sur /fr : libellé et aide d\'avant', () => {
    langue.locale = 'fr'
    monter()
    expect(screen.getByLabelText('Date début prestation')).toHaveAttribute('type', 'date')
    expect(screen.getByText('Optionnelle — apparaîtra sur le PDF')).toBeInTheDocument()
  })
})

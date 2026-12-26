// tests/components/motifs-prix-hors-taxe.test.tsx
//
// Prestations de l'artisan (components/dashboard/MotifsSection.tsx), décision de Frédéric du 23/12/2026
// (lib/prix-client.ts) : un professionnel qui facture la TVA saisit hors taxe, et ses clients lisent le prix TVA comprise ;
// sans TVA, le prix saisi est le prix final. L'écran ne disait ni l'un ni l'autre, et la partie Matériaux partait toujours
// sans TVA : elle cherchait le régime dans des réglages que seule une société BTP enregistre.
import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n/context'
import { getCleanDescription, getPriceRangeLabel, getPricingUnit } from '@/lib/service-utils'
import type { Artisan, Service } from '@/lib/types'
import MotifsSection from '@/components/dashboard/MotifsSection'

type Proprietes = React.ComponentProps<typeof MotifsSection>

const prestation = (id: string, name: string, description: string, price_ht: number, price_ttc: number) => (
  { id, artisan_id: 'fiche-1', name, description, price_ht, price_ttc, duration_minutes: 60, active: true } as Service
)
const SERVICES = [
  prestation('s1', 'Pose de parquet', '[unit:m2|min:100|max:150] [scope:mo]', 100, 150),
  prestation('s2', 'Recherche de fuite', '[unit:forfait|min:0|max:0] [scope:mo]', 0, 0),
]
const FORMULAIRE: Proprietes['motifForm'] = {
  name: 'Pose de parquet', description: '', duration_minutes: '', price_min: 100, price_max: 150, pricing_unit: 'm2',
  validation_auto: false, delai_minimum_heures: 0, scope: 'mo', cost_ht: 10, margin_pct: 50,
}

/** Texte de l'écran, formulaire ouvert. */
async function ecran(langue: 'fr' | 'pt', forme: object, formulaire: Partial<Proprietes['motifForm']> = {}, orgRole: Proprietes['orgRole'] = 'artisan') {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
  const proprietes: Proprietes = {
    services: SERVICES, showMotifModal: true, setShowMotifModal: vi.fn(), editingMotif: null, motifForm: { ...FORMULAIRE, ...formulaire },
    setMotifForm: vi.fn(), savingMotif: false, openNewMotif: vi.fn(), openEditMotif: vi.fn(), saveMotif: vi.fn(),
    toggleMotifActive: vi.fn(), deleteMotif: vi.fn(),
    getPriceRangeLabel: (s: Service) => getPriceRangeLabel(s, langue === 'pt' ? 'Sob orçamento' : 'Sur devis'), getPricingUnit, getCleanDescription,
    orgRole, artisan: { id: 'fiche-1', user_id: 'compte-1', ...forme } as Artisan,
  }
  await act(async () => {
    render(<LanguageProvider initialLocale={langue}><MotifsSection {...proprietes} /></LanguageProvider>)
  })
  return document.body.textContent ?? ''
}

afterEach(() => vi.unstubAllGlobals())

describe('prestations de l’artisan : prix hors taxe ou prix final', () => {
  it.each([
    ['société en France', 'fr' as const, { legal_form: 'SARL', language: 'fr' }, {
      liste: '100 – 150€/m² HT', surDevis: 'Sur devis', libelle: 'Fourchette de prix HT (€/m²)',
      note: 'Prix hors taxe : vos clients lisent 120 – 180€/m² TTC (TVA de 20 % comprise).',
    }],
    ['société au Portugal', 'pt' as const, { legal_form: 'Lda', language: 'pt' }, {
      liste: '100 a 150 €/m² s/ IVA', surDevis: 'Sob orçamento', libelle: 'Faixa de preços s/ IVA (€/m²)',
      note: 'Preço sem IVA: os seus clientes veem 123 a 184,50 €/m² com IVA incluído (23%).',
    }],
    ['sans TVA en France', 'fr' as const, { legal_form: 'EI', language: 'fr' }, {
      liste: '100 – 150€/m²', surDevis: 'Sur devis', libelle: 'Fourchette de prix (€/m²)',
      note: 'Prix final : c\'est ce que votre client paie, sans TVA ajoutée.',
    }],
    ['sans TVA au Portugal', 'pt' as const, { legal_form: 'Empresário em Nome Individual', language: 'pt' }, {
      liste: '100 a 150 €/m²', surDevis: 'Sob orçamento', libelle: 'Faixa de preços (€/m²)',
      note: 'Preço final: é o que o cliente paga, sem IVA a acrescentar.',
    }],
  ])('%s', async (_cas, langue, forme, lu) => {
    const texte = await ecran(langue, forme)
    expect(screen.getAllByRole('cell').map((cellule) => cellule.textContent)).toEqual(expect.arrayContaining([lu.liste, lu.surDevis]))
    expect(texte).toContain(lu.libelle)
    expect(texte).toContain(lu.note)
  })

  it('aucun prix saisi : la note reste, sans montant', async () => {
    expect(await ecran('fr', { legal_form: 'SARL', language: 'fr' }, { price_min: '', price_max: '' }))
      .toContain('Prix hors taxe : vos clients lisent le prix TTC (TVA de 20 % comprise).')
  })

  it('frais divers, à usage interne : hors taxe, sans parler du client', async () => {
    const texte = await ecran('fr', { legal_form: 'SARL', language: 'fr' }, { scope: 'frais' })
    expect(texte).toContain('Fourchette de prix HT (€/m²)')
    expect(texte).not.toContain('vos clients lisent')
  })

  it.each([
    ['société : la TVA s’ajoute au prix de vente', { legal_form: 'SARL', language: 'fr' }, 'Prix de vente HT'],
    ['sans TVA', { legal_form: 'EI', language: 'fr' }, 'Franchise en base — art. 293 B du CGI'],
  ])('matériaux, %s', async (_cas, forme, lu) => {
    expect(await ecran('fr', forme, { scope: 'mat' })).toContain(lu)
  })

  it('les autres espaces professionnels gardent leur écran', async () => {
    const texte = await ecran('fr', { legal_form: 'SARL', language: 'fr' }, {}, 'pro_gestionnaire')
    expect(texte).toContain('Fourchette de prix (€/m²)')
    expect(texte).not.toMatch(/HT|TTC/)
  })
})

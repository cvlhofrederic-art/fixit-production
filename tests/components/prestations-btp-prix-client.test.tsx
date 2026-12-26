// tests/components/prestations-btp-prix-client.test.tsx
//
// Prestations de la société BTP (components/dashboard/PrestationsBTPSection.tsx) : la colonne « Prix TTC » doit dire le prix
// que le client lit sur la fiche publique (décision de Frédéric du 23/12/2026, lib/prix-client.ts). Elle suivait la langue
// de l'écran, pas le pays de la société, et arrondissait à l'euro : 185 € pour 184,50 €, et 13 € HT pour 12,50 € saisis.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'
import type { Artisan } from '@/lib/types'

const h = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => h.locale }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import PrestationsBTPSection from '@/components/dashboard/PrestationsBTPSection'

formulaireIsoleParTest()

describe('prestations de la société BTP : prix hors taxe saisi, prix lu par le client', () => {
  it.each([
    ['société française', 'fr', { legal_form: 'SAS', language: 'fr' }, [100, 150], '100 € – 150 € / m²', '120 € – 180 € / m²'],
    ['société portugaise', 'pt', { legal_form: 'Lda', language: 'pt' }, [100, 150], '100 € a 150 € / m²', '123 € a 184,50 € / m²'],
    ['société portugaise, écran en français', 'fr', { legal_form: 'Lda', language: 'pt' }, [100, 150], '100 € – 150 € / m²', '123 € – 184,50 € / m²'],
    ['prix saisi avec des centimes', 'fr', { legal_form: 'SAS', language: 'fr' }, [12.5, 12.5], '12,50 € / m²', '15 € / m²'],
    ['TVA qui tombe sur un demi-centime', 'pt', { legal_form: 'Lda', language: 'pt' }, [29.5, 57.5], '29,50 € a 57,50 € / m²', '36,29 € a 70,73 € / m²'],
    ['coopérative portugaise', 'pt', { legal_form: 'Cooperativa', language: 'pt' }, [100, 100], '100 € / m²', '123 € / m²'],
    // Limite connue : sans forme juridique, la fiche publique ne sait pas que la société facture la TVA. La colonne dit ce que
    // le client y lit. L'inscription écrit la forme (lib/profil-societe-inscription.ts).
    ['sans forme juridique : le prix de sa fiche publique', 'fr', { legal_form: '', language: 'fr' }, [100, 100], '100 € / m²', '100 € / m²'],
  ])('%s', (_cas, locale, forme, [min, max], horsTaxe, client) => {
    h.locale = locale
    localStorage.setItem('fixit_prestations_btp_v5_fiche-btp', JSON.stringify([
      { id: 1, name: 'Dalle', type: 'prest', lot: 'gros_oeuvre', unit: 'm²', price: { min, max }, supabase_id: 'svc-1' },
    ]))
    render(<PrestationsBTPSection artisan={{ id: 'fiche-btp', user_id: 'compte-btp', company_name: 'BATIR TEST', ...forme } as Artisan} orgRole="pro_societe" />)
    const cellules = [...screen.getByText('Dalle').closest('tr')!.cells].map((cellule) => cellule.textContent)
    expect(cellules.slice(2, 4)).toEqual([horsTaxe, client])
  })
})

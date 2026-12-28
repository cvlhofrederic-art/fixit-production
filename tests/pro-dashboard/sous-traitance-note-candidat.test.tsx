/**
 * « Recruter sous-traitants » (components/dashboard/SousTraitanceOffresSection.tsx, société BTP), 26/12/2026 : la note 0 d'un
 * candidat sans avis s'écrivait telle quelle, un « 0 » collé à sa ville (« Marseille0 »). Données fictives.
 */
import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }) } } }))

import SousTraitanceOffresSection from '@/components/dashboard/SousTraitanceOffresSection'

const OFFRE = { id: 'o1', title: 'Carrelage', category: 'autre', mission_type: 'mission_complete', status: 'open', candidatures_count: 1, created_at: '2026-12-01T09:00:00Z' }

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['note 0, sans avis', 0, 'Marseille'],
  ['note 4.6', 4.6, 'Marseille · ⭐ 4.6'],
])('candidat, %s', async (_cas, rating_avg, attendu) => {
  const candidat = { id: 'c1', status: 'pending', price: 6500, artisan_company_name: 'Atelier Exemple', created_at: '2026-12-02T09:00:00Z', profile: { city: 'Marseille', rating_avg } }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('offer_id=') ? { candidatures: [candidat] } : { offers: [OFFRE] })))
  const props = { artisan: { id: 'art-1', user_id: 'usr-1', company_name: 'Société Exemple' }, orgRole: 'pro_societe' }
  render(<SousTraitanceOffresSection {...(props as unknown as ComponentProps<typeof SousTraitanceOffresSection>)} />)

  fireEvent.click(await screen.findByRole('button', { name: /Voir candidats/ }, { timeout: 5000 }))
  expect((await screen.findByText('Atelier Exemple')).nextElementSibling?.textContent).toBe(attendu)
})

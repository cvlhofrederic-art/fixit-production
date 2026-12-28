// Devis ou facture auquel on joint un rapport confirmé avec Fixy avant le 26/12/2026 : ses travaux sont rangés en un seul
// texte. Le formulaire de l'artisan les lisait comme une liste et tombait en entier, la saisie avec ; celui de la société
// BTP annonçait « 0 travaux réalisés ». L'écran Rapports : tests/components/rapports-fixy-travaux.test.tsx.
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureForm from '@/components/DevisFactureForm'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

const FICHE = { id: 'fiche-rapport', company_name: 'Exemple', email: 'contact@exemple.test', language: 'fr' } as unknown as ArtisanBasic
const RAPPORT = { id: 'rapport_1', rapportNumber: 'RAP-2026-001', motif: 'Fuite salle de bain', status: 'termine', travaux: 'Réparation fuite\nJoints changés' }

formulaireIsoleParTest()

it.each([
  ['artisan', DevisFactureForm, '2 travaux'],
  ['société BTP', DevisFactureFormBTP, '2 travaux réalisés'],
])('%s : le rapport joint s’affiche, ses travaux comptés un par ligne', (_espace, Formulaire, attendu) => {
  localStorage.setItem(`fixit_rapports_${FICHE.id}`, JSON.stringify([RAPPORT]))
  render(<Formulaire artisan={FICHE} services={[]} bookings={[]} onBack={vi.fn()} />)
  const choix = screen.getByRole('option', { name: /RAP-2026-001/ }).closest('select') as HTMLSelectElement
  fireEvent.change(choix, { target: { value: RAPPORT.id } })
  expect(screen.getByText(attendu)).toBeInTheDocument()
})

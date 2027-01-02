// RIB du formulaire de devis et de facture BTP (components/DevisFactureFormBTP.tsx) et cases « Afficher sur les devis » /
// « Afficher sur les factures » de Mon profil. Jusqu'au 26/12/2026, ces cases étaient enregistrées mais aucun document ne
// les lisait : l'IBAN s'imprimait partout, et le formulaire annonçait qu'il serait ajouté.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'

const ecran = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async () => ({
  ...(await import('../helpers/mocks-formulaires-devis')).traductions(),
  useTranslation: () => ({ t: (cle: string) => cle, locale: ecran.langue }),
  useLocale: () => ecran.langue,
}))
vi.mock('@/lib/supabase', async () => {
  const { supabase } = (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur()
  supabase.auth.getSession = vi.fn().mockResolvedValue({ data: { session: { access_token: 'jeton' } } })
  return { supabase }
})
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

const SOCIETE = { id: 'btp-rib', company_name: 'BATIR EXEMPLE SAS', email: 'contact@batir.test', language: 'fr' }
const VIREMENT = { type: 'virement', actif: true, iban: 'IBAN-EXEMPLE', bic: 'BIC-EXEMPLE' }
const AJOUTE = 'Le RIB sera ajouté automatiquement au pied du PDF (depuis vos paramètres entreprise).'
const MASQUE = 'Le RIB ne sera pas ajouté : son affichage est décoché dans Mon profil.'

/** RIB du brouillon enregistré tout seul par le formulaire : le devis et la facture sont deux documents. */
const ribEnregistre = (docType = 'devis') =>
  (JSON.parse(localStorage.getItem(`fixit_drafts_${SOCIETE.id}`) || '[]') as Array<{ docType: string; iban?: string }>).find((d) => d.docType === docType)?.iban

const ouvrir = (cases: Record<string, unknown>) => {
  vi.stubGlobal('fetch', vi.fn(async (adresse: string) => Response.json(
    String(adresse).startsWith('/api/artisan-payment-info') ? { paiement_modes: [VIREMENT], ...cases } : {},
  )))
  render(<DevisFactureFormBTP artisan={SOCIETE as unknown as ArtisanBasic} services={[]} bookings={[]} onBack={vi.fn()} initialData={{ docType: 'devis', clientName: 'Client Exemple' } as never} />)
}

beforeEach(() => {
  localStorage.clear()
  ecran.langue = 'fr'
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('formulaire BTP : le RIB suit les cases de Mon profil', () => {
  it('cases cochées : le RIB est enregistré, et annoncé', async () => {
    ouvrir({ paiement_mention_devis: true, paiement_mention_facture: true })
    await waitFor(() => expect(ribEnregistre()).toBe('IBAN-EXEMPLE'), { timeout: 5000 })
    expect(screen.getByText(AJOUTE)).toBeInTheDocument()
  })

  it('« Afficher sur les devis » décochée : le devis part sans RIB et le dit ; en facture, le RIB revient', async () => {
    ouvrir({ paiement_mention_devis: false, paiement_mention_facture: true })
    expect(await screen.findByText(MASQUE)).toBeInTheDocument()
    await waitFor(() => expect(ribEnregistre()).toBe(''), { timeout: 5000 })

    fireEvent.click(screen.getByRole('button', { name: 'Facture proforma' }))
    expect(screen.getByText(AJOUTE)).toBeInTheDocument()
    await waitFor(() => expect(ribEnregistre('facture')).toBe('IBAN-EXEMPLE'), { timeout: 5000 })
  })

  it('« Afficher sur les factures » décochée : le devis garde son RIB, la facture non', async () => {
    ouvrir({ paiement_mention_devis: true, paiement_mention_facture: false })
    await waitFor(() => expect(ribEnregistre()).toBe('IBAN-EXEMPLE'), { timeout: 5000 })
    fireEvent.click(screen.getByRole('button', { name: 'Facture proforma' }))
    expect(screen.getByText(MASQUE)).toBeInTheDocument()
    await waitFor(() => expect(ribEnregistre('facture')).toBe(''), { timeout: 5000 })
  })

  it('écran en portugais : la phrase est en portugais', async () => {
    ecran.langue = 'pt'
    ouvrir({ paiement_mention_devis: false })
    expect(await screen.findByText('O IBAN não será acrescentado: a sua apresentação está desativada em O meu perfil.')).toBeInTheDocument()
  })
})

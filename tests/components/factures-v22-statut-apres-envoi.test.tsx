// tests/components/factures-v22-statut-apres-envoi.test.tsx — ancienne mise en page des factures (rôles autres
// qu'artisan et BTP : conciergerie, gestionnaire) : une facture payée, remboursée ou en retard ne repasse pas
// « envoyée » (components/dashboard/FacturesSection.tsx, 19/12/2026).
//
// « Marquer envoyée » et « Envoyer par email » l'y ramenaient dans le navigateur, comme la liste V5 avant le
// 02/12/2026 : même garde (STATUTS_APRES_ENVOI). L'e-mail part, le statut ne recule pas. Une facture encore brouillon
// garde le comportement d'avant. Une facture annulée n'est pas dans la liste active (factureDocs).
// Facture émise relue de la base (« pending », la base prime au chargement) : « Envoyée » comme « envoye », comptée
// parmi les envoyées, sans « Marquer envoyée » (comme la liste V5) ; elle était « Non envoyée ». Données fictives.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-listes-documents')).supabaseListes())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
// Ancienne mise en page : isV5 faux (rôles autres qu'artisan et BTP).
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: 'pro_conciergerie', isV5: false, useBtpDesign: false }),
}))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DocumentCancelModal', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/ConfirmDraftDeleteDialog', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/simulations-listes-documents')).telechargementPdfMuet())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import FacturesSection from '@/components/dashboard/FacturesSection'
import { statutsApres } from '../helpers/simulations-listes-documents'

const ARTISAN = { id: 'art-v22-factures', user_id: 'u-1', company_name: 'CONCIERGERIE TEST', email: 'contact@conciergerie.test', phone: '', bio: '' }
const CLE_DOCS = `fixit_documents_${ARTISAN.id}`
const facture = (status: string) => ({
  id: '7a2d3b45-0000-4000-8000-0000000000f1', docNumber: 'FACT-2026-031', docType: 'facture', status,
  clientName: 'Client A', clientEmail: 'client-a@example.com', sentAt: '2026-12-01T09:00:00.000Z',
  lines: [{ id: 1, description: 'Ménage', qty: 1, priceHT: 400, tvaRate: 20, totalHT: 400 }],
})

/** Statuts postérieurs à l'envoi présents dans la liste active, tels que le navigateur (FR) et la base (EN) les écrivent. */
const APRES_ENVOI = ['payee', 'paid', 'rembourse', 'refunded', 'en_retard', 'overdue']

type ProprietesFactures = Parameters<typeof FacturesSection>[0]
function liste(doc: ReturnType<typeof facture> & { paymentDue?: string }) {
  localStorage.setItem(CLE_DOCS, JSON.stringify([doc]))
  const setSavedDocuments = vi.fn()
  render(<FacturesSection {...({
    artisan: ARTISAN, services: [], bookings: [], savedDocuments: [doc], setSavedDocuments,
    showFactureForm: false, setShowFactureForm: vi.fn(),
    convertingDevis: null, setConvertingDevis: vi.fn(), openFactureForm: vi.fn(),
  } as unknown as ProprietesFactures)} />)
  return { setSavedDocuments, ligne: screen.getByText('Client A').closest('tr') as HTMLElement }
}
const documentsDuNavigateur = (): Array<{ status: string; sentAt?: string }> => JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')

let ouvrir: ReturnType<typeof vi.fn>
beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  ouvrir = vi.fn()
  vi.stubGlobal('open', ouvrir)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ancienne mise en page des factures — « Marquer envoyée » et « Envoyer par email »', () => {
  it.each(APRES_ENVOI)('facture « %s » : pas de « Marquer envoyée », et l’e-mail part sans toucher au statut', (statut) => {
    const doc = facture(statut)
    const { setSavedDocuments, ligne } = liste(doc)

    expect(within(ligne).queryByText('proDash.factures.marquerEnvoyee')).toBeNull()
    fireEvent.click(within(ligne).getByText('proDash.factures.envoyerEmail'))

    expect(ouvrir).toHaveBeenCalledTimes(1)
    expect(String(ouvrir.mock.calls[0][0])).toMatch(/^mailto:client-a%40example\.com\?/)
    expect(statutsApres(setSavedDocuments, [doc])).toEqual([statut])
    expect(documentsDuNavigateur()).toEqual([doc])
  })

  it('brouillon : « Marquer envoyée » la passe envoyée (comportement d’avant)', () => {
    const doc = facture('brouillon')
    const { setSavedDocuments, ligne } = liste(doc)

    fireEvent.click(within(ligne).getByText('proDash.factures.marquerEnvoyee'))

    expect(statutsApres(setSavedDocuments, [doc])).toEqual(['envoye'])
    expect(documentsDuNavigateur().map(d => d.status)).toEqual(['envoye'])
  })

  it('brouillon : « Envoyer par email » ouvre le message et la passe envoyée (comportement d’avant)', () => {
    const doc = facture('brouillon')
    const { setSavedDocuments, ligne } = liste(doc)

    fireEvent.click(within(ligne).getByText('proDash.factures.envoyerEmail'))

    expect(ouvrir).toHaveBeenCalledTimes(1)
    expect(statutsApres(setSavedDocuments, [doc])).toEqual(['envoye'])
    expect(documentsDuNavigateur().map(d => d.status)).toEqual(['envoye'])
  })
})

describe('ancienne mise en page des factures — facture émise relue de la base (« pending »)', () => {
  it('« Envoyée », comptée parmi les envoyées, sans « Marquer envoyée » (comme « envoye »)', () => {
    const { ligne } = liste(facture('pending'))

    expect(within(ligne).getByText('proDash.factures.envoyee')).toBeTruthy()
    expect(within(ligne).queryByText('proDash.factures.nonEnvoyee')).toBeNull()
    expect(within(ligne).queryByText('proDash.factures.marquerEnvoyee')).toBeNull()
    expect(screen.getByText('proDash.factures.envoyees').parentElement?.querySelector('.v22-stat-val')?.textContent).toBe('1')
  })

  it('échéance passée : « Échue », comme avant', () => {
    const { ligne } = liste({ ...facture('pending'), paymentDue: '2026-01-15' })

    expect(within(ligne).getByText('proDash.factures.echue')).toBeTruthy()
  })
})

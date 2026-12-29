// tests/components/devis-duplicata-identifiant.test.tsx — le duplicata d'un devis reçoit un identifiant stable (UUID),
// comme tout document neuf (components/dashboard/DevisSection.tsx, 19/12/2026).
//
// « Dupliquer » de l'artisan (liste V5) et « 🔄 » de l'ancienne mise en page donnaient un identifiant horodaté
// (Date.now()). La synchronisation (app/api/devis/sync) ne reconnaît un document à son identifiant que s'il est un
// UUID ; sinon elle le cherche par son numéro, et pouvait réécrire un autre document du compte qui portait le même.
// La société BTP recevait déjà un UUID. Données fictives.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { isStableDocId } from '@/lib/devis-utils'

const role = vi.hoisted(() => ({ valeur: 'artisan' as string, isV5: true }))

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-listes-documents')).supabaseListes())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
// Rôle relu à chaque rendu. Ancienne mise en page (isV5 faux) : rôles autres qu'artisan et BTP (conciergerie…).
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: role.valeur, isV5: role.isV5, useBtpDesign: role.valeur === 'pro_societe' }),
}))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/simulations-listes-documents')).telechargementPdfMuet())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())

import DevisSection from '@/components/dashboard/DevisSection'

const ARTISAN = { id: 'art-duplicata', user_id: 'u-1', company_name: 'BATIR TEST SAS', email: 'contact@batir.test', phone: '', bio: '' }
const DEVIS = {
  id: '6f1c2a34-0000-4000-8000-0000000000e1', docNumber: 'DEV-2026-007', docType: 'devis', status: 'envoye',
  clientName: 'Client A', lines: [{ id: 1, description: 'Travaux', qty: 1, priceHT: 1000, tvaRate: 20, totalHT: 1000 }],
}

type ProprietesDevis = Parameters<typeof DevisSection>[0]
/** Liste du devis ; rend l'espion qui reçoit le document ouvert dans le formulaire. */
function liste() {
  const setConvertingDevis = vi.fn()
  render(<DevisSection {...({
    artisan: ARTISAN, services: [], bookings: [], savedDocuments: [DEVIS], setSavedDocuments: vi.fn(),
    convertingDevis: null, setConvertingDevis,
    showDevisForm: false, setShowDevisForm: vi.fn(), openDevisForm: vi.fn(), convertDevisToFacture: vi.fn(),
  } as unknown as ProprietesDevis)} />)
  return { setConvertingDevis, ligne: screen.getByText('Client A').closest('tr') as HTMLElement }
}
const duplicataOuvert = (espion: ReturnType<typeof vi.fn>) => espion.mock.calls.at(-1)?.[0] as Record<string, unknown>

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  role.valeur = 'artisan'
  role.isV5 = true
})
afterEach(cleanup)

describe('« Dupliquer » : un identifiant stable, distinct du devis copié', () => {
  it.each(['artisan', 'pro_societe'])('liste V5 (%s)', (orgRole) => {
    role.valeur = orgRole
    const { setConvertingDevis, ligne } = liste()

    fireEvent.click(within(ligne).getByText('proDash.devis.dupliquer'))

    const duplicata = duplicataOuvert(setConvertingDevis)
    expect(isStableDocId(duplicata.id)).toBe(true)
    expect(duplicata.id).not.toBe(DEVIS.id)
    expect(duplicata).toMatchObject({ docType: 'devis', isDuplicate: true })
    expect(duplicata).not.toHaveProperty('docNumber')
  })

  it('ancienne mise en page, « 🔄 »', () => {
    role.valeur = 'pro_conciergerie'
    role.isV5 = false
    const { setConvertingDevis, ligne } = liste()

    fireEvent.click(within(ligne).getByTitle('proDash.devis.dupliquerDevis'))

    const duplicata = duplicataOuvert(setConvertingDevis)
    expect(isStableDocId(duplicata.id)).toBe(true)
    expect(duplicata.id).not.toBe(DEVIS.id)
    expect(duplicata).toMatchObject({ docType: 'devis', isDuplicate: true })
  })
})

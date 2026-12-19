// tests/components/devis-v22-badge-statut.test.tsx — ancienne mise en page des devis (rôles autres qu'artisan et
// BTP : conciergerie, gestionnaire) : un devis parti chez le client est dit « Envoyé » (components/dashboard/
// DevisSection.tsx, 19/12/2026).
//
// Le badge et les compteurs ne connaissaient que « envoye » du navigateur : un devis relu de la base (« sent »),
// signé, accepté ou refusé était dit « Non envoyé », et « ✅ Marquer envoyé » restait proposé sur un devis « sent ».
// Mêmes statuts « après envoi » que les boutons (STATUTS_DEVIS_APRES_ENVOI). Mêmes libellés qu'avant, aucun nouveau
// texte. Un brouillon reste « Non envoyé ». Données fictives.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-listes-documents')).supabaseListes())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
// Ancienne mise en page : isV5 faux (rôles autres qu'artisan et BTP).
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: 'pro_conciergerie', isV5: false, useBtpDesign: false }),
}))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/simulations-listes-documents')).telechargementPdfMuet())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())

import DevisSection from '@/components/dashboard/DevisSection'

const ARTISAN = { id: 'art-v22-badge', user_id: 'u-1', company_name: 'CONCIERGERIE TEST', email: 'contact@conciergerie.test', phone: '', bio: '' }
const devis = (status: string, clientName = 'Client A', n = 1) => ({
  id: `8b3e4c56-0000-4000-8000-00000000000${n}`, docNumber: `DEV-2026-04${n}`, docType: 'devis', status, clientName,
  clientEmail: 'client@example.com', sentAt: status === 'brouillon' || status === 'draft' ? undefined : '2026-12-01T09:00:00.000Z',
  lines: [{ id: 1, description: 'Ménage', qty: 1, priceHT: 400, tvaRate: 20, totalHT: 400 }],
})

type ProprietesDevis = Parameters<typeof DevisSection>[0]
function liste(docs: Array<ReturnType<typeof devis>>) {
  localStorage.setItem(`fixit_documents_${ARTISAN.id}`, JSON.stringify(docs))
  render(<DevisSection {...({
    artisan: ARTISAN, services: [], bookings: [], savedDocuments: docs, setSavedDocuments: vi.fn(),
    convertingDevis: null, setConvertingDevis: vi.fn(),
    showDevisForm: false, setShowDevisForm: vi.fn(), openDevisForm: vi.fn(), convertDevisToFacture: vi.fn(),
  } as unknown as ProprietesDevis)} />)
}
const ligneDe = (clientName: string) => screen.getByText(clientName).closest('tr') as HTMLElement
const compteur = (cle: string) => screen.getByText(cle).parentElement?.querySelector('.v22-stat-val')?.textContent

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(() => cleanup())

describe('ancienne mise en page des devis — badge, compteurs et « ✅ »', () => {
  // « envoye » : témoin, déjà juste avant le correctif.
  it.each(['envoye', 'sent', 'accepte', 'accepted', 'signe', 'signed', 'refuse', 'rejected', 'expire', 'expired'])(
    'devis « %s » : badge « Envoyé », pas de « ✅ Marquer envoyé »',
    (statut) => {
      liste([devis(statut)])
      const ligne = ligneDe('Client A')

      expect(within(ligne).getByText('proDash.devis.envoye')).toBeTruthy()
      expect(within(ligne).queryByText('proDash.devis.nonEnvoye')).toBeNull()
      expect(within(ligne).queryByTitle('proDash.devis.marquerEnvoye')).toBeNull()
    },
  )

  it.each(['brouillon', 'draft'])('devis « %s » : badge « Non envoyé » et « ✅ » proposé (comportement d’avant)', (statut) => {
    liste([devis(statut)])
    const ligne = ligneDe('Client A')

    expect(within(ligne).getByText('proDash.devis.nonEnvoye')).toBeTruthy()
    expect(within(ligne).getByTitle('proDash.devis.marquerEnvoye')).toBeTruthy()
  })

  it('compteurs : un devis relu de la base, signé ou envoyé compte parmi les envoyés, le brouillon parmi les autres', () => {
    liste([devis('brouillon', 'Client A', 1), devis('sent', 'Client B', 2), devis('signe', 'Client C', 3), devis('envoye', 'Client D', 4)])

    expect(compteur('proDash.devis.totalDevis')).toBe('4')
    expect(compteur('proDash.devis.envoyes')).toBe('3')
    expect(compteur('proDash.devis.nonEnvoyes')).toBe('1')
  })
})

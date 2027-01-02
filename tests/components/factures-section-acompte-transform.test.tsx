// tests/components/factures-section-acompte-transform.test.tsx
//
// Parcours UI « → Acompte » du BTP Pro — émission directe (méthode pro 2026) :
//   facture standard → modale (case % manuelle + chips 20/30/50) → clic 50 % →
//   « Émettre l'acompte » → l'acompte est ÉMIS direct (numéro AC- définitif,
//   statut émis, % appliqué à TOUT le document, TVA conservées) et ajouté à la
//   liste. Le formulaire ne s'ouvre PAS (création en un clic).

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'

// Langue de l'écran : français, sauf dans les cas « langue de la société » (lib/btp/langue-documents.ts)
const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: ecran.locale }),
  useLocale: () => ecran.locale,
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))
vi.mock('@/components/dashboard/useThemeVars', () => ({
  useThemeVars: () => ({
    bg: '#fff', surface: '#fff', surfaceAlt: '#f5f5f5', border: '#e5e5e5',
    text: '#000', textMuted: '#666', accent: '#000', accentText: '#fff',
    red: '#dc2626', green: '#16a34a',
  }),
}))
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: 'pro_societe', isV5: true, useBtpDesign: true }),
}))
vi.mock('@/components/DevisFactureForm', () => ({ default: () => null }))
vi.mock('@/components/DevisFactureFormBTP', () => ({ default: () => null }))
vi.mock('@/components/DocumentCancelModal', () => ({ default: () => null }))
vi.mock('@/components/ConfirmDraftDeleteDialog', () => ({ default: () => null }))
vi.mock('@/lib/pdf/download-saved-devis', () => ({ downloadSavedDevis: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), loading: vi.fn(() => 'tid') } }))

// Numérotation + sync mockées (I/O réseau) — emitDocument lui-même tourne pour de vrai.
vi.mock('@/lib/doc-number', () => ({
  fetchNextDocNumber: vi.fn().mockResolvedValue('AC-2026-007'),
  localFallbackDocNumber: vi.fn(() => 'AC-2026-007'),
}))
vi.mock('@/lib/document-sync', () => ({ syncDocumentSafe: vi.fn() }))

import FacturesSection from '@/components/dashboard/FacturesSection'
import { avisoRascunhoPendente } from '@/lib/invoicexpress/societes'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'
import { supabase } from '@/lib/supabase'
import { computeDocumentTotalHT } from '@/lib/devis-totals'

const ARTISAN = {
  id: 'art-sudtravaux', user_id: 'user-sudtravaux', company_name: 'SUD TRAVAUX',
  email: 'sudtravaux@test.fr', phone: '', bio: '',
} as Parameters<typeof FacturesSection>[0]['artisan']

// Facture standard émise : lines 5 250 € @20% + customTables 40 437 € @10% = 45 687 €.
const FACTURE_STD = {
  id: 'doc-009', docNumber: 'FACT-2026-009', docType: 'facture' as const,
  status: 'pending', clientName: 'Nicolas Aractingi',
  regimeTva: 'classique', tvaEnabled: true,
  iban: 'FR76 ANCIEN', bic: 'ANCIENBIC', // RIB figé à l'émission de la facture parente
  lines: [{ id: 1, description: "Main d'œuvre", qty: 1, priceHT: 5250, tvaRate: 20, totalHT: 5250 }],
  customTables: [{ id: 't1', name: 'Gros œuvre', lines: [
    { id: 2, description: 'Maçonnerie', qty: 1, priceHT: 40437, tvaRate: 10, totalHT: 40437 },
  ] }],
}

describe('FacturesSection — « → Acompte » émet direct au % choisi', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('chips 20/30/50 + case manuelle présentes ; pas de 100', async () => {
    render(<FacturesSection {...baseProps(vi.fn())} />)
    await waitFor(() => expect(screen.getByText('FACT-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByTitle('proDash.factures.toAcompteTitle'))
    expect(screen.getByRole('button', { name: '20 %' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '30 %' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '50 %' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '100 %' })).not.toBeInTheDocument()
  })

  it('clic 50 % + Émettre → acompte ÉMIS (AC-, 22 843,50 €) ajouté à la liste, sans ouvrir le form', async () => {
    const openFactureForm = vi.fn()
    const setSavedDocuments = vi.fn()
    render(<FacturesSection {...baseProps(openFactureForm, setSavedDocuments)} />)
    await waitFor(() => expect(screen.getByText('FACT-2026-009')).toBeInTheDocument())

    fireEvent.click(screen.getByTitle('proDash.factures.toAcompteTitle'))
    fireEvent.click(screen.getByRole('button', { name: '50 %' }))
    fireEvent.click(screen.getByText("Émettre l'acompte"))

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    // setSavedDocuments(prev => [...prev, emitted]) — on exécute l'updater
    const updater = setSavedDocuments.mock.calls[0][0] as (p: unknown[]) => unknown[]
    const emitted = updater([])[0] as Record<string, unknown>

    expect(emitted.factureSubType).toBe('acompte')
    expect(emitted.acomptePourcentage).toBe(50)
    expect(emitted.docNumber).toBe('AC-2026-007')   // numéro définitif tiré à l'émission
    expect(emitted.status).toBe('envoye')           // émis (pas brouillon)
    // 50 % de 45 687 € = 22 843,50 € — customTables incluses
    expect(computeDocumentTotalHT(emitted as Parameters<typeof computeDocumentTotalHT>[0])).toBeCloseTo(22843.5, 1)
    // BTP : une ligne de synthèse par taux de TVA (et non les lignes de la facture au pourcentage).
    const lignes = emitted.lines as { tvaRate: number; totalHT: number; description: string }[]
    expect(lignes.map((l) => [l.tvaRate, l.totalHT, l.description])).toEqual([
      [20, 2625, 'Acompte de 50 % sur travaux soumis à la TVA au taux de 20 %'],
      [10, 20218.5, 'Acompte de 50 % sur travaux soumis à la TVA au taux de 10 %'],
    ])
    expect(emitted.customTables).toEqual([])
    // RIB : celui de la facture parente n'est pas recopié. Profil illisible dans ce test
    // (session absente) : aucun RIB dans le document, le PDF relira le profil.
    expect(emitted).not.toHaveProperty('iban')
    expect(emitted).not.toHaveProperty('bic')
    // Le formulaire éditable ne s'ouvre pas (création directe)
    expect(openFactureForm).not.toHaveBeenCalled()
  })

  // 26/12/2026 : le RIB se masque séparément sur les devis et sur les factures (Mon profil).
  it.each([
    ['masqué sur les devis seulement : l’acompte le porte', { paiement_mention_devis: false, paiement_mention_facture: true }, 'IBAN-EXEMPLE'],
    ['masqué sur les factures : l’acompte ne le porte pas', { paiement_mention_devis: true, paiement_mention_facture: false }, undefined],
  ])('RIB %s', async (_cas, cases, iban) => {
    vi.mocked(supabase.auth.getSession).mockResolvedValueOnce({ data: { session: { access_token: 'jeton' } } } as never)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ paiement_modes: [{ type: 'virement', iban: 'IBAN-EXEMPLE', bic: 'BIC-EXEMPLE' }], ...cases })))
    const setSavedDocuments = vi.fn()
    render(<FacturesSection {...baseProps(vi.fn(), setSavedDocuments)} />)
    fireEvent.click(await screen.findByTitle('proDash.factures.toAcompteTitle'))
    fireEvent.click(screen.getByText("Émettre l'acompte"))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const [emis] = (setSavedDocuments.mock.calls[0][0] as (p: unknown[]) => Array<{ iban?: string }>)([])
    expect(emis.iban).toBe(iban)
  })
})

function baseProps(openFactureForm: ReturnType<typeof vi.fn>, setSavedDocuments = vi.fn()) {
  return {
    artisan: ARTISAN,
    services: [],
    bookings: [],
    savedDocuments: [FACTURE_STD] as unknown as Parameters<typeof FacturesSection>[0]['savedDocuments'],
    setSavedDocuments,
    showFactureForm: false,
    setShowFactureForm: vi.fn(),
    convertingDevis: null,
    setConvertingDevis: vi.fn(),
    openFactureForm,
  } as unknown as Parameters<typeof FacturesSection>[0]
}

// « → Acompte » d'une société BTP : dans la langue de sa fiche, pas dans celle de l'écran (lib/btp/langue-documents.ts).
describe('FacturesSection — « → Acompte » : adresse du siège du jour (BTP)', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { cleanup() })

  it("l'acompte porte l'adresse du profil, pas celle figée dans la facture (siège transféré)", async () => {
    const setSavedDocuments = vi.fn()
    render(
      <FacturesSection
        {...baseProps(vi.fn(), setSavedDocuments)}
        artisan={{ ...ARTISAN, company_address: '12 Rue Exemple 00000 Villefictive' } as typeof ARTISAN}
        savedDocuments={[{ ...FACTURE_STD, docNumber: 'FACT-2026-901', companyAddress: '3 Chemin Imaginaire 00000 Ancienneville' }] as unknown as Parameters<typeof FacturesSection>[0]['savedDocuments']}
      />,
    )
    await waitFor(() => expect(screen.getByText('FACT-2026-901')).toBeInTheDocument())
    fireEvent.click(screen.getByTitle('proDash.factures.toAcompteTitle'))
    fireEvent.click(screen.getByRole('button', { name: '30 %' }))
    fireEvent.click(screen.getByText("Émettre l'acompte"))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const emitted = (setSavedDocuments.mock.calls[0][0] as (p: unknown[]) => unknown[])([])[0] as Record<string, unknown>
    expect(emitted).toMatchObject({ factureSubType: 'acompte', companyAddress: '12 Rue Exemple 00000 Villefictive' })
  })
})

describe('FacturesSection — « → Acompte » dans la langue de la société (BTP)', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { cleanup(); ecran.locale = 'fr' })

  async function acompteTrentePourCent(artisan: unknown) {
    const setSavedDocuments = vi.fn()
    render(<FacturesSection {...baseProps(vi.fn(), setSavedDocuments)} artisan={artisan as typeof ARTISAN} />)
    await waitFor(() => expect(screen.getByText('FACT-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByTitle('proDash.factures.toAcompteTitle'))
    fireEvent.click(screen.getByRole('button', { name: '30 %' }))
    // Bouton dans la langue de l'écran ; le document, lui, suit la fiche.
    fireEvent.click(screen.getByText(ecran.locale === 'pt' ? 'Emitir o adiantamento' : "Émettre l'acompte"))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const emitted = (setSavedDocuments.mock.calls[0][0] as (p: unknown[]) => unknown[])([])[0] as Record<string, unknown>
    return (emitted.lines as { description: string }[]).map((l) => l.description)
  }

  it('société française sur écran portugais : en français', async () => {
    ecran.locale = 'pt'
    expect(await acompteTrentePourCent({ ...ARTISAN, language: 'fr' })).toEqual([
      'Acompte de 30 % sur travaux soumis à la TVA au taux de 20 %',
      'Acompte de 30 % sur travaux soumis à la TVA au taux de 10 %',
    ])
  })

  it('société portugaise sur écran français : en portugais', async () => {
    expect(await acompteTrentePourCent({ ...ARTISAN, language: 'pt' })).toEqual([
      'Adiantamento de 30 % por conta dos trabalhos sujeitos a IVA à taxa de 20 %',
      'Adiantamento de 30 % por conta dos trabalhos sujeitos a IVA à taxa de 10 %',
    ])
  })
})

describe('société InvoiceXpress : la fatura porte déjà tout le montant', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { cleanup() })

  it('aucun « → Acompte » sur une facture émise', async () => {
    render(<FacturesSection {...baseProps(vi.fn())} artisan={{ ...ARTISAN, id: VITFIX_SOCIETE_PROFIL_ID }} />)
    await waitFor(() => expect(screen.getByText('FACT-2026-009')).toBeInTheDocument())
    expect(screen.queryByTitle('proDash.factures.toAcompteTitle')).toBeNull()
  })

  it('la fenêtre de suppression prévient pour un brouillon à l’émission non confirmée', async () => {
    const { default: Dialogue } = await vi.importActual<typeof import('@/components/ConfirmDraftDeleteDialog')>('@/components/ConfirmDraftDeleteDialog')
    render(<Dialogue open docType="facture" label="ce brouillon" aviso={avisoRascunhoPendente({ emissaoInvoiceXpressPendente: 'o' }, true)} onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('pode ser emitida duas vezes')
    expect(avisoRascunhoPendente({ docNumber: '' }, true)).toBeUndefined()
  })
})

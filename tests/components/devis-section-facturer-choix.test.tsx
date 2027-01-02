// tests/components/devis-section-facturer-choix.test.tsx
//
// « Facturer » côté DEVIS, BTP (orgRole === 'pro_societe') : ouvre un choix
//   « Facture totale »    → le devis devient directement une facture émise (montants du devis,
//                           acomptes déjà facturés déduits), sans repasser par le formulaire ;
//   « Facture d'acompte » → lit l'échéancier du devis / % choisi et émet une facture d'acompte
//                           reliée au devis, avec UNE ligne par taux de TVA.
// Le côté artisan (conversion par le formulaire, lignes au pourcentage) est couvert par
// tests/components/acompte-artisan.test.tsx.

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'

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
// Rôle du tableau de bord : société BTP, sauf dans les tests qui le changent (rétabli après chacun).
const roleEcran = vi.hoisted(() => ({ orgRole: 'pro_societe' }))
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: roleEcran.orgRole, isV5: true, useBtpDesign: roleEcran.orgRole === 'pro_societe' }),
}))
vi.mock('@/components/DevisFactureForm', () => ({ default: () => null }))
vi.mock('@/components/DevisFactureFormBTP', () => ({ default: () => null }))
vi.mock('@/components/DocumentCancelModal', () => ({ default: () => null }))
vi.mock('@/components/ConfirmDraftDeleteDialog', () => ({ default: () => null }))
vi.mock('@/lib/pdf/download-saved-devis', () => ({ downloadSavedDevis: vi.fn() }))
vi.mock('@/components/dashboard/useDocumentCancel', () => ({
  useDocumentCancel: () => ({ cancellingDoc: null, setCancellingDoc: vi.fn(), handleRemoveDoc: vi.fn(), handleCancelled: vi.fn() }),
  isDocDraftStatus: () => false,
  estDevisTerminal: () => false,
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), loading: vi.fn(() => 'tid') } }))
// Séries distinctes : FACT- pour la facture, AC- pour l'acompte.
vi.mock('@/lib/doc-number', () => ({
  fetchNextDocNumber: vi.fn((type: string) => Promise.resolve(type === 'facture' ? 'FACT-2026-043' : 'AC-2026-020')),
  localFallbackDocNumber: vi.fn(() => 'AC-2026-020'),
}))
vi.mock('@/lib/document-sync', () => ({ syncDocumentSafe: vi.fn() }))
// RIB du profil : illisible par défaut (hors ligne), fourni au cas par cas.
vi.mock('@/lib/rib-profil', async (original) => ({
  ...(await original<typeof import('@/lib/rib-profil')>()),
  chargerRibProfil: vi.fn().mockResolvedValue(null),
}))

import { toast } from 'sonner'
import DevisSection from '@/components/dashboard/DevisSection'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'
import { dateDuJourLocale } from '@/lib/acompte-par-taux'
import { computeDocumentTotalHT } from '@/lib/devis-totals'
import { fetchNextDocNumber } from '@/lib/doc-number'
import { chargerRibProfil } from '@/lib/rib-profil'

const ARTISAN = {
  id: 'art-1', user_id: 'u-1', company_name: 'SUD TRAVAUX', email: 's@test.fr', phone: '', bio: '',
} as Parameters<typeof DevisSection>[0]['artisan']

const DEVIS = {
  id: 'dev-1', docNumber: 'DEV-2026-009', docType: 'devis', status: 'accepte',
  clientName: 'A & W SAS', docTitle: 'Rénovation appartement',
  regimeTva: 'classique', tvaEnabled: true,
  acomptesEnabled: true,
  acomptes: [
    { id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 50, declencheur: 'À la signature' },
    { id: 'a2', ordre: 2, label: 'Acompte 2', pourcentage: 30, declencheur: 'À mi-chantier' },
    { id: 'a3', ordre: 3, label: 'Acompte 3', pourcentage: 20, declencheur: 'À la livraison' },
  ],
  lines: [{ id: 1, description: 'Rénovation', qty: 1, priceHT: 10000, tvaRate: 20, totalHT: 10000 }],
}

const ACOMPTE_DEJA_EMIS = {
  id: 'ac-x', docNumber: 'AC-2026-001', docType: 'facture', status: 'envoye', docDate: '2026-09-15',
  factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-009', acompteOrdre: 1, acomptePourcentage: 50,
  regimeTva: 'classique',
  lines: [{ id: 9, description: 'Acompte 1', qty: 1, priceHT: 5000, tvaRate: 20, totalHT: 5000 }],
}

type Props = Parameters<typeof DevisSection>[0]

function props(convertDevisToFacture = vi.fn(), setSavedDocuments = vi.fn(), extraDocs: unknown[] = [], devis: unknown = DEVIS) {
  return {
    artisan: ARTISAN, services: [], bookings: [],
    savedDocuments: [devis, ...extraDocs] as unknown as Props['savedDocuments'],
    setSavedDocuments,
    showDevisForm: false, setShowDevisForm: vi.fn(),
    convertingDevis: null, setConvertingDevis: vi.fn(), openDevisForm: vi.fn(),
    convertDevisToFacture,
  } as unknown as Props
}

const emis = (setSavedDocuments: ReturnType<typeof vi.fn>, appel = 0) =>
  (setSavedDocuments.mock.calls[appel][0] as (p: unknown[]) => unknown[])([])[0] as Record<string, unknown>
const emis2 = (setSavedDocuments: ReturnType<typeof vi.fn>) =>
  emis(setSavedDocuments) as Parameters<typeof computeDocumentTotalHT>[0]

// Fenêtre « Facturer » dans la langue de l'écran : « Facture totale » sur /fr, « Fatura total » sur /pt.
const FACTURE_TOTALE = /Facture totale|Fatura total/i
const FACTURE_ACOMPTE = /Facture d'acompte|Fatura de adiantamento/i

async function cliquerFactureTotale() {
  await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
  fireEvent.click(screen.getByText('proDash.devis.facturer'))
  fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
}

describe('DevisSection — « Facturer » propose Totale ou Acompte (BTP)', () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); vi.mocked(chargerRibProfil).mockResolvedValue(null) })
  afterEach(() => { cleanup() })

  it('« Facturer » ouvre le choix Totale / Acompte', async () => {
    render(<DevisSection {...props()} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    expect(screen.getByRole('button', { name: /Facture totale/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Facture d'acompte/i })).toBeInTheDocument()
  })

  it('Échap ferme le choix, comme un clic à côté (18/12/2026)', async () => {
    render(<DevisSection {...props()} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    const choix = screen.getByRole('dialog', { name: 'Type de facture' })
    fireEvent.keyDown(within(choix).getByRole('button', { name: FACTURE_TOTALE }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('« Facture totale » → le devis devient directement une facture émise', async () => {
    const convert = vi.fn()
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(convert, setSavedDocuments)} />)
    await cliquerFactureTotale()

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    expect(convert).not.toHaveBeenCalled() // plus de passage par le formulaire
    const facture = emis(setSavedDocuments)
    expect(facture.docType).toBe('facture')
    expect(facture.factureSubType).toBe('standard')
    expect(facture.docNumber).toBe('FACT-2026-043')
    expect(facture.status).toBe('envoye')
    expect(facture.sourceDevisNumber).toBe('DEV-2026-009')
    expect(facture.docDate).toBe(dateDuJourLocale())
    expect(String(facture.id)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/)
    expect(facture.lines).toEqual(DEVIS.lines)
    expect(computeDocumentTotalHT(facture as Parameters<typeof computeDocumentTotalHT>[0])).toBe(10000)
    // Aucune relecture avant l'émission : le message de succès donne le numéro et le montant.
    expect(toast.success).toHaveBeenCalledWith('Facture FACT-2026-043 émise — 10 000,00 € HT (devis DEV-2026-009)', expect.anything())
    // Persistée comme document émis
    const stockes = JSON.parse(localStorage.getItem('fixit_documents_art-1') || '[]') as { docNumber: string }[]
    expect(stockes.map((d) => d.docNumber)).toEqual(['FACT-2026-043'])
  })

  it('« Facture totale » après un acompte émis → acompte déduit (facture de solde)', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [ACOMPTE_DEJA_EMIS])} />)
    await cliquerFactureTotale()

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const facture = emis(setSavedDocuments)
    expect(computeDocumentTotalHT(facture as Parameters<typeof computeDocumentTotalHT>[0])).toBe(5000) // 10 000 − 5 000
    expect(facture.docTitle).toBe('Facture de solde — Rénovation appartement')
    const tables = facture.customTables as { id: string; lines: { description: string; totalHT: number }[] }[]
    expect(tables[tables.length - 1].id).toBe('acomptes-deduits')
    expect(tables[tables.length - 1].lines).toHaveLength(1)
    expect(tables[tables.length - 1].lines[0].totalHT).toBe(-5000)
    expect(tables[tables.length - 1].lines[0].description).toBe('Acompte déjà facturé — facture n° AC-2026-001 du 15/09/2026 — TVA 20 %')
  })

  it('RIB : la facture et l\'acompte portent le RIB actuel du profil, pas celui figé dans le devis', async () => {
    const devis = { ...DEVIS, iban: 'FR76 ANCIEN', bic: 'ANCIENBIC' }
    vi.mocked(chargerRibProfil).mockResolvedValue({ iban: 'FR76 NOUVEAU', bic: 'NOUVEAUBIC' })
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devis)} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(emis(setSavedDocuments)).toMatchObject({ iban: 'FR76 NOUVEAU', bic: 'NOUVEAUBIC' })

    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(2))
    expect(emis(setSavedDocuments, 1)).toMatchObject({ factureSubType: 'acompte', iban: 'FR76 NOUVEAU', bic: 'NOUVEAUBIC' })
    // Une facture et un acompte suivent la case « Afficher sur les factures », jamais celle des devis.
    expect(vi.mocked(chargerRibProfil).mock.calls).toEqual([['facture'], ['facture']])
  })

  it('forme juridique : la facture et l\'acompte portent celle du profil, pas celle recopiée du devis', async () => {
    const devis = { ...DEVIS, companyStatus: 'Entreprise Individuelle (EI)' }
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devis)} artisan={{ ...ARTISAN, legal_form: 'SAS' } as typeof ARTISAN} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(emis(setSavedDocuments)).toMatchObject({ companyStatus: 'SAS' })

    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(2))
    expect(emis(setSavedDocuments, 1)).toMatchObject({ factureSubType: 'acompte', companyStatus: 'SAS' })
  })

  it('adresse du siège : la facture et l\'acompte portent celle du profil, pas celle figée dans le devis (siège transféré)', async () => {
    const devis = { ...DEVIS, companyAddress: '3 Chemin Imaginaire 00000 Ancienneville' }
    const setSavedDocuments = vi.fn()
    const artisan = { ...ARTISAN, company_address: '12 Rue Exemple 00000 Villefictive' } as typeof ARTISAN
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devis)} artisan={artisan} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(emis(setSavedDocuments)).toMatchObject({ companyAddress: '12 Rue Exemple 00000 Villefictive' })

    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(2))
    expect(emis(setSavedDocuments, 1)).toMatchObject({ factureSubType: 'acompte', companyAddress: '12 Rue Exemple 00000 Villefictive' })
  })

  it('adresse du siège : profil sans adresse, la facture garde celle du devis, comme avant', async () => {
    const devis = { ...DEVIS, companyAddress: '3 Chemin Imaginaire 00000 Ancienneville' }
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devis)} artisan={{ ...ARTISAN, company_address: '', address: '' } as typeof ARTISAN} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(emis(setSavedDocuments)).toMatchObject({ companyAddress: '3 Chemin Imaginaire 00000 Ancienneville' })
  })

  it('forme juridique : sans forme au profil, la facture garde celle du devis, comme avant', async () => {
    const devis = { ...DEVIS, companyStatus: 'SARL' }
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devis)} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(emis(setSavedDocuments)).toMatchObject({ companyStatus: 'SARL' })
  })

  it('RIB illisible (hors ligne) : l\'ancien RIB du devis est retiré, le PDF relira le profil', async () => {
    const devis = { ...DEVIS, iban: 'FR76 ANCIEN', bic: 'ANCIENBIC' }
    vi.mocked(chargerRibProfil).mockResolvedValue(null)
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devis)} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const facture = emis(setSavedDocuments)
    expect(facture).not.toHaveProperty('iban')
    expect(facture).not.toHaveProperty('bic')
  })

  it('acompte sur un devis déjà facturé, ou au-delà de 100 % → refus, aucun numéro consommé', async () => {
    const dejaFacture = { id: 'f-1', docType: 'facture', factureSubType: 'standard', docNumber: 'FACT-2026-001', status: 'envoye', sourceDevisNumber: 'DEV-2026-009' }
    const setSavedDocuments = vi.fn()
    const { unmount } = render(<DevisSection {...props(vi.fn(), setSavedDocuments, [dejaFacture])} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('un acompte ferait double emploi'))
    unmount()

    // Deux acomptes de 50 % déjà émis : une troisième émission dépasserait le devis.
    const second = { ...ACOMPTE_DEJA_EMIS, id: 'ac-y', docNumber: 'AC-2026-002', acompteOrdre: 2 }
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [ACOMPTE_DEJA_EMIS, second])} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('dépasseraient le montant du devis'))
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
  })

  it('prestation future → aucune facture, le sélecteur d\'acompte s\'ouvre', async () => {
    const setSavedDocuments = vi.fn()
    const demain = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], { ...DEVIS, prestationDate: demain })} />)
    await cliquerFactureTotale()

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('facture d\'acompte'))
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Acompte 1.*50/ })).toBeInTheDocument()
  })

  it('devis déjà facturé → refus, aucun numéro consommé', async () => {
    const dejaFacture = { id: 'f-1', docType: 'facture', factureSubType: 'standard', docNumber: 'FACT-2026-001', status: 'envoye', sourceDevisNumber: 'DEV-2026-009' }
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [dejaFacture])} />)
    await cliquerFactureTotale()

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('FACT-2026-001'))
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
  })

  it('second clic pendant l\'émission → une seule facture', async () => {
    let attribuer: (numero: string) => void = () => {}
    vi.mocked(fetchNextDocNumber).mockImplementationOnce(() => new Promise<string>((resolve) => { attribuer = resolve }))
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments)} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(fetchNextDocNumber).toHaveBeenCalledTimes(1))
    await cliquerFactureTotale() // numéro pas encore attribué : ce clic est ignoré
    attribuer('FACT-2026-043')

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(fetchNextDocNumber).toHaveBeenCalledTimes(1)
  })

  it('acompte en cours d\'émission → ni second acompte, ni facture totale en parallèle', async () => {
    // Tant que l'acompte n'est pas dans la liste, un second calcul ne le verrait pas
    // (acompte en double, ou facture totale sans déduction).
    let attribuer: (numero: string) => void = () => {}
    vi.mocked(fetchNextDocNumber).mockImplementationOnce(() => new Promise<string>((resolve) => { attribuer = resolve }))
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments)} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    await waitFor(() => expect(fetchNextDocNumber).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 2.*30/ }))
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('déjà en cours d\'émission'))
    await cliquerFactureTotale()
    expect(toast.error).toHaveBeenCalledTimes(2)
    attribuer('AC-2026-020')

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(fetchNextDocNumber).toHaveBeenCalledTimes(1)
    expect(emis(setSavedDocuments).acomptePourcentage).toBe(50)
  })

  it('« Facture d\'acompte » → échéancier du devis → clic Acompte 1 émet (AC-, reliée au devis, une ligne par taux)', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments)} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    // L'échéancier du devis s'affiche dans la modale acompte
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const emitted = emis(setSavedDocuments)
    expect(emitted.factureSubType).toBe('acompte')
    expect(emitted.acomptePourcentage).toBe(50)
    expect(emitted.docNumber).toBe('AC-2026-020')
    expect(emitted.status).toBe('envoye')
    expect(emitted.parentInvoiceNumber).toBe('DEV-2026-009')
    expect(emitted.sourceDevisNumber).toBe('DEV-2026-009')
    // 50 % de 10 000 = 5 000, en UNE ligne au taux du devis
    expect(computeDocumentTotalHT(emitted as Parameters<typeof computeDocumentTotalHT>[0])).toBe(5000)
    const lignes = emitted.lines as { description: string; qty: number; priceHT: number; totalHT: number; tvaRate: number }[]
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({ description: 'Acompte de 50 % sur travaux soumis à la TVA au taux de 20 %', qty: 1, priceHT: 5000, totalHT: 5000, tvaRate: 20 })
    expect(emitted.materialLines).toEqual([])
    expect(emitted.fraisLines).toEqual([])
    expect(emitted.customTables).toEqual([])
  })

  it('devis à deux taux → acompte en deux lignes, une par taux', async () => {
    const devisDeuxTaux = {
      ...DEVIS,
      lines: [
        { id: 1, description: 'Dépose et pose faïence', qty: 1, priceHT: 3000, tvaRate: 10, totalHT: 3000 },
        { id: 2, description: 'Meuble vasque', qty: 2, priceHT: 600, tvaRate: 20, totalHT: 1200 },
      ],
    }
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], devisDeuxTaux)} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 2.*30/ }))

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const lignes = emis(setSavedDocuments).lines as { description: string; totalHT: number; tvaRate: number }[]
    expect(lignes.map((l) => [l.tvaRate, l.totalHT])).toEqual([[20, 360], [10, 900]])
    expect(lignes[1].description).toBe('Acompte de 30 % sur travaux soumis à la TVA au taux de 10 %')
  })

  it('devis encore en brouillon → ni facture ni acompte, aucun numéro consommé', async () => {
    const brouillon = { ...DEVIS, docNumber: '', status: 'brouillon' }
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], brouillon)} />)
    await waitFor(() => expect(screen.getByText('A & W SAS')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture totale/i }))
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('brouillon'))

    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    expect(toast.error).toHaveBeenCalledTimes(2)
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('brouillon'))
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
  })

  it('dernière échéance de l\'échéancier → solde le devis au centime', async () => {
    // Devis de 100,03 € : 50 % = 50,02 et 30 % = 30,01 déjà émis ; 20 % arrondi seul donnerait 20,01.
    const devis = { ...DEVIS, lines: [{ id: 1, description: 'Rénovation', qty: 1, priceHT: 100.03, tvaRate: 20, totalHT: 100.03 }] }
    const emis = (numero: string, ordre: number, pourcentage: number, montant: number) => ({
      id: `ac-${ordre}`, docNumber: numero, docType: 'facture', status: 'pending', factureSubType: 'acompte', regimeTva: 'classique',
      parentInvoiceNumber: 'DEV-2026-009', acompteOrdre: ordre, acomptePourcentage: pourcentage,
      lines: [{ id: 1, description: 'Acompte', qty: 1, priceHT: montant, tvaRate: 20, totalHT: montant }],
    })
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [emis('AC-2026-001', 1, 50, 50.02), emis('AC-2026-002', 2, 30, 30.01)], devis)} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    fireEvent.click(screen.getByRole('button', { name: /Acompte 3.*20/ }))

    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    expect(computeDocumentTotalHT(emis2(setSavedDocuments))).toBe(20)
  })

  it('« Dupliquer » → le duplicata reçoit un identifiant UUID (enregistrable sans numéro)', async () => {
    const setConvertingDevis = vi.fn()
    render(<DevisSection {...{ ...props(), setConvertingDevis }} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.dupliquer'))
    const duplicata = setConvertingDevis.mock.calls[0][0] as { id: string; docNumber?: string }
    expect(duplicata.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(duplicata.docNumber).toBeUndefined()
  })

  describe('« Dupliquer » : adresse du siège', () => {
    afterEach(() => { roleEcran.orgRole = 'pro_societe' })

    async function dupliquer(artisan: typeof ARTISAN) {
      const setConvertingDevis = vi.fn()
      const devis = { ...DEVIS, companyAddress: '3 Chemin Imaginaire 00000 Ancienneville' }
      render(<DevisSection {...{ ...props(vi.fn(), vi.fn(), [], devis), setConvertingDevis }} artisan={artisan} />)
      await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
      fireEvent.click(screen.getByText('proDash.devis.dupliquer'))
      return setConvertingDevis.mock.calls[0][0] as { companyAddress?: string }
    }

    it("société BTP : le nouveau devis porte l'adresse du profil, pas celle du devis copié", async () => {
      const duplicata = await dupliquer({ ...ARTISAN, company_address: '12 Rue Exemple 00000 Villefictive' } as typeof ARTISAN)
      expect(duplicata.companyAddress).toBe('12 Rue Exemple 00000 Villefictive')
    })

    it("artisan : le duplicata garde l'adresse du devis copié, comme avant", async () => {
      roleEcran.orgRole = 'artisan'
      const duplicata = await dupliquer({ ...ARTISAN, company_address: '12 Rue Exemple 00000 Villefictive' } as typeof ARTISAN)
      expect(duplicata.companyAddress).toBe('3 Chemin Imaginaire 00000 Ancienneville')
    })
  })

  it('un acompte déjà émis pour le devis est marqué « déjà émis » mais reste ré-émissible', async () => {
    render(<DevisSection {...props(vi.fn(), vi.fn(), [ACOMPTE_DEJA_EMIS])} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: /Facture d'acompte/i }))
    const a1 = screen.getByRole('button', { name: /Acompte 1.*50/ })
    expect(a1).not.toBeDisabled()              // ré-émission permise
    expect(a1).toHaveTextContent(/déjà émis/i) // mais visible que c'est fait
    expect(screen.getByRole('button', { name: /Acompte 2.*30/ })).not.toHaveTextContent(/déjà émis/i)
  })
})

// Constat du 27/11/2026 : la facture d'acompte AC-2026-030 de SUD TRAVAUX (société française), émise depuis le tableau
// de bord ouvert sur /pt, était entièrement en portugais. Un document BTP émis en un clic suit la langue de la FICHE de
// la société (lib/btp/langue-documents.ts) ; les messages affichés gardent celle de l'écran.
describe('DevisSection — documents dans la langue de la société, pas de l\'écran (BTP)', () => {
  const FRANCAISE = { ...ARTISAN, language: 'fr' } as typeof ARTISAN
  const PORTUGAISE = { ...ARTISAN, company_name: 'VITFIX CONSTRUÇÕES', language: 'pt' } as typeof ARTISAN
  const SANS_LANGUE = { ...ARTISAN, language: null } as typeof ARTISAN
  const designations = (doc: Record<string, unknown>) => (doc.lines as { description: string }[]).map((l) => l.description)

  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); vi.mocked(chargerRibProfil).mockResolvedValue(null); ecran.locale = 'pt' })
  afterEach(() => { cleanup(); ecran.locale = 'fr' })

  async function acompteFinal(artisan: typeof ARTISAN) {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments)} artisan={artisan} />)
    await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: FACTURE_ACOMPTE }))
    fireEvent.click(screen.getByRole('button', { name: /(Acompte|Adiantamento) 3.*20/ }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    return emis(setSavedDocuments)
  }

  it('société française sur écran portugais : facture d\'acompte en français (cas AC-2026-030)', async () => {
    const acompte = await acompteFinal(FRANCAISE)
    expect(acompte.docTitle).toBe('Acompte n° 3 sur 3 (20 %) — Rénovation appartement')
    expect(designations(acompte)).toEqual(['Acompte de 20 % sur travaux soumis à la TVA au taux de 20 %'])
    expect(acompte.linesName).toBe('Acompte')
    expect(String(acompte.notes)).toMatch(/^Acompte de 20 % \(n° 3 sur 3\) sur le devis /)
    expect(String(acompte.notes)).toContain('Échéance : À la livraison.')
    expect(JSON.stringify(acompte)).not.toMatch(/Adiantamento|orçamento|Vencimento/)
  })

  it('fiche sans langue : société française, comme sa série de numérotation', async () => {
    expect((await acompteFinal(SANS_LANGUE)).docTitle).toMatch(/^Acompte n° 3 sur 3/)
  })

  it('société portugaise sur écran français : adiantamento en portugais, échéance traduite', async () => {
    ecran.locale = 'fr'
    const acompte = await acompteFinal(PORTUGAISE)
    expect(acompte.docTitle).toBe('Adiantamento n.º 3 de 3 (20 %) — Rénovation appartement')
    expect(designations(acompte)).toEqual(['Adiantamento de 20 % por conta dos trabalhos sujeitos a IVA à taxa de 20 %'])
    expect(acompte.linesName).toBe('Adiantamento')
    expect(String(acompte.notes)).toContain('Vencimento: No final dos trabalhos.')
  })

  it('identité sans langue connue (aucune clé language) : langue de l\'écran, comme avant', async () => {
    expect((await acompteFinal(ARTISAN)).docTitle).toMatch(/^Adiantamento n\.º 3 de 3/)
  })

  it('facture totale d\'une société française sur écran portugais : en français', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments)} artisan={FRANCAISE} />)
    await cliquerFactureTotale()
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const facture = emis(setSavedDocuments)
    expect(String(facture.notes)).toContain('Réf. devis : DEV-2026-009')
    expect(String(facture.notes)).not.toContain('orçamento')
  })

  it('refus de la facture totale : message dans la langue de l\'écran', async () => {
    render(<DevisSection {...props(vi.fn(), vi.fn(), [], { ...DEVIS, docNumber: '', status: 'brouillon' })} artisan={FRANCAISE} />)
    await waitFor(() => expect(screen.getByText('A & W SAS')).toBeInTheDocument())
    fireEvent.click(screen.getByText('proDash.devis.facturer'))
    fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
    expect(toast.error).toHaveBeenCalledWith('Este orçamento ainda é um rascunho: valide-o antes de o faturar.')
  })
})

// Méthode pro (03/12/2026, « Fait au mieux méthode pro ») : la facture totale porte la date de FIN des travaux saisie dans
// la fenêtre « Facturer » (date de prestation), entre le début du chantier du devis (à défaut sa date) et aujourd'hui ;
// aujourd'hui par défaut. Horloge figée au 03/12/2026 à midi (aucun basculement à minuit).
describe('DevisSection — fin des travaux saisie pour la facture totale (BTP)', () => {
  const AUJOURD_HUI = '2026-12-03'
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 3, 12))
    localStorage.clear(); vi.clearAllMocks(); vi.mocked(chargerRibProfil).mockResolvedValue(null)
  })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  const champFin = () => screen.getByLabelText(/Travaux terminés le/) as HTMLInputElement
  const ouvrirFacturer = async (numero = 'DEV-2026-009') => {
    await waitFor(() => expect(screen.getByText(numero)).toBeInTheDocument())
    const ligne = screen.getByText(numero).closest('tr') as HTMLElement
    fireEvent.click(within(ligne).getByText('proDash.devis.facturer'))
    return champFin()
  }
  const annuler = () => fireEvent.click(within(screen.getByRole('dialog', { name: /Type de facture/ })).getByRole('button', { name: 'Annuler' }))

  it('champ AVANT le bouton « Facture totale », daté d\'aujourd\'hui, borné par le début du chantier et aujourd\'hui', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], { ...DEVIS, prestationDate: '2026-11-13' })} />)
    const champ = await ouvrirFacturer()
    expect(champ.type).toBe('date')
    expect(champ.value).toBe(AUJOURD_HUI)
    expect(champ.max).toBe(AUJOURD_HUI)
    expect(champ.min).toBe('2026-11-13')
    // Le champ précède le bouton, qui émet tout de suite un numéro définitif.
    const bouton = screen.getByRole('button', { name: FACTURE_TOTALE })
    expect(champ.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(bouton)
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    expect(emis(setSavedDocuments).prestationDate).toBe(AUJOURD_HUI)
  })

  it('fin des travaux saisie : date de prestation de la facture, facture datée du jour', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], { ...DEVIS, prestationDate: '2026-11-13' })} />)
    fireEvent.change(await ouvrirFacturer(), { target: { value: '2026-11-30' } })
    fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const facture = emis(setSavedDocuments)
    expect(facture.prestationDate).toBe('2026-11-30')
    expect(facture.docDate).toBe(AUJOURD_HUI)
  })

  it('devis sans début du chantier : borne basse = date du devis', async () => {
    render(<DevisSection {...props(vi.fn(), vi.fn(), [], { ...DEVIS, prestationDate: '', docDate: '2026-11-02' })} />)
    expect((await ouvrirFacturer()).min).toBe('2026-11-02')
  })

  it('champ vidé : la facture est « prestée » du jour, le champ ne se remplit pas tout seul', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], { ...DEVIS, prestationDate: '2026-11-13' })} />)
    fireEvent.change(await ouvrirFacturer(), { target: { value: '' } })
    expect(champFin().value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    expect(emis(setSavedDocuments).prestationDate).toBe(AUJOURD_HUI)
  })

  it('fin avant le début du chantier : refus, aucun numéro consommé', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], { ...DEVIS, prestationDate: '2026-11-28' })} />)
    fireEvent.change(await ouvrirFacturer(), { target: { value: '2026-11-23' } })
    fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
    expect(toast.error).toHaveBeenCalledWith('La fin des travaux ne peut pas précéder le début du chantier (28/11/2026).')
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
  })

  it('fin dans le futur (tapée au-delà du maximum) : refus et sélecteur d\'acompte ouvert, comme « prestation future »', async () => {
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [], { ...DEVIS, prestationDate: '2026-11-13' })} />)
    fireEvent.change(await ouvrirFacturer(), { target: { value: '2026-12-10' } })
    fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('ne peut pas être postérieure à aujourd\'hui'))
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Acompte 1.*50/ })).toBeInTheDocument()
  })

  it('date saisie sur un devis A : jamais reprise sur la facture d\'un devis B', async () => {
    const setSavedDocuments = vi.fn()
    const devisB = { ...DEVIS, id: 'dev-2', docNumber: 'DEV-2026-010', prestationDate: '2026-11-13' }
    render(<DevisSection {...props(vi.fn(), setSavedDocuments, [devisB], { ...DEVIS, prestationDate: '2026-11-13' })} />)
    fireEvent.change(await ouvrirFacturer('DEV-2026-009'), { target: { value: '2026-11-30' } })
    annuler()
    // Même devis rouvert : la saisie est gardée.
    expect((await ouvrirFacturer('DEV-2026-009')).value).toBe('2026-11-30')
    annuler()
    // Autre devis : aujourd'hui, et sa facture est « prestée » du jour.
    expect((await ouvrirFacturer('DEV-2026-010')).value).toBe(AUJOURD_HUI)
    fireEvent.click(screen.getByRole('button', { name: FACTURE_TOTALE }))
    await waitFor(() => expect(setSavedDocuments).toHaveBeenCalled())
    const facture = emis(setSavedDocuments)
    expect(facture.sourceDevisNumber).toBe('DEV-2026-010')
    expect(facture.prestationDate).toBe(AUJOURD_HUI)
  })
})

describe('société InvoiceXpress : confirmation avant l’envoi aux Finanças', () => {
  const certifiee = { ...ARTISAN, id: VITFIX_SOCIETE_PROFIL_ID } as typeof ARTISAN
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); vi.mocked(chargerRibProfil).mockResolvedValue(null) })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it.each([
    ['Facture totale', async () => { await cliquerFactureTotale() }],
    ['Acompte', async () => {
      await waitFor(() => expect(screen.getByText('DEV-2026-009')).toBeInTheDocument())
      fireEvent.click(screen.getByText('proDash.devis.facturer'))
      fireEvent.click(screen.getByRole('button', { name: FACTURE_ACOMPTE }))
      fireEvent.click(screen.getByRole('button', { name: /Acompte 1.*50/ }))
    }],
  ])('%s : annuler n’écrit ni n’envoie rien', async (_, emettre) => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    const setSavedDocuments = vi.fn()
    render(<DevisSection {...props(vi.fn(), setSavedDocuments)} artisan={certifiee} />)
    await emettre()

    await waitFor(() => expect(confirmer).toHaveBeenCalledTimes(1))
    expect(String(confirmer.mock.calls[0][0])).toContain('Client : A & W SAS')
    expect(setSavedDocuments).not.toHaveBeenCalled()
    expect(f).not.toHaveBeenCalled()
    expect(fetchNextDocNumber).not.toHaveBeenCalled()
    expect(localStorage.getItem(`fixit_documents_${VITFIX_SOCIETE_PROFIL_ID}`)).toBeNull()
    expect(localStorage.getItem(`fixit_drafts_${VITFIX_SOCIETE_PROFIL_ID}`)).toBeNull()
  })
})

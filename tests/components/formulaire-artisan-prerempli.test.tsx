// Vrai formulaire artisan (components/DevisFactureForm.tsx) ouvert sur un document prérempli (Fixy, agenda, fiche
// client, Matériaux, ordre de mission), suites de la PR #976 du 09/12/2026 :
// - il reprend le modèle de l'artisan (IBAN, BIC, TVA…), comme un document vierge : tout document prérempli le perdait ;
// - une ligne à prix TTC (montant dicté à Fixy, export de Matériaux sur /pt) garde ce que paie le client : prix HT avec
//   la TVA, prix TTC à 0 % sans (franchise), y compris quand la lecture de la fiche passe le document en franchise ;
//   une ligne au prix unique du catalogue garde ce prix dans les deux cas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { lignePreremplie } from '@/lib/devis-prerempli'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureForm from '@/components/DevisFactureForm'

const ARTISAN = { id: 'art-prerempli', company_name: 'Jardins Exemple', email: 'contact@jardins.test' } as unknown as ArtisanBasic
const CLE_MODELE = `fixit_devis_template_${ARTISAN.id}`
const MODELE = { tvaEnabled: true, tvaNumber: 'FR 40 123456824', iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP888' }
const PRIX_LIGNE = 'Prix unitaire HT — jusqu\'à 4 décimales (norme étude de prix)'
const LIGNE_FIXY = lignePreremplie({ id: 1, description: 'Élagage', tauxTva: 20, montantTtc: 850 })

const monter = (initialData: unknown) => render(
  <DevisFactureForm artisan={ARTISAN} services={[]} bookings={[]} onBack={vi.fn()} initialData={initialData as never} />,
)
const prixAffiche = () => (screen.getByTitle(PRIX_LIGNE) as HTMLInputElement).value
/** Réponse de /api/artisan-company : forme juridique lue par la vérification de l'entreprise. */
const fiche = (legalForm?: string) => vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(
  String(url).startsWith('/api/artisan-company') && legalForm ? JSON.stringify({ company: { legalForm }, verified: true }) : '{}',
  { status: 200 },
)))

beforeEach(() => {
  localStorage.clear()
  fiche()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('formulaire artisan — document prérempli et modèle de l’artisan', () => {
  it('devis prérempli (fiche client) : TVA et numéro de TVA du modèle repris', () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify(MODELE))
    monter({ docType: 'devis', clientName: 'Jean Dupont' })
    expect(screen.getByDisplayValue(MODELE.tvaNumber)).toBeTruthy()
  })

  it('facture préremplie (rendez-vous de l’agenda) : IBAN et BIC du modèle repris', () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify(MODELE))
    monter({ docType: 'facture', clientName: 'Jean Dupont', clientAddress: '12 rue de la Paix, 69002 Lyon' })
    expect(screen.getByDisplayValue(MODELE.iban)).toBeTruthy()
    expect(screen.getByDisplayValue(MODELE.bic)).toBeTruthy()
  })

  it('facture déjà créée, rouverte : garde ses propres réglages (IBAN vide), le modèle ne s’y mêle pas', () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify(MODELE))
    monter({
      id: '6f1c2a34-0000-4000-8000-00000000d002', docType: 'facture', docNumber: '', status: 'brouillon', clientName: 'Jean Dupont',
      companyStatus: 'ei', tvaEnabled: false, tvaNumber: '', iban: '', bic: '', lines: [],
    })
    expect(screen.queryByDisplayValue(MODELE.iban)).toBeNull()
    expect(screen.queryByDisplayValue(MODELE.bic)).toBeNull()
  })
})

describe('formulaire artisan — ligne préremplie à prix TTC', () => {
  it('TVA du modèle : prix HT (850 € TTC → 708,33 € HT à 20 %)', () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify({ tvaEnabled: true }))
    monter({ docType: 'devis', clientName: 'Dupont', lines: [LIGNE_FIXY] })
    expect(prixAffiche()).toBe('708,33')
  })

  it('sans TVA (franchise) : le prix TTC, ce que paie le client (avant : 708,33 € sans TVA)', () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify({ tvaEnabled: false }))
    monter({ docType: 'devis', clientName: 'Dupont', lines: [LIGNE_FIXY] })
    expect(prixAffiche()).toBe('850')
  })

  it('fiche lue en entreprise individuelle (franchise) après l’ouverture : la ligne reprend son prix TTC', async () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify({ tvaEnabled: true }))
    fiche('Entreprise individuelle')
    monter({ docType: 'devis', clientName: 'Dupont', lines: [LIGNE_FIXY] })
    expect(prixAffiche()).toBe('708,33')
    await waitFor(() => expect(prixAffiche()).toBe('850'))
  })
})

describe('formulaire artisan — prix du catalogue, export de Matériaux', () => {
  const PRESTATION = { name: 'Débouchage', description: '[unit:forfait|min:120|max:120] [scope:mo]', price_ht: 120, price_ttc: 120 }
  const LIGNE_CATALOGUE = lignePreremplie({ id: 1, description: 'Débouchage', tauxTva: 20, unite: 'forfait', prestation: PRESTATION })

  it.each([true, false])('prix unique du catalogue, TVA %s : le même prix (120 €)', (tvaEnabled) => {
    localStorage.setItem(CLE_MODELE, JSON.stringify({ tvaEnabled }))
    monter({ docType: 'devis', clientName: 'Dupont', lines: [LIGNE_CATALOGUE] })
    expect(prixAffiche()).toBe('120')
  })

  // Matériaux sur /pt : 300 € c/ IVA en loja + 15 % de margem = 345 € payés par le client.
  const LIGNE_MATERIAIS = lignePreremplie({ id: 1, description: 'Termoacumulador 200 L', tauxTva: 23, montantTtc: 300 * 1.15 })

  it('export de Matériaux, artisan sans modèle (TVA désactivée par défaut) : 345 €, comme avant (et non 280,49 € sans IVA)', () => {
    monter({ docType: 'devis', lines: [LIGNE_MATERIAIS] })
    expect(prixAffiche()).toBe('345')
  })

  it('export de Matériaux, modèle avec TVA : 280,49 € s/ IVA, 345 € avec l’IVA', () => {
    localStorage.setItem(CLE_MODELE, JSON.stringify({ tvaEnabled: true }))
    monter({ docType: 'devis', lines: [LIGNE_MATERIAIS] })
    expect(prixAffiche()).toBe('280,49')
  })
})

// Pays du client dans le vrai formulaire de devis et facture BTP (components/DevisFactureFormBTP.tsx), défauts relevés
// à la relecture de la PR #1009 (18/12/2026) : l'adresse composée imprimait le nom français du pays (« Suisse » sur un
// orçamento), « Autre » tel quel, et l'Espagne manquait au sélecteur comme à la lecture d'une adresse sur une ligne.
// Le pays s'imprime dans la langue du DOCUMENT (celle de la société) ; le sélecteur garde ses valeurs françaises ; un
// document déjà enregistré garde l'adresse qu'il porte tant que ses champs d'adresse ne changent pas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'

const langue = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async () => ({
  ...(await import('../helpers/mocks-formulaires-devis')).traductions(),
  useTranslation: () => ({ t: (cle: string) => cle, locale: langue.locale }),
  useLocale: () => langue.locale,
}))
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))
// PDF du formulaire simulé : on garde ce que le formulaire lui transmet
const pdf = vi.hoisted(() => ({ entrees: [] as Array<Record<string, unknown>> }))
vi.mock('@/lib/pdf/devis-pdf-v3', () => ({
  generateDevisPdfV3: vi.fn(async (entree: Record<string, unknown>) => { pdf.entrees.push(entree); return { filename: 'x.pdf', fichier: new Uint8Array() } }),
}))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

// Documents en portugais (fiche en langue « pt ») et en français, quelle que soit la langue de l'écran.
const SOCIETE_PT = { id: 'btp-pays-pt', company_name: 'CONSTRUCOES EXEMPLO LDA', email: 'geral@example.com', language: 'pt' } as unknown as ArtisanBasic
const SOCIETE_FR = { id: 'btp-pays-fr', company_name: 'BATIR EXEMPLE SAS', email: 'contact@batir.test', language: 'fr' } as unknown as ArtisanBasic

const monter = (artisan: ArtisanBasic, initialData: unknown) => render(
  <DevisFactureFormBTP artisan={artisan} services={[]} bookings={[]} onBack={vi.fn()} initialData={initialData as never} />,
)
/** Sélecteur « Pays » (ses libellés ne sont pas reliés aux champs) : celui qui propose le Luxembourg. */
const selecteurPays = () => document.querySelector('option[value="Luxembourg"]')?.closest('select') as HTMLSelectElement
/** Brouillons enregistrés automatiquement par le formulaire (adresse composée comprise). */
const brouillons = (artisan: ArtisanBasic) => JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]') as Array<Record<string, unknown>>
const adresseEnregistree = (artisan: ArtisanBasic, attendue: string) =>
  waitFor(() => expect(brouillons(artisan)[0]?.clientAddress).toBe(attendue), { timeout: 5000 })
/** « + Importer depuis la base client », puis le client `nom` dans la liste. */
const importer = async (nom: string) => {
  fireEvent.click(screen.getByRole('button', { name: '+ Importer depuis la base client' }))
  fireEvent.click(await screen.findByText(nom))
}

/** Devis neuf, champs d'adresse remplis (fiche client détaillée), sans pays : celui de la société par défaut. */
const DEVIS_NEUF = { docType: 'devis', clientName: 'Cliente Exemplo', clientStreet: 'Rue du Rhône 1', clientPostalCode: '1204', clientCity: 'Genève' }
const LIGNES = { lines: [{ id: 1, description: 'Pintura', qty: 1, unit: 'u', priceHT: 100, tvaRate: 23, totalHT: 100 }], materialLines: [], fraisLines: [] }

beforeEach(() => {
  localStorage.clear()
  langue.locale = 'fr'
  pdf.entrees.length = 0
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('formulaire BTP — pays imprimé dans la langue du document', () => {
  it.each([
    ['Suisse', 'Rue du Rhône 1, 1204 Genève, Suíça'],
    ['Belgique', 'Rue du Rhône 1, 1204 Genève, Bélgica'],
    ['Luxembourg', 'Rue du Rhône 1, 1204 Genève, Luxemburgo'],
    ['Espagne', 'Rue du Rhône 1, 1204 Genève, Espanha'],
    ['Portugal', 'Rue du Rhône 1, 1204 Genève, Portugal'],
    ['France', 'Rue du Rhône 1, 1204 Genève'],
  ])('orçamento d’une société portugaise, pays « %s » : %s (valeur enregistrée inchangée)', async (pays, attendue) => {
    monter(SOCIETE_PT, DEVIS_NEUF)
    fireEvent.change(selecteurPays(), { target: { value: pays } })

    await adresseEnregistree(SOCIETE_PT, attendue)
    expect(brouillons(SOCIETE_PT)[0].clientCountry).toBe(pays)
  })

  it.each([
    ['Suisse', 'Rue du Rhône 1, 1204 Genève, Suisse'],
    ['Belgique', 'Rue du Rhône 1, 1204 Genève, Belgique'],
    ['Espagne', 'Rue du Rhône 1, 1204 Genève, Espagne'],
    ['France', 'Rue du Rhône 1, 1204 Genève'],
  ])('devis d’une société française, même sur un écran portugais, pays « %s » : %s', async (pays, attendue) => {
    langue.locale = 'pt'
    monter(SOCIETE_FR, DEVIS_NEUF)
    fireEvent.change(selecteurPays(), { target: { value: pays } })

    await adresseEnregistree(SOCIETE_FR, attendue)
  })

  it.each([
    ['portugaise', SOCIETE_PT],
    ['française', SOCIETE_FR],
  ])('société %s : « Autre » n’est jamais imprimé', async (_nom, societe) => {
    monter(societe, { ...DEVIS_NEUF, clientStreet: 'Hauptstraße 1', clientPostalCode: '10115', clientCity: 'Berlin' })
    fireEvent.change(selecteurPays(), { target: { value: 'Autre' } })

    await adresseEnregistree(societe, 'Hauptstraße 1, 10115 Berlin')
    expect(brouillons(societe)[0].clientCountry).toBe('Autre')
  })

  // Adresse sur une ligne terminée par « Autre » (fiche client composée avec la valeur du sélecteur, bouton « Devis ») :
  // elle restait entière dans la rue, « Autre » compris (relecture adverse du 18/12/2026).
  it('adresse sur une ligne terminée par « Autre » : découpée, pays « Autre », non imprimé', async () => {
    monter(SOCIETE_FR, { docType: 'devis', clientName: 'Client Exemple', clientAddress: 'Hauptstraße 1, 10115 Berlin, Autre' })

    expect(screen.getByDisplayValue('Hauptstraße 1')).toBeTruthy()
    expect(selecteurPays().value).toBe('Autre')
    await adresseEnregistree(SOCIETE_FR, 'Hauptstraße 1, 10115 Berlin')
  })
})

describe('formulaire BTP — l’Espagne', () => {
  it('au sélecteur, sous son nom dans la langue de l’écran, valeur française', () => {
    monter(SOCIETE_PT, DEVIS_NEUF)
    expect((screen.getByRole('option', { name: 'Espagne' }) as HTMLOptionElement).value).toBe('Espagne')
    cleanup()
    langue.locale = 'pt'
    monter(SOCIETE_PT, DEVIS_NEUF)
    expect((screen.getByRole('option', { name: 'Espanha' }) as HTMLOptionElement).value).toBe('Espagne')
  })

  it('client espagnol d’une société portugaise, adresse sur une ligne : découpée, pays Espagne, « Espanha » imprimé', async () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Cliente Exemplo', clientAddress: 'Calle Mayor 1, 28013 Madrid, España' })

    expect(screen.getByDisplayValue('Calle Mayor 1')).toBeTruthy()
    expect(screen.getByDisplayValue('28013')).toBeTruthy()
    expect(screen.getByDisplayValue('Madrid')).toBeTruthy()
    expect(selecteurPays().value).toBe('Espagne')
    await adresseEnregistree(SOCIETE_PT, 'Calle Mayor 1, 28013 Madrid, Espanha')
  })

  it('société française, adresse sur une ligne au nom portugais du pays : lue, imprimée en français', async () => {
    monter(SOCIETE_FR, { docType: 'devis', clientName: 'Client Exemple', clientAddress: 'Calle Mayor 1, 28013 Madrid, Espanha' })

    expect(selecteurPays().value).toBe('Espagne')
    await adresseEnregistree(SOCIETE_FR, 'Calle Mayor 1, 28013 Madrid, Espagne')
  })
})

describe('formulaire BTP — document déjà enregistré : son adresse reste celle qu’il porte', () => {
  const ENREGISTRE = {
    ...LIGNES, docType: 'devis', clientName: 'Cliente Exemplo', clientStreet: 'Rue Haute 1', clientPostalCode: '1000',
    clientCity: 'Bruxelles', clientCountry: 'Belgique', clientAddress: 'Rue Haute 1, 1000 Bruxelles, Belgique',
  }

  // Sans identifiant (ancien stockage), un horodatage ou un numéro légal suffit (documentExistant,
  // lib/statut-juridique-btp.ts) : son PDF imprimait « Bélgica » (relecture adverse du 18/12/2026).
  it.each([
    ['avec son identifiant', { id: '6f1c2a34-0000-4000-8000-00000000e001' }],
    ['sans identifiant', {}],
  ])('orçamento émis au pays « Belgique », %s : son PDF garde l’adresse enregistrée, nom français compris', async (_cas, identifiant) => {
    monter(SOCIETE_PT, {
      ...ENREGISTRE, ...identifiant, docNumber: 'ORC-2026-001', status: 'envoye',
      savedAt: '2026-12-01T10:00:00.000Z', sentAt: '2026-12-01T10:00:00.000Z',
    })
    fireEvent.click(screen.getByText('Télécharger PDF'))

    await waitFor(() => expect(pdf.entrees).toHaveLength(1))
    expect(pdf.entrees[0].clientAddress).toBe('Rue Haute 1, 1000 Bruxelles, Belgique')
  })

  it('brouillon au pays « Belgique » : réenregistré à l’identique, recomposé en portugais dès qu’un champ d’adresse change', async () => {
    monter(SOCIETE_PT, { ...ENREGISTRE, id: '6f1c2a34-0000-4000-8000-00000000e002', docNumber: '', status: 'brouillon', savedAt: '2026-12-01T10:00:00.000Z' })
    await waitFor(() => expect(brouillons(SOCIETE_PT)).toHaveLength(1), { timeout: 5000 })
    expect(brouillons(SOCIETE_PT)[0].clientAddress).toBe('Rue Haute 1, 1000 Bruxelles, Belgique')

    fireEvent.change(screen.getByDisplayValue('Rue Haute 1'), { target: { value: 'Rue Haute 2' } })

    await adresseEnregistree(SOCIETE_PT, 'Rue Haute 2, 1000 Bruxelles, Bélgica')
  })

  it('brouillon au pays « Autre » : « Autre » disparaît dès qu’un champ d’adresse change', async () => {
    monter(SOCIETE_FR, {
      ...ENREGISTRE, id: '6f1c2a34-0000-4000-8000-00000000e003', docNumber: '', status: 'brouillon', savedAt: '2026-12-01T10:00:00.000Z',
      clientCountry: 'Autre', clientAddress: 'Rue Haute 1, 1000 Bruxelles, Autre',
    })
    await waitFor(() => expect(brouillons(SOCIETE_FR)).toHaveLength(1), { timeout: 5000 })
    expect(brouillons(SOCIETE_FR)[0].clientAddress).toBe('Rue Haute 1, 1000 Bruxelles, Autre')

    fireEvent.change(screen.getByDisplayValue('Bruxelles'), { target: { value: 'Ixelles' } })

    await adresseEnregistree(SOCIETE_FR, 'Rue Haute 1, 1000 Ixelles')
  })

  // La garde ne vaut que pour les champs détaillés du document : revenus vides (client importé sans adresse), ils ne
  // ramènent pas l'adresse sur une ligne qu'il portait avant le premier client importé.
  it('document numéroté sans champs détaillés : un client importé sans adresse n’y remet pas l’ancienne', async () => {
    localStorage.setItem(`fixit_manual_clients_${SOCIETE_PT.id}`, JSON.stringify([
      { id: 'client-manuel-1', name: 'Rui Costa', street: 'Rua Nova 5', city: 'Braga', country: 'Portugal' },
      { id: 'client-manuel-2', name: 'Ana Sousa', country: 'Portugal' },
    ]))
    monter(SOCIETE_PT, {
      ...LIGNES, id: '6f1c2a34-0000-4000-8000-00000000e004', docType: 'devis', docNumber: 'ORC-2026-004', status: 'brouillon',
      savedAt: '2026-12-01T10:00:00.000Z', clientName: 'Cliente Exemplo', clientCountry: 'Portugal',
      clientAddress: 'Rua das Flores 12, 4700-123 Braga',
    })

    await importer('Rui Costa')
    await adresseEnregistree(SOCIETE_PT, 'Rua Nova 5, Braga, Portugal')
    await importer('Ana Sousa')
    await adresseEnregistree(SOCIETE_PT, '')
  })

  // Duplicata BTP (components/dashboard/DevisSection.tsx) : nouvel identifiant marqué isDuplicate, sans numéro ni
  // horodatage. C'est un document neuf : il gardait l'adresse du devis copié, nom français ou « Autre » compris
  // (relecture adverse du 18/12/2026).
  it.each([
    ['portugaise', 'Belgique', 'Rue Haute 1, 1000 Bruxelles, Bélgica', SOCIETE_PT],
    ['française', 'Autre', 'Rue Haute 1, 1000 Bruxelles', SOCIETE_FR],
  ])('duplicata d’un devis d’une société %s au pays « %s » : %s', async (_nom, pays, attendue, societe) => {
    monter(societe, {
      ...ENREGISTRE, id: '6f1c2a34-0000-4000-8000-00000000e005', isDuplicate: true, clientCountry: pays,
      clientAddress: `Rue Haute 1, 1000 Bruxelles, ${pays}`,
    })

    await adresseEnregistree(societe, attendue)
  })
})

// Client importé une seconde fois (e-mail rafraîchi, deux contacts à la même adresse) : ses champs sont déjà à l'écran,
// l'adresse n'est pas recomposée, et celle de sa fiche (components/dashboard/ClientsSection.tsx : pays en français,
// « Autre ») la remplaçait (relecture adverse du 18/12/2026).
describe('formulaire BTP — client de la base importé deux fois', () => {
  it.each([
    ['Suisse', 'Rue du Rhône 1, 1204 Genève, Suíça'],
    ['Autre', 'Rue du Rhône 1, 1204 Genève'],
  ])('orçamento, fiche au pays « %s » : %s', async (pays, attendue) => {
    localStorage.setItem(`fixit_manual_clients_${SOCIETE_PT.id}`, JSON.stringify([{
      id: 'client-manuel-3', name: 'Hans Muster', street: 'Rue du Rhône 1', postalCode: '1204', city: 'Genève', country: pays,
      mainAddress: `Rue du Rhône 1, 1204 Genève, ${pays}`,
    }]))
    monter(SOCIETE_PT, { ...LIGNES, docType: 'devis', clientName: 'Cliente Exemplo' })
    await importer('Hans Muster')
    await adresseEnregistree(SOCIETE_PT, attendue)

    await importer('Hans Muster')
    fireEvent.click(screen.getByText('Télécharger PDF'))

    await waitFor(() => expect(pdf.entrees).toHaveLength(1))
    expect(pdf.entrees[0].clientAddress).toBe(attendue)
  })
})

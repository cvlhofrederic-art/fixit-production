// Vrai formulaire BTP (components/DevisFactureFormBTP.tsx) : adresse du client reçue sur une seule ligne (rendez-vous
// de l'agenda, Fixy, ancienne fiche client), décision du 09/12/2026. Les champs détaillés (rue, code postal, ville),
// obligatoires, restaient vides, et pour une société portugaise l'adresse devenait « Portugal » (le pays seul était
// recomposé en adresse). Elle est désormais découpée dans ces champs ; un document numéroté garde ce qu'il porte.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

// Société portugaise (documents portugais : fiche en langue « pt ») et société française.
const SOCIETE_PT = { id: 'btp-adresse-pt', company_name: 'CONSTRUCOES EXEMPLO LDA', email: 'geral@example.com', language: 'pt' } as unknown as ArtisanBasic
const SOCIETE_FR = { id: 'btp-adresse-fr', company_name: 'BATIR EXEMPLE SAS', email: 'contact@batir.test' } as unknown as ArtisanBasic

const monter = (artisan: ArtisanBasic, initialData: unknown) => render(
  <DevisFactureFormBTP artisan={artisan} services={[]} bookings={[]} onBack={vi.fn()} initialData={initialData as never} />,
)
/** Champ « Numéro et rue » (repéré par son exemple : ses libellés ne sont pas reliés aux champs). */
const champRue = () => screen.getByPlaceholderText('14 rue Colbert') as HTMLInputElement
/** Brouillons enregistrés automatiquement par le formulaire (adresse composée comprise). */
const brouillons = (artisan: ArtisanBasic) => JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]') as Array<Record<string, unknown>>

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('formulaire BTP — adresse du client sur une seule ligne', () => {
  it('société portugaise, devis prérempli : rue, code postal et ville remplis ; adresse complète, pas « Portugal »', async () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva', clientAddress: 'Rua das Flores 12, 4700-123 Braga' })

    expect(screen.getByDisplayValue('Rua das Flores 12')).toBeTruthy()
    expect(screen.getByDisplayValue('4700-123')).toBeTruthy()
    expect(screen.getByDisplayValue('Braga')).toBeTruthy()
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe('Rua das Flores 12, 4700-123 Braga, Portugal'), { timeout: 5000 })
  })

  it('société française, rendez-vous de l’agenda : découpée, adresse identique', async () => {
    monter(SOCIETE_FR, { docType: 'devis', clientName: 'Jean Dupont', clientAddress: '12 rue de la Paix, 69002 Lyon' })

    expect(screen.getByDisplayValue('12 rue de la Paix')).toBeTruthy()
    expect(screen.getByDisplayValue('69002')).toBeTruthy()
    expect(screen.getByDisplayValue('Lyon')).toBeTruthy()
    await waitFor(() => expect(brouillons(SOCIETE_FR)[0]?.clientAddress).toBe('12 rue de la Paix, 69002 Lyon'), { timeout: 5000 })
  })

  it('sans code postal : toute la ligne dans la rue, rien d’inventé', () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Dupont', clientAddress: 'Résidence Les Pins' })
    expect(screen.getByDisplayValue('Résidence Les Pins')).toBeTruthy()
  })

  it('brouillon numéroté sans champs détaillés : ni découpé, ni réduit à « Portugal »', async () => {
    monter(SOCIETE_PT, {
      id: '6f1c2a34-0000-4000-8000-00000000d003', docType: 'devis', docNumber: 'ORC-2026-007', status: 'brouillon',
      clientName: 'Ana Silva', clientAddress: 'Rua das Flores 12, 4700-123 Braga', savedAt: '2026-11-13T10:00:00.000Z',
      lines: [{ id: 1, description: 'Pintura', qty: 1, unit: 'u', priceHT: 100, tvaRate: 23, totalHT: 100 }],
      materialLines: [], fraisLines: [], notes: '',
    })

    expect(screen.queryByDisplayValue('4700-123')).toBeNull()
    await waitFor(() => expect(brouillons(SOCIETE_PT)).toHaveLength(1), { timeout: 5000 })
    expect(brouillons(SOCIETE_PT)[0].clientAddress).toBe('Rua das Flores 12, 4700-123 Braga')
  })
})

// Relecture du 09/12/2026 : brouillons enregistrés avant la saisie de l'adresse, pays en fin de ligne, champs vidés.
describe('formulaire BTP — adresse sur une ligne, cas relevés à la relecture', () => {
  const BROUILLON = {
    id: '6f1c2a34-0000-4000-8000-00000000d004', docType: 'devis', status: 'brouillon', clientName: 'Ana Silva',
    savedAt: '2026-12-01T10:00:00.000Z', lines: [{ id: 1, description: 'Pintura', qty: 1, unit: 'u', priceHT: 100, tvaRate: 23, totalHT: 100 }],
    materialLines: [], fraisLines: [], notes: '',
  }

  it('brouillon non numéroté enregistré à l’adresse « Portugal » : rue vide, adresse gardée (elle devenait « Portugal, Portugal »)', async () => {
    monter(SOCIETE_PT, { ...BROUILLON, clientAddress: 'Portugal', clientCountry: 'Portugal' })

    expect(champRue().value).toBe('')
    await waitFor(() => expect(brouillons(SOCIETE_PT)).toHaveLength(1), { timeout: 5000 })
    expect(brouillons(SOCIETE_PT)[0].clientAddress).toBe('Portugal')
  })

  it('ligne terminée par le pays, sans code postal : le pays n’est pas recomposé deux fois', async () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva', clientAddress: 'Rua das Flores 12, Braga, Portugal' })

    expect(champRue().value).toBe('Rua das Flores 12, Braga')
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe('Rua das Flores 12, Braga, Portugal'), { timeout: 5000 })
  })

  it('rue, code postal et ville vidés : l’adresse du document aussi (l’ancienne restait sur le PDF)', async () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva', clientAddress: 'Rua das Flores 12, 4700-123 Braga' })
    for (const exemple of ['14 rue Colbert', '13001', 'Marseille']) {
      fireEvent.change(screen.getByPlaceholderText(exemple), { target: { value: '' } })
    }

    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe(''), { timeout: 5000 })
  })
})

// Seconde relecture du 09/12/2026 : client importé de la base dont la fiche n'a que l'adresse sur une ligne (client d'un
// rendez-vous, ancienne fiche), adresse d'un autre pays que celui de la société.
describe('formulaire BTP — client importé de la base, pays de l’adresse', () => {
  /** Clients saisis à la main dans la base clients, seuls proposés ici (l'appel des clients enregistrés rend une liste vide). */
  const clientsManuels = (artisan: ArtisanBasic, clients: unknown[]) =>
    localStorage.setItem(`fixit_manual_clients_${artisan.id}`, JSON.stringify(clients))
  /** « + Importer depuis la base client », puis le client `nom` dans la liste. */
  const importer = async (nom: string) => {
    fireEvent.click(screen.getByRole('button', { name: '+ Importer depuis la base client' }))
    fireEvent.click(await screen.findByText(nom))
  }
  const ADRESSE_SAISIE = 'Rua das Flores 12, 4700-123 Braga, Portugal'

  it('adresse détaillée remplie, client importé sans champs détaillés : son adresse découpée et gardée (elle était vidée)', async () => {
    clientsManuels(SOCIETE_PT, [{ id: 'client-manuel-1', name: 'Rui Costa', mainAddress: 'Avenida da Liberdade 200, 4710-251 Braga' }])
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva', clientAddress: 'Rua das Flores 12, 4700-123 Braga' })
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe(ADRESSE_SAISIE), { timeout: 5000 })

    await importer('Rui Costa')

    expect(champRue().value).toBe('Avenida da Liberdade 200')
    expect(screen.getByDisplayValue('4710-251')).toBeTruthy()
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe('Avenida da Liberdade 200, 4710-251 Braga, Portugal'), { timeout: 5000 })
  })

  it('fiche réduite au pays : l’adresse reçue reste (le formulaire ne vide que celle qu’il a composée)', async () => {
    clientsManuels(SOCIETE_PT, [{ id: 'client-manuel-2', name: 'Rui Costa', mainAddress: 'Portugal' }])
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva', clientAddress: 'Rua das Flores 12, 4700-123 Braga' })
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe(ADRESSE_SAISIE), { timeout: 5000 })

    await importer('Rui Costa')

    expect(champRue().value).toBe('')
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe('Portugal'), { timeout: 5000 })
  })

  it('société portugaise, client français importé (fiche sans champs détaillés) : France, « Portugal » n’est pas ajouté', async () => {
    clientsManuels(SOCIETE_PT, [{ id: 'client-manuel-3', name: 'Jean Dupont', mainAddress: '12 rue de la Paix, 69002 Lyon' }])
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva' })

    await importer('Jean Dupont')

    expect(screen.getByDisplayValue('Lyon')).toBeTruthy()
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe('12 rue de la Paix, 69002 Lyon'), { timeout: 5000 })
  })

  it('fiche détaillée : ses champs tels quels, son adresse sur une ligne n’y est pas mêlée', async () => {
    clientsManuels(SOCIETE_PT, [{
      id: 'client-manuel-4', name: 'Rui Costa', street: 'Rua Nova 5', city: 'Braga', mainAddress: 'Avenida da Liberdade 200, 4710-251 Braga',
    }])
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva' })

    await importer('Rui Costa')

    expect(champRue().value).toBe('Rua Nova 5')
    expect(screen.queryByDisplayValue('4710-251')).toBeNull()
  })

  it('société portugaise, adresse française sans pays : France, « Portugal » n’est plus ajouté', async () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Jean Dupont', clientAddress: '12 rue de la Paix, 69002 Lyon' })

    expect(screen.getByDisplayValue('Lyon')).toBeTruthy()
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe('12 rue de la Paix, 69002 Lyon'), { timeout: 5000 })
  })

  // Troisième relecture du 09/12/2026 : la base clients enregistre le pays « France » par défaut
  // (components/dashboard/ClientsSection.tsx), même sur une fiche sans champs détaillés. Ce pays passait devant celui de
  // son adresse : « Portugal » disparaissait du document.
  it('fiche sans champs détaillés au pays « France » par défaut : le pays de son adresse est gardé', async () => {
    clientsManuels(SOCIETE_PT, [{ id: 'client-manuel-5', name: 'Rui Costa', mainAddress: ADRESSE_SAISIE, country: 'France' }])
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Ana Silva' })

    await importer('Rui Costa')

    expect(champRue().value).toBe('Rua das Flores 12')
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe(ADRESSE_SAISIE), { timeout: 5000 })
  })

  it('bouton « Devis » d’une telle fiche (document prérempli) : le pays de son adresse est gardé', async () => {
    monter(SOCIETE_PT, { docType: 'devis', clientName: 'Rui Costa', clientAddress: ADRESSE_SAISIE, clientCountry: 'France' })

    expect(champRue().value).toBe('Rua das Flores 12')
    await waitFor(() => expect(brouillons(SOCIETE_PT)[0]?.clientAddress).toBe(ADRESSE_SAISIE), { timeout: 5000 })
  })

  it('société française, pays écrit après la ville sans virgule : il n’est écrit qu’une fois', async () => {
    clientsManuels(SOCIETE_FR, [{ id: 'client-manuel-6', name: 'Rui Costa', mainAddress: 'Rua das Flores 12, 4700-123 Braga - Portugal' }])
    monter(SOCIETE_FR, { docType: 'devis', clientName: 'Ana Silva' })

    await importer('Rui Costa')

    expect(screen.getByDisplayValue('Braga')).toBeTruthy()
    await waitFor(() => expect(brouillons(SOCIETE_FR)[0]?.clientAddress).toBe(ADRESSE_SAISIE), { timeout: 5000 })
  })
})

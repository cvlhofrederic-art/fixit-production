// Références de chantier (CarnetDeVisiteSection) : ce qui part au serveur, ce qui se range dans le navigateur et dans quel
// ordre, le retrait et le filtre, pour chaque rôle qui ouvre l'écran.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) } },
}))
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import CarnetDeVisiteSection from '@/components/dashboard/CarnetDeVisiteSection'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

type Role = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

const ARTISAN = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', slug: 'exemple', categories: [] } as unknown as Artisan
const CLE = 'fixit_portfolio_fiche-1'
const URL_DEPOSEE = 'https://essai.test/portfolio/nouvelle.jpg'
const GARDEES = [
  { id: 'a', url: 'https://essai.test/a.jpg', title: 'Mur A', category: 'Neuf', uploadedAt: '2030-02-01T10:00:00.000Z', montantHT: '1500' },
  { id: 'b', url: 'https://essai.test/b.jpg', title: 'Toit B', category: 'Charpente / Couverture', uploadedAt: '2030-01-01T10:00:00.000Z' },
]
const MAINTENANT = new Date('2030-03-04T09:00:00.000Z')

const gardees = () => JSON.parse(localStorage.getItem(CLE) ?? 'null')
const afficher = (orgRole: Role) => render(<LanguageProvider initialLocale="fr"><CarnetDeVisiteSection artisan={ARTISAN} orgRole={orgRole} /></LanguageProvider>)
const envois = () => vi.mocked(fetch).mock.calls.filter(([adresse]) => String(adresse) === '/api/upload')

function choisirUnePhoto(container: HTMLElement, nom = 'mur_du-jardin.v2.jpg') {
  const fichier = new File(['x'], nom, { type: 'image/jpeg' })
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [fichier] } })
  return fichier
}
const champ = (libelle: RegExp) => screen.getByText(libelle, { selector: 'label' }).parentElement!.querySelector('input, select')!
const remplir = (libelle: RegExp, valeur: string) => fireEvent.change(champ(libelle), { target: { value: valeur } })

async function ajouter(container: HTMLElement, bouton: RegExp) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: bouton })) })
  await waitFor(() => expect(container.querySelector('.v22-modal')).toBeNull())
}

beforeEach(() => {
  localStorage.setItem(CLE, JSON.stringify(GARDEES))
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ url: URL_DEPOSEE }))))
  URL.createObjectURL = () => 'blob:http://localhost/apercu'
})
afterEach(() => {
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Références de chantier : ajout', () => {
  it('envoie le fichier dans le dossier du compte, puis range la référence en tête, avec tous ses champs', async () => {
    const { container } = afficher('pro_societe')
    const fichier = choisirUnePhoto(container)
    expect(champ(/Intitulé/)).toHaveValue('mur du jardin.v2')
    expect(champ(/Catégorie/)).toHaveValue('Gros œuvre / Maçonnerie')
    remplir(/Maître d'ouvrage/, 'Client Exemple')
    remplir(/Montant HT/, '2500')
    remplir(/Corps de métier/, 'Maçonnerie')
    await ajouter(container, /Ajouter ce chantier/)

    expect(envois()).toHaveLength(1)
    const [, options] = envois()[0]
    expect(options).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer jeton-essai' } })
    expect([...(options!.body as FormData).entries()]).toEqual([['file', fichier], ['bucket', 'artisan-documents'], ['folder', 'portfolio/fiche-1']])
    expect(gardees()).toEqual([
      {
        id: String(MAINTENANT.getTime()), url: URL_DEPOSEE, title: 'mur du jardin.v2', category: 'Gros œuvre / Maçonnerie', uploadedAt: MAINTENANT.toISOString(),
        maitreOuvrage: 'Client Exemple', montantHT: '2500', corps: 'Maçonnerie',
      },
      ...GARDEES,
    ])
  })

  it.each([
    ['artisan', /Ajouter ce chantier/, 'Gros œuvre / Maçonnerie'],
    ['pro_societe', /Ajouter ce chantier/, 'Gros œuvre / Maçonnerie'],
    ['pro_conciergerie', /Ajouter la réalisation/, 'Autre'],
    ['pro_gestionnaire', /Ajouter la réalisation/, 'Autre'],
  ] as const)('%s : les champs facultatifs laissés vides ne sont pas rangés', async (role, bouton, categorie) => {
    const { container } = afficher(role)
    choisirUnePhoto(container)
    await ajouter(container, bouton)
    expect(Object.keys(gardees()[0])).toEqual(['id', 'url', 'title', 'category', 'uploadedAt'])
    expect(gardees()[0].category).toBe(categorie)
  })

  it('repart d’un formulaire vide après un ajout', async () => {
    const { container } = afficher('pro_societe')
    choisirUnePhoto(container)
    remplir(/Catégorie/, 'Neuf')
    remplir(/Montant HT/, '2500')
    await ajouter(container, /Ajouter ce chantier/)
    choisirUnePhoto(container, 'autre.jpg')
    expect([champ(/Intitulé/), champ(/Catégorie/), champ(/Montant HT/)].map((e) => (e as HTMLInputElement).value)).toEqual(['autre', 'Gros œuvre / Maçonnerie', ''])
  })

  it('sans titre, rien ne peut partir ; pendant l’envoi, le bouton attend', async () => {
    const { container } = afficher('pro_societe')
    choisirUnePhoto(container)
    remplir(/Intitulé/, '  ')
    expect(screen.getByRole('button', { name: /Ajouter ce chantier/ })).toBeDisabled()
    remplir(/Intitulé/, 'Mur')
    let repondre: (reponse: Response) => void = () => {}
    vi.mocked(fetch).mockImplementation(async (adresse) => (adresse === '/api/upload'
      ? new Promise((resolve) => { repondre = resolve })
      : new Response('{}')))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Ajouter ce chantier/ })) })
    expect(screen.getByRole('button', { name: /Upload/ })).toBeDisabled()
    await act(async () => { repondre(new Response(JSON.stringify({ url: URL_DEPOSEE }))) })
    await waitFor(() => expect(container.querySelector('.v22-modal')).toBeNull())
    expect(gardees()).toHaveLength(3)
  })
})

describe.each(['artisan', 'pro_societe', 'pro_conciergerie'] as const)('Références de chantier, %s : liste', (role) => {
  const societe = role !== 'pro_conciergerie'
  const cartes = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(societe ? '.v5-gal-card' : '.v22-card')]

  it('retire la référence choisie, et elle seule', () => {
    const { container } = afficher(role)
    fireEvent.click(within(cartes(container)[0]).getByRole('button', { name: '✕' }))
    expect(cartes(container)).toHaveLength(1)
    expect(gardees()).toEqual([GARDEES[1]])
  })

  it('stockage du navigateur plein : la carte retirée disparaît quand même de l’écran', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = afficher(role)
    const refus = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    fireEvent.click(within(cartes(container)[0]).getByRole('button', { name: '✕' }))
    refus.mockRestore()
    expect(cartes(container)).toHaveLength(1)
    expect(gardees()).toEqual(GARDEES)
  })
})

describe('Références de chantier : filtre', () => {
  it('ne propose que les catégories présentes, dans l’ordre de la liste, et filtre', () => {
    const { container } = afficher('pro_societe')
    const onglets = [...container.querySelectorAll('.v5-tab-b')]
    expect(onglets.map((onglet) => onglet.textContent)).toEqual(['Toutes', 'Charpente / Couverture', 'Neuf'])
    fireEvent.click(onglets[2])
    expect([...container.querySelectorAll('.v5-gal-ttl')].map((titre) => titre.textContent)).toEqual(['Mur A'])
  })

  it('une liste illisible s’ouvre vide', () => {
    localStorage.setItem(CLE, '{pas du JSON')
    const { container } = afficher('pro_societe')
    expect(container.querySelector('.v5-gal')).toBeNull()
    expect(screen.getByText('Aucun chantier de référence')).toBeInTheDocument()
  })
})

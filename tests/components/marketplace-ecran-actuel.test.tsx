// tests/components/marketplace-ecran-actuel.test.tsx
//
// Marketplace, écran d'origine (société BTP et artisan) : ce qu'il demande au serveur, ce qu'il envoie et ce qu'il dit
// ensuite. Écrits sur l'ancien code avant d'en sortir la logique vers hooks/dashboard/ : ils décrivent ce que l'écran
// fait, défauts compris (échecs muets, « Annonce supprimée » dit sans lire la réponse).

import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ jeton: 'jeton-de-session' as string | null }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: h.jeton ? { access_token: h.jeton } : null } })) } },
}))

import MarketplaceProBTPSection from '@/components/dashboard/MarketplaceProBTPSection'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

const SOCIETE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Bâtiment du Banc', phone: '0100000000' } as Artisan
const RACINE = '/api/marketplace-btp'
const JETON = 'Bearer jeton-de-session'

const annonce = (id: string, title: string, plus: Record<string, unknown> = {}) => ({
  id, user_id: 'compte-2', title, categorie: 'outillage_pro', type_annonce: 'location', country: 'FR', etat: 'bon', accessible_ae: false,
  status: 'active', vues: 3, created_at: '2026-01-02T10:00:00Z', updated_at: '2026-01-02T10:00:00Z', ...plus,
})
const demande = (id: string, listing_id: string, plus: Record<string, unknown> = {}) => ({
  id, listing_id, buyer_user_id: 'compte-3', type_demande: 'location', message: `Message ${id}`, status: 'pending', created_at: '2026-01-03T10:00:00Z', ...plus,
})

interface Appel { url: string; methode: string; jeton: string | undefined; corps: unknown }
let appels: Appel[]
let publiques: unknown[]
let miennes: unknown[]
let recues: Record<string, unknown[]>
/** Statut rendu à une écriture. */
let statutEcriture: number

const lireRoute = (url: string): unknown => {
  if (url.includes('user_id=')) return { listings: miennes }
  if (url.startsWith(`${RACINE}?`)) return { listings: publiques }
  return { demandes: recues[url.split('/')[3]] ?? [] }
}
const ecritures = () => appels.filter((appel) => appel.methode !== 'GET')
const lectures = (debut: string) => appels.filter((appel) => appel.methode === 'GET' && appel.url.startsWith(debut))
const pause = () => act(async () => { await new Promise((fin) => setTimeout(fin, 0)) })
const appuyer = async (nom: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name: nom })); await pause() }
const champ = (libelle: string) => {
  const zone = screen.getByText(libelle).parentElement?.querySelector('input, select, textarea')
  if (!zone) throw new Error(`Champ absent : ${libelle}`)
  return zone
}
const taper = (libelle: string, value: string) => fireEvent.change(champ(libelle), { target: { value } })

beforeEach(() => {
  h.jeton = 'jeton-de-session'
  appels = []
  statutEcriture = 200
  publiques = [annonce('p1', 'Nacelle'), annonce('p2', 'Compresseur', { type_annonce: 'vente_location' }), annonce('p3', 'Echelle', { user_id: 'compte-1' })]
  miennes = [
    annonce('m1', 'Groupe électrogène', { user_id: 'compte-1', vues: 12, description: 'Révisé', prix_location_jour: 40, marque: 'Marque A' }),
    annonce('m2', 'Coffrages', { user_id: 'compte-1', vues: 5, status: 'paused', categorie: 'materiaux_gros', type_annonce: 'vente', prix_vente: 900 }),
  ]
  recues = { m1: [demande('d1', 'm1')], m2: [demande('d2', 'm2', { type_demande: 'achat', status: 'accepted', created_at: '2026-01-05T10:00:00Z' })] }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const methode = init.method ?? 'GET'
    appels.push({ url, methode, jeton: new Headers(init.headers).get('authorization') ?? undefined, corps: init.body ? JSON.parse(String(init.body)) : undefined })
    const ecriture = methode !== 'GET'
    return new Response(JSON.stringify(ecriture ? {} : lireRoute(url)), { status: ecriture ? statutEcriture : 200 })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

type Role = 'pro_societe' | 'artisan'
async function ouvrir(langue: 'fr' | 'pt' = 'fr', role: Role = 'pro_societe', pays?: 'FR' | 'PT') {
  render(<LanguageProvider initialLocale={langue}><MarketplaceProBTPSection artisan={SOCIETE} orgRole={role} pays={pays} /></LanguageProvider>)
  await pause()
}

describe('annonces publiques', () => {
  it("se lisent sans jeton, une fois à l'arrivée", async () => {
    await ouvrir()
    expect(lectures(`${RACINE}?`).filter(({ url }) => !url.includes('user_id'))).toEqual([{ url: `${RACINE}?`, methode: 'GET', jeton: undefined, corps: undefined }])
    expect(screen.getByRole('button', { name: /^Parcourir/ })).toHaveTextContent('Parcourir3')
  })
  it("un prix ramené à zéro depuis l'autre écran ne s'écrit pas", async () => {
    publiques = [annonce('p1', 'Nacelle', { prix_vente: 0, prix_location_jour: 90 }), annonce('p2', 'Étais', { prix_vente: 0, prix_location_jour: 0 })]
    await ouvrir()
    expect(screen.getByText(/90\s€\/jour/).parentElement?.textContent).toMatch(/^90\s€\/jour$/)
    expect(screen.getByText('Prix à négocier').parentElement?.textContent).toBe('Prix à négocier')
  })
  it('choisir une catégorie ou un type relit la liste avec ce filtre, « Filtrer » la relit', async () => {
    await ouvrir()
    const [categorie, type] = screen.getAllByRole('combobox')
    fireEvent.change(categorie, { target: { value: 'camions' } })
    await pause()
    fireEvent.change(type, { target: { value: 'vente' } })
    await pause()
    await appuyer('Filtrer')
    expect(lectures(`${RACINE}?`).map(({ url }) => url).filter((url) => !url.includes('user_id'))).toEqual([
      `${RACINE}?`, `${RACINE}?categorie=camions`, `${RACINE}?categorie=camions&type=vente`, `${RACINE}?categorie=camions&type=vente`,
    ])
  })
  it("un échec garde la liste d'avant sans rien dire", async () => {
    await ouvrir()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('coupure') }))
    await appuyer('Filtrer')
    expect(screen.getByText('Nacelle')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
  it('« Contacter le vendeur » manque sur ses propres annonces', async () => {
    await ouvrir()
    expect(screen.getAllByRole('button', { name: 'Contacter le vendeur' })).toHaveLength(2)
  })
})

describe('demande au vendeur', () => {
  const ouvrirDemande = async (rang: number) => { fireEvent.click(screen.getAllByRole('button', { name: 'Contacter le vendeur' })[rang]); await pause() }

  it('location : dates, prix et message partent avec le jeton, puis la fenêtre se ferme', async () => {
    await ouvrir()
    await ouvrirDemande(0)
    expect(screen.queryByText('Type de demande')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Envoyer la demande' })).toBeDisabled()
    taper('Date début', '2026-02-01')
    taper('Date fin', '2026-02-10')
    fireEvent.change(screen.getByPlaceholderText('Laisser vide = prix affiché'), { target: { value: '45.5' } })
    taper('Message', 'Pour une façade')
    await appuyer('Envoyer la demande')
    expect(ecritures()).toEqual([{
      url: `${RACINE}/p1/demande`, methode: 'POST', jeton: JETON,
      corps: { type_demande: 'location', date_debut: '2026-02-01', date_fin: '2026-02-10', message: 'Pour une façade', prix_propose: 45.5 },
    }])
    expect(screen.getByRole('status')).toHaveTextContent('Demande envoyée !')
    expect(screen.queryByText('Message')).not.toBeInTheDocument()
  })
  it("annonce en vente et location : l'achat se choisit, champs vides non envoyés", async () => {
    await ouvrir()
    await ouvrirDemande(1)
    await appuyer('Achat')
    expect(screen.queryByText('Date début')).not.toBeInTheDocument()
    taper('Message', 'Je le prends')
    await appuyer('Envoyer la demande')
    expect(ecritures()[0].corps).toEqual({ type_demande: 'achat', message: 'Je le prends' })
  })
  it('refusée par le serveur : la fenêtre reste ouverte, sans message', async () => {
    statutEcriture = 500
    await ouvrir()
    await ouvrirDemande(0)
    taper('Message', 'Bonjour')
    await appuyer('Envoyer la demande')
    expect(screen.getByRole('button', { name: 'Envoyer la demande' })).toBeEnabled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
  it('sans session, rien ne part', async () => {
    h.jeton = null
    await ouvrir()
    await ouvrirDemande(0)
    taper('Message', 'Bonjour')
    await appuyer('Envoyer la demande')
    expect(ecritures()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Envoyer la demande' })).toBeInTheDocument()
  })
})

describe('publier et modifier', () => {
  it('publier : valeurs de départ, nom et téléphone de la fiche, pays reçu, champs vides non envoyés', async () => {
    await ouvrir('fr', 'pro_societe', 'PT')
    await appuyer('+ Déposer annonce')
    expect(screen.getByRole('button', { name: "Publier l'annonce" })).toBeDisabled()
    taper('Titre *', '  Scie circulaire ')
    await appuyer("Publier l'annonce")
    expect(ecritures()).toEqual([{
      url: RACINE, methode: 'POST', jeton: JETON,
      corps: { title: 'Scie circulaire', categorie: 'outillage_pro', type_annonce: 'location', etat: 'bon', country: 'PT', vendeur_nom: 'Bâtiment du Banc', vendeur_phone: '0100000000' },
    }])
    expect(screen.getByRole('status')).toHaveTextContent('Annonce publiée !')
    expect(screen.getByRole('button', { name: /^Mes annonces/ })).toHaveClass('active')
    expect(lectures(`${RACINE}?user_id=compte-1`)).toHaveLength(2)
  })
  it('les prix et les dates demandés suivent le type ; un prix de vente saisi part même si le type change', async () => {
    await ouvrir()
    await appuyer('+ Déposer annonce')
    expect(screen.queryByText('Prix vente (€)')).not.toBeInTheDocument()
    taper('Type *', 'vente')
    taper('Prix vente (€)', '1200.5')
    expect(screen.queryByText('€/jour')).not.toBeInTheDocument()
    expect(screen.queryByText('Disponible du')).not.toBeInTheDocument()
    taper('Type *', 'location')
    taper('€/jour', '30')
    taper('€/semaine', '150')
    taper('€/mois', '500')
    taper('Année', '2020')
    taper('Titre *', 'Tour')
    await appuyer("Publier l'annonce")
    expect(ecritures()[0].corps).toMatchObject({ type_annonce: 'location', prix_vente: 1200.5, prix_location_jour: 30, prix_location_semaine: 150, prix_location_mois: 500, annee: 2020, country: 'FR' })
  })
  it('modifier : formulaire rempli, PUT sur cette annonce, « Annonce publiée » ; un texte vidé ne part pas', async () => {
    await ouvrir()
    await appuyer(/^Mes annonces/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier cette annonce' })[0])
    await pause()
    expect(champ('Titre *')).toHaveValue('Groupe électrogène')
    taper('Marque', '')
    await appuyer("Publier l'annonce")
    expect(ecritures()).toHaveLength(1)
    expect(ecritures()[0]).toMatchObject({ url: `${RACINE}/m1`, methode: 'PUT', jeton: JETON, corps: { title: 'Groupe électrogène', prix_location_jour: 40, description: 'Révisé' } })
    expect(ecritures()[0].corps).not.toHaveProperty('marque')
    expect(screen.getByRole('status')).toHaveTextContent('Annonce publiée !')
  })
  it('refusée par le serveur : le formulaire reste, sans message', async () => {
    statutEcriture = 500
    await ouvrir()
    await appuyer('+ Déposer annonce')
    taper('Titre *', 'Tour')
    await appuyer("Publier l'annonce")
    expect(champ('Titre *')).toHaveValue('Tour')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
  it('« Annuler » ramène à mes annonces ; une nouvelle annonce repart vide', async () => {
    await ouvrir()
    await appuyer(/^Mes annonces/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier cette annonce' })[0])
    await pause()
    await appuyer('Annuler')
    expect(screen.getByText('Coffrages')).toBeInTheDocument()
    await appuyer('+ Déposer annonce')
    expect(champ('Titre *')).toHaveValue('')
  })
})

describe('mes annonces', () => {
  it.each(['pro_societe', 'artisan'] as const)('%s : pause, puis relecture', async (role) => {
    await ouvrir('fr', role)
    await appuyer(/^Mes annonces/)
    await appuyer('Pauser')
    expect(ecritures()).toEqual([{ url: `${RACINE}/m1`, methode: 'PUT', jeton: JETON, corps: { status: 'paused' } }])
    expect(lectures(`${RACINE}?user_id=compte-1`)).toHaveLength(2)
  })
  it.each([['pro_societe', 'Impossible de charger vos annonces'], ['artisan', '']] as const)('%s : lecture refusée par le serveur, puis coupée', async (role, dit) => {
    const servir = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.includes('user_id=') ? Response.json({ error: 'refus' }, { status: 401 }) : servir(url, init))))
    await ouvrir('fr', role)
    expect(screen.getByRole('status').textContent).toBe(dit)
    cleanup()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('user_id=')) throw new Error('coupure')
      return servir(url, init)
    }))
    await ouvrir('fr', role)
    expect(screen.getByRole('status').textContent).toBe(dit)
  })
  it("activer une annonce en pause ; un refus du serveur n'est pas dit", async () => {
    statutEcriture = 500
    await ouvrir()
    await appuyer(/^Mes annonces/)
    await appuyer('Activer')
    expect(ecritures()[0]).toMatchObject({ url: `${RACINE}/m2`, corps: { status: 'active' } })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
  it('supprimer demande confirmation, puis le dit sans lire la réponse', async () => {
    statutEcriture = 500
    await ouvrir()
    await appuyer(/^Mes annonces/)
    const supprimer = () => fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer cette annonce' })[0])
    supprimer()
    await appuyer('Annuler')
    expect(ecritures()).toHaveLength(0)
    supprimer()
    await appuyer('Supprimer')
    expect(ecritures()).toEqual([{ url: `${RACINE}/m1`, methode: 'DELETE', jeton: JETON, corps: undefined }])
    expect(screen.getByRole('status')).toHaveTextContent('Annonce supprimée')
    expect(lectures(`${RACINE}?user_id=compte-1`)).toHaveLength(2)
  })
})

describe('demandes reçues', () => {
  it("se lisent à l'ouverture de l'onglet, une fois par annonce, la plus récente d'abord", async () => {
    await ouvrir()
    expect(lectures(`${RACINE}/`)).toHaveLength(0)
    await appuyer('Demandes')
    expect(lectures(`${RACINE}/`).map(({ url, jeton }) => [url, jeton])).toEqual([[`${RACINE}/m1/demande`, JETON], [`${RACINE}/m2/demande`, JETON]])
    expect(screen.getAllByText(/^"Message/).map((texte) => texte.textContent)).toEqual(['"Message d2"', '"Message d1"'])
    expect(screen.getByRole('button', { name: /^Demandes/ })).toHaveTextContent('Demandes1')
  })
  it.each([
    ['fr', 'Demandes', 'Accepter', 'accepted', 'Demande acceptée. Nous vous contacterons.', 'Demande acceptée'],
    ['fr', 'Demandes', 'Refuser', 'rejected', 'Désolé, non disponible.', 'Demande refusée'],
    ['pt', 'Pedidos', 'Aceitar', 'accepted', 'Pedido aceite. Entraremos em contacto.', 'Pedido aceite'],
    ['pt', 'Pedidos', 'Recusar', 'rejected', 'Lamentamos, não está disponível.', 'Pedido recusado'],
  ] as const)('%s, %s : « %s » envoie la réponse automatique, le dit et relit', async (langue, onglet, bouton, status, reponse_vendeur, message) => {
    await ouvrir(langue)
    await appuyer(onglet)
    await appuyer(bouton)
    expect(ecritures()).toEqual([{ url: `${RACINE}/m1/demande`, methode: 'PATCH', jeton: JETON, corps: { demande_id: 'd1', status, reponse_vendeur } }])
    expect(screen.getByRole('status')).toHaveTextContent(message)
    expect(lectures(`${RACINE}/`)).toHaveLength(4)
  })
})

describe('statistiques', () => {
  it.each(['pro_societe', 'artisan'] as const)('%s : total, actives, vues, demandes en attente, part de chaque catégorie', async (role) => {
    await ouvrir('fr', role)
    await appuyer('Demandes')
    await appuyer('Statistiques')
    const valeur = (libelle: string) => within(screen.getByText(libelle).parentElement as HTMLElement).getByText(/^\d+$/).textContent
    expect(['Total annonces', 'Annonces actives', 'Vues totales', 'Demandes en attente'].map(valeur)).toEqual(['2', '1', '17', '1'])
    expect(screen.getAllByText('1 (50%)')).toHaveLength(2)
  })
})

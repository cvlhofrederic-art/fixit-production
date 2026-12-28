// tests/components/rfq-ecrans.test.tsx
//
// Devis Fournisseurs (audit des fondations BTP du 11/11/2026, constat api-peripherie-10) — les deux écrans :
//   - société BTP (RFQSection) : Accepter / Refuser une offre écrivait dans la table des offres depuis le navigateur,
//     où le compte n'a que la lecture ; l'écran annonçait « Offre acceptée ! » sans que l'offre change. La décision
//     passe par PATCH /api/rfq, avec la session ; un refus du serveur est dit.
//   - fournisseur (/rfq/repondre/[jeton]) : un lien expiré le dit ; une offre déjà répondue (prix reçu) n'est plus
//     proposée ; le prix total et le délai sont obligatoires dans le formulaire (le navigateur bloque l'envoi d'un
//     champ vide, qui partait et échouait par « Erreur lors de l'envoi » en effaçant le formulaire).
// Le 18/12/2026, côté société : la fenêtre de création devient un dialogue nommé que Échap ferme, et les messages de
// l'écran sont annoncés aux lecteurs d'écran (role="status").

import React from 'react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'jeton-de-session' } } })) },
    from: h.from,
  },
}))
vi.mock('next/navigation', () => ({
  useParams: () => ({ token: 'a3f1c2d4e5b6978812ab34cd56ef7890a1b2c3d4e5f60718293a4b5c6d7e8f90' }), // gitleaks:allow — jeton factice (fixture de test, pas un secret)
}))

import RFQSection from '@/components/dashboard/RFQSection'
import { LanguageProvider } from '@/lib/i18n/context'
import { MESSAGES_REFUS_DOCUMENTS } from '@/lib/documents/messages-refus'
import SupplierResponsePage from '@/app/(commun)/rfq/repondre/[token]/page'

const DEMANDE = '44444444-4444-4444-8444-444444444444'
const OFFRE = '55555555-5555-4555-8555-555555555555'

type AppelReseau = { url: string; methode: string; autorisation: string | undefined; corps: unknown }
let appels: AppelReseau[] = []
let repondre: (url: string, methode: string) => { statut: number; corps: unknown }

beforeEach(() => {
  appels = []
  h.from.mockReset()
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const entetes = (options?.headers ?? {}) as Record<string, string>
    const methode = options?.method ?? 'GET'
    appels.push({ url: String(url), methode, autorisation: entetes.Authorization, corps: options?.body ? JSON.parse(String(options.body)) : undefined })
    const { statut, corps } = repondre(String(url), methode)
    return new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('Devis Fournisseurs — décision de la société sur une offre', () => {
  const DEMANDE_AVEC_OFFRE = {
    id: DEMANDE, title: 'Plaques de plâtre BA13', status: 'answered', country: 'FR', created_at: '2026-11-16T09:00:00Z',
    rfq_items: [], offers: [{ id: OFFRE, supplier_name: 'Fournisseur A', total_price: 1250.5, delivery_days: 5, status: 'pending', created_at: '2026-11-16T10:00:00Z' }],
  }
  const ouvrirLaDemande = async () => {
    // Interface en français : l'écran suit la langue de l'interface (portugais par défaut sans fournisseur).
    await act(async () => { render(<LanguageProvider initialLocale="fr"><RFQSection artisan={{ id: 'fiche', country: 'FR' }} orgRole="pro_societe" /></LanguageProvider>) })
    await act(async () => { fireEvent.click(await screen.findByText('Plaques de plâtre BA13')) })
  }

  it('Accepter passe par le serveur, avec la session ; l’écran ne modifie plus la table depuis le navigateur', async () => {
    repondre = (url, methode) => (methode === 'PATCH' ? { statut: 200, corps: { success: true } } : { statut: 200, corps: { rfqs: [DEMANDE_AVEC_OFFRE] } })
    await ouvrirLaDemande()
    // Zone d'annonce présente avant le message : les lecteurs d'écran lisent ce qui y apparaît (18/12/2026).
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    await act(async () => { fireEvent.click(screen.getByText('Accepter')) })
    await vi.waitFor(() => expect(appels.filter(a => a.methode === 'PATCH')).toHaveLength(1))
    expect(appels.find(a => a.methode === 'PATCH')).toEqual({
      url: '/api/rfq', methode: 'PATCH', autorisation: 'Bearer jeton-de-session', corps: { offer_id: OFFRE, status: 'accepted' },
    })
    expect(await screen.findByText('Offre acceptée !')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Offre acceptée !')
    expect(h.from).not.toHaveBeenCalled()
  })

  it('Refuser passe par le serveur ; un refus du serveur est dit, pas annoncé comme réussi', async () => {
    repondre = (url, methode) => (methode === 'PATCH' ? { statut: 409, corps: { error: 'refus' } } : { statut: 200, corps: { rfqs: [DEMANDE_AVEC_OFFRE] } })
    await ouvrirLaDemande()
    await act(async () => { fireEvent.click(screen.getByText('Refuser')) })
    await vi.waitFor(() => expect(appels.find(a => a.methode === 'PATCH')?.corps).toEqual({ offer_id: OFFRE, status: 'rejected' }))
    expect(await screen.findByText('Erreur')).toBeInTheDocument()
    expect(screen.queryByText('Offre refusée')).toBeNull()
    expect(h.from).not.toHaveBeenCalled()
  })
})

describe('Devis Fournisseurs — fenêtre de création (18/12/2026)', () => {
  it.each([
    ['fr', '+ Nouvelle demande de prix', 'Nouvelle demande de devis pro'],
    ['pt', '+ Novo pedido de cotação', 'Novo pedido de cotação'],
  ] as const)('%s : un dialogue nommé, que Échap ferme', async (langue, bouton, titre) => {
    repondre = () => ({ statut: 200, corps: { rfqs: [] } })
    await act(async () => { render(<LanguageProvider initialLocale={langue}><RFQSection artisan={{ id: 'fiche', country: langue === 'pt' ? 'PT' : 'FR' }} orgRole="pro_societe" /></LanguageProvider>) })
    fireEvent.click(screen.getByRole('button', { name: bouton }))
    const fenetre = screen.getByRole('dialog', { name: titre })
    expect(fenetre).toHaveAttribute('aria-modal', 'true')
    fireEvent.keyDown(fenetre, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

// 26/12/2026 : « Demande envoyée aux fournisseurs ! » s'affichait même quand rien n'était parti.
describe('Devis Fournisseurs — ce qui est vraiment parti', () => {
  const creer = async (langue: 'fr' | 'pt', reponse: Record<string, unknown>) => {
    repondre = (_url, methode) => (methode === 'POST' ? { statut: 201, corps: { rfq: { id: DEMANDE }, itemCount: 1, ...reponse } } : { statut: 200, corps: { rfqs: [] } })
    await act(async () => { render(<LanguageProvider initialLocale={langue}><RFQSection artisan={{ id: 'fiche', country: langue === 'pt' ? 'PT' : 'FR' }} orgRole="pro_societe" /></LanguageProvider>) })
    fireEvent.click(screen.getByRole('button', { name: langue === 'pt' ? '+ Novo pedido de cotação' : '+ Nouvelle demande de prix' }))
    const fenetre = screen.getByRole('dialog')
    const [titre, produit] = within(fenetre).getAllByRole('textbox').filter((champ) => champ instanceof HTMLInputElement)
    fireEvent.change(titre, { target: { value: 'Gros œuvre' } })
    fireEvent.change(produit, { target: { value: 'Parpaing' } })
    await act(async () => { fireEvent.click(within(fenetre).getByRole('button', { name: langue === 'pt' ? 'Enviar aos fornecedores →' : 'Envoyer aux fournisseurs →' })) })
    return screen.getByRole('status').textContent
  }

  it.each([
    ['fr', { fournisseurs: 0, envois: 0 }, "Demande enregistrée. Aucun fournisseur n'est encore inscrit : rien n'a été envoyé."],
    ['pt', { fournisseurs: 0, envois: 0 }, 'Pedido guardado. Ainda não há fornecedores inscritos: nada foi enviado.'],
    ['fr', { fournisseurs: 2, envois: 0 }, "Demande enregistrée, mais aucun e-mail n'est parti."],
    ['pt', { fournisseurs: 2, envois: 0 }, 'Pedido guardado, mas nenhum e-mail foi enviado.'],
    ['fr', { fournisseurs: 2, envois: 1 }, 'Demande envoyée aux fournisseurs !'],
    ['pt', { fournisseurs: 2, envois: 2 }, 'Pedido enviado aos fornecedores!'],
  ] as const)('%s, %o : %s', async (langue, reponse, message) => {
    expect(await creer(langue, reponse)).toBe(message)
  })

  it.each([
    ['fr', "Aucune offre reçue : cette demande n'a été envoyée à aucun fournisseur."],
    ['pt', 'Nenhuma proposta recebida: este pedido não foi enviado a nenhum fornecedor.'],
  ] as const)('%s : une demande partie à personne ne dit plus que les fournisseurs l’ont reçue', async (langue, phrase) => {
    repondre = () => ({ statut: 200, corps: { rfqs: [{ id: DEMANDE, title: 'Gros œuvre', status: 'pending', country: 'FR', created_at: '2026-12-26T09:00:00Z', rfq_items: [], offers: [] }] } })
    await act(async () => { render(<LanguageProvider initialLocale={langue}><RFQSection artisan={{ id: 'fiche', country: langue === 'pt' ? 'PT' : 'FR' }} orgRole="pro_societe" /></LanguageProvider>) })
    await act(async () => { fireEvent.click(await screen.findByText('Gros œuvre')) })
    expect(screen.getByText(phrase)).toBeInTheDocument()
  })
})

describe('Devis Fournisseurs — liste illisible pendant une panne (28/11/2026)', () => {
  const ouvrir = async (locale: 'fr' | 'pt') => {
    await act(async () => { render(<LanguageProvider initialLocale={locale}><RFQSection artisan={{ id: 'fiche', country: locale === 'pt' ? 'PT' : 'FR' }} orgRole="pro_societe" /></LanguageProvider>) })
  }

  it('droits d’un invité momentanément illisibles (503) : « réessayez » dans la langue de l’écran, pas une liste vide muette', async () => {
    repondre = () => ({ statut: 503, corps: { error: MESSAGES_REFUS_DOCUMENTS.perimetre_illisible.fr, code: 'perimetre_illisible' } })
    await ouvrir('pt')
    expect(await screen.findByText(MESSAGES_REFUS_DOCUMENTS.perimetre_illisible.pt)).toBeInTheDocument()
  })

  it('tout autre échec de la liste : l’écran d’avant, sans ce message', async () => {
    repondre = () => ({ statut: 500, corps: { error: 'Erreur serveur' } })
    await ouvrir('fr')
    // Fin du chargement (réponse lue, état posé) avant d'affirmer l'absence du message.
    expect(await screen.findByText('Aucune demande de devis')).toBeInTheDocument()
    expect(screen.queryByText(MESSAGES_REFUS_DOCUMENTS.perimetre_illisible.fr)).toBeNull()
  })
})

describe('Devis Fournisseurs — page de réponse du fournisseur', () => {
  const OFFRE_EN_ATTENTE = {
    id: OFFRE, token: 'jeton', supplier_name: 'Fournisseur A', status: 'pending', total_price: null,
    rfqs: { title: 'Plaques de plâtre BA13', country: 'FR', rfq_items: [] },
  }

  it('lien expiré : le message de la route est affiché', async () => {
    repondre = () => ({ statut: 410, corps: { error: 'Ce lien a expiré : il était valable 7 jours.' } })
    await act(async () => { render(<SupplierResponsePage />) })
    expect(await screen.findByText('Ce lien a expiré : il était valable 7 jours.')).toBeInTheDocument()
  })

  it('offre déjà répondue (prix reçu) : « déjà traitée », le formulaire n’est plus proposé', async () => {
    repondre = () => ({ statut: 200, corps: { offer: { ...OFFRE_EN_ATTENTE, total_price: 1250.5 } } })
    await act(async () => { render(<SupplierResponsePage />) })
    expect(await screen.findByText('Cette demande est déjà traitée.')).toBeInTheDocument()
    expect(screen.queryByText('Envoyer mon offre →')).toBeNull()
  })

  it('prix total et délai sont obligatoires : le formulaire n’est pas valide tant qu’ils sont vides', async () => {
    repondre = () => ({ statut: 200, corps: { offer: OFFRE_EN_ATTENTE } })
    const { container } = render(<SupplierResponsePage />)
    await screen.findByText('Envoyer mon offre →')
    const formulaire = container.querySelector('form') as HTMLFormElement
    const [prix, delai] = Array.from(formulaire.querySelectorAll('input[type="number"]')) as HTMLInputElement[]
    expect([prix.required, delai.required]).toEqual([true, true])
    expect(formulaire.checkValidity()).toBe(false)
    await act(async () => {
      fireEvent.change(prix, { target: { value: '1250.5' } })
      fireEvent.change(delai, { target: { value: '5' } })
    })
    expect(formulaire.checkValidity()).toBe(true)
  })

  it('prix et délai remplis : la réponse part avec ces valeurs', async () => {
    repondre = (url, methode) => (methode === 'POST' ? { statut: 200, corps: { success: true } } : { statut: 200, corps: { offer: OFFRE_EN_ATTENTE } })
    const { container } = render(<SupplierResponsePage />)
    await screen.findByText('Envoyer mon offre →')
    const [prix, delai] = Array.from(container.querySelectorAll('form input[type="number"]')) as HTMLInputElement[]
    await act(async () => {
      fireEvent.change(prix, { target: { value: '1250.5' } })
      fireEvent.change(delai, { target: { value: '5' } })
    })
    await act(async () => { fireEvent.click(screen.getByText('Envoyer mon offre →')) })
    await vi.waitFor(() => expect(appels.filter(a => a.methode === 'POST')).toHaveLength(1))
    expect(appels.find(a => a.methode === 'POST')?.corps).toMatchObject({ total_price: 1250.5, delivery_days: 5 })
  })
})

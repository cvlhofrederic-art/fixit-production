// tests/components/marketplace-recherche-btp.test.tsx
//
// Marketplace (components/dashboard/MarketplaceProBTPSection.tsx, écran partagé artisan / société BTP en design V5) :
// le champ « Pesquisar... » / « Rechercher... » de l'en-tête ne filtrait rien (défaut constaté le 06/12/2026 sur
// origin/main). Société BTP et artisan (étendu à l'artisan le 06/12/2026, décision de Frédéric) : il filtre
// « Explorar » et « Os meus anúncios » (titre, description, marque, modèle, lieu, vendeur, catégorie, vente ou
// location) et « Pedidos » (annonce, message, type et statut de la demande), sans tenir compte des accents ni de la
// casse. Sur « Novo anúncio » et « Estatísticas », où il n'a rien à filtrer, il est caché.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'pt' as 'pt' | 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'jeton-de-session' } } })) } },
}))

import MarketplaceProBTPSection from '@/components/dashboard/MarketplaceProBTPSection'

const COMPTE = '11111111-1111-4111-8111-111111111111'
const AUTRE = '22222222-2222-4222-8222-222222222222'
const SOCIETE = { id: '33333333-3333-4333-8333-333333333333', user_id: COMPTE, company_name: 'Construções do Banco Lda' }

const annonce = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id, user_id: AUTRE, title, categorie: 'outillage_pro', type_annonce: 'location', country: 'PT', etat: 'bon',
  accessible_ae: false, status: 'active', vues: 0, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', ...extra,
})
const PUBLIQUES = [
  annonce('a1', 'Betoneira 350 L', { localisation: 'Porto', categorie: 'engins_tp' }),
  annonce('a2', 'Andaime multidirecional', { categorie: 'echafaudages', type_annonce: 'vente', description: 'Conjunto de 200 m²' }),
  annonce('a3', 'Martelo demolidor', { marque: 'Bosch', modele: 'GSH 11', localisation: 'Braga' }),
]
const MINHAS = [
  annonce('m1', 'Gerador 6 kVA', { user_id: COMPTE, localisation: 'Gaia' }),
  annonce('m2', 'Placa vibratória', { user_id: COMPTE, localisation: 'Maia' }),
]
const demande = (id: string, extra: Record<string, unknown>) => ({
  id, buyer_user_id: AUTRE, created_at: '2026-12-02T10:00:00Z', updated_at: '2026-12-02T10:00:00Z', ...extra,
})
/** Demandes reçues, par adresse de chargement (une par annonce de la société). */
const DEMANDES: Record<string, unknown[]> = {
  '/api/marketplace-btp/m1/demande': [demande('d1', { listing_id: 'm1', type_demande: 'location', message: 'Preciso para uma obra em Gaia', status: 'pending' })],
  '/api/marketplace-btp/m2/demande': [demande('d2', { listing_id: 'm2', type_demande: 'achat', message: 'Aceita 900 euros?', status: 'accepted' })],
}

beforeEach(() => {
  etat.locale = 'pt'
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
    const adresse = String(url)
    const corps = adresse.includes('user_id=') ? { listings: MINHAS }
      : adresse.startsWith('/api/marketplace-btp?') ? { listings: PUBLIQUES }
      : { demandes: DEMANDES[adresse] ?? [] }
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function monter(orgRole: 'pro_societe' | 'artisan') {
  const vue = await act(async () => render(<MarketplaceProBTPSection artisan={SOCIETE as never} orgRole={orgRole} />))
  await screen.findByText('Betoneira 350 L')
  return vue.container
}
/** Le champ se trouve par son nom accessible (aria-label), en portugais ou en français. */
const chercher = (c: HTMLElement, saisie: string) => {
  const champ = within(c).getByRole('textbox', { name: /^(Pesquisar no Marketplace|Rechercher dans le Marketplace)$/ })
  fireEvent.change(champ, { target: { value: saisie } })
}
const affichees = (titres: string[]) => titres.filter(titre => screen.queryByText(titre) !== null)
const TITRES_PUBLICS = PUBLIQUES.map(a => a.title)
const MES_TITRES = MINHAS.map(a => a.title)

describe('Marketplace — recherche de l’en-tête', () => {
  it('société BTP : « Explorar » filtré par titre, description, marque, lieu, catégorie et type', async () => {
    const c = await monter('pro_societe')
    expect(affichees(TITRES_PUBLICS)).toEqual(TITRES_PUBLICS)
    chercher(c, 'ANDAIME')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Andaime multidirecional'])
    chercher(c, 'conjunto')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Andaime multidirecional'])
    chercher(c, 'bosch gsh')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Martelo demolidor'])
    chercher(c, 'porto')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Betoneira 350 L'])
    chercher(c, '350L')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Betoneira 350 L'])
    chercher(c, 'maquinas de terraplanagem')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Betoneira 350 L'])
    chercher(c, 'aluguer')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Betoneira 350 L', 'Martelo demolidor'])
    chercher(c, 'grua')
    expect(affichees(TITRES_PUBLICS)).toEqual([])
    expect(screen.getByText('Nenhum anúncio corresponde à pesquisa')).toBeInTheDocument()
    chercher(c, '')
    expect(affichees(TITRES_PUBLICS)).toEqual(TITRES_PUBLICS)
  })

  it('société BTP : « Os meus anúncios » filtré par la même recherche', async () => {
    const c = await monter('pro_societe')
    fireEvent.click(screen.getByRole('button', { name: /Os meus anúncios/ }))
    await screen.findByText('Gerador 6 kVA')
    chercher(c, 'maia')
    expect(affichees(MES_TITRES)).toEqual(['Placa vibratória'])
    chercher(c, 'retroescavadora')
    expect(affichees(MES_TITRES)).toEqual([])
    expect(screen.getByText('Nenhum anúncio corresponde à pesquisa')).toBeInTheDocument()
  })

  it('société BTP en français : message propre à la recherche sans résultat', async () => {
    etat.locale = 'fr'
    const c = await monter('pro_societe')
    chercher(c, 'échafaudages')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Andaime multidirecional'])
    chercher(c, 'grue mobile')
    expect(screen.getByText('Aucune annonce ne correspond à la recherche')).toBeInTheDocument()
  })

  it('société BTP : « Pedidos » filtré par annonce, message, type et statut de la demande', async () => {
    const c = await monter('pro_societe')
    fireEvent.click(screen.getByRole('button', { name: /Pedidos/ }))
    await screen.findByText('Gerador 6 kVA')
    expect(affichees(MES_TITRES)).toEqual(MES_TITRES)
    chercher(c, 'gerador')
    expect(affichees(MES_TITRES)).toEqual(['Gerador 6 kVA'])
    chercher(c, 'obra gaia')
    expect(affichees(MES_TITRES)).toEqual(['Gerador 6 kVA'])
    chercher(c, 'compra')
    expect(affichees(MES_TITRES)).toEqual(['Placa vibratória'])
    chercher(c, 'aceite')
    expect(affichees(MES_TITRES)).toEqual(['Placa vibratória'])
    chercher(c, 'zzz')
    expect(affichees(MES_TITRES)).toEqual([])
    expect(screen.getByText('Nenhum pedido corresponde à pesquisa')).toBeInTheDocument()
  })

  it('le champ est caché sur « Novo anúncio » et « Estatísticas », où il n’a rien à filtrer', async () => {
    const c = await monter('pro_societe')
    const champ = () => within(c).queryByRole('textbox', { name: 'Pesquisar no Marketplace' })
    expect(champ()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Novo anúncio/ }))
    expect(champ()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Estatísticas/ }))
    expect(champ()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Explorar/ }))
    expect(champ()).not.toBeNull()
  })

  it('artisan : la saisie filtre de même (étendu le 06/12/2026)', async () => {
    const c = await monter('artisan')
    chercher(c, 'andaime')
    expect(affichees(TITRES_PUBLICS)).toEqual(['Andaime multidirecional'])
    chercher(c, 'grua')
    expect(screen.getByText('Nenhum anúncio corresponde à pesquisa')).toBeInTheDocument()
  })
})

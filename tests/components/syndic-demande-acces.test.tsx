// tests/components/syndic-demande-acces.test.tsx
//
// « Demander un accès » (/syndic/register) et le lien qui y mène depuis la connexion syndic. Jusqu'au 23/12/2026, la page
// créait un compte sans aucun droit, annonçait « Compte créé ! » avec 14 jours d'essai, et personne n'était prévenu. La
// demande part désormais par e-mail à l'équipe et n'est annoncée envoyée que si cet e-mail est parti.

import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const { inscription, router } = vi.hoisted(() => ({ inscription: vi.fn(), router: { push: vi.fn(), replace: vi.fn() } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signUp: inscription, getUser: async () => ({ data: { user: null } }) } } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { LanguageProvider } from '@/lib/i18n/context'
import DemandeAcces from '@/app/(commun)/syndic/register/page'
import ConnexionSyndic from '@/app/(commun)/syndic/login/page'

const envoi = vi.fn(async (_adresse: string, _requete: RequestInit) => new Response('{"ok":true}', { status: 200 }))

beforeEach(() => {
  envoi.mockClear()
  vi.stubGlobal('fetch', envoi)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const page = (langue: 'fr' | 'pt') => <LanguageProvider initialLocale={langue}><DemandeAcces /></LanguageProvider>
const champ = (id: string) => document.getElementById(id) as HTMLInputElement
const saisir = (valeurs: Record<string, string>) => {
  for (const [id, value] of Object.entries(valeurs)) fireEvent.change(champ(id), { target: { value } })
}
const envoyer = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement)

describe('demande d’accès syndic', () => {
  it('part à l’équipe, avec ce que le navigateur avait remis, sans créer de compte', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(page('fr'))
    champ('cabinet').value = 'Cabinet Essai'
    render(page('fr'), { container, hydrate: true })
    expect(document.querySelectorAll('form [name], input[type="password"]')).toHaveLength(0)
    saisir({ nom: 'Jeanne Essai', email: 'jeanne@example.test', telephone: '06 00 00 00 00', immeubles: '6 à 15' })
    envoyer()
    envoyer()

    const annonce = (await screen.findByText('Demande envoyée')).parentElement
    expect(annonce?.textContent).toBe('Demande envoyéeNotre équipe vous répondra à cette adresse : jeanne@example.test')
    // Le focus passe sur l’annonce dans un effet, qui peut s’exécuter juste après l’affichage du texte.
    await waitFor(() => expect(document.activeElement).toBe(annonce))
    expect(envoi).toHaveBeenCalledTimes(1)
    expect(envoi.mock.calls[0][0]).toBe('/api/contact')
    expect(JSON.parse(String(envoi.mock.calls[0][1].body))).toEqual({
      nom: 'Jeanne Essai', email: 'jeanne@example.test', sujet: 'Demande d’accès syndic : Cabinet Essai',
      message: 'Cabinet : Cabinet Essai\nTéléphone : 06 00 00 00 00\nImmeubles gérés : 6 à 15\nLangue de la page : français',
    })
    expect(inscription).not.toHaveBeenCalled()
  })

  it.each([
    ['fr', 'saisie refusée', () => new Response('{}', { status: 400 }), /n’est pas partie : vérifiez votre nom et votre adresse e-mail/],
    ['fr', 'trop d’essais', () => new Response('{}', { status: 429 }), /Attendez une minute/],
    ['fr', 'e-mail non parti', () => new Response('{}', { status: 500 }), /n’est pas partie\. Réessayez, ou écrivez-nous à contact@vitfix\.io/],
    ['fr', 'page d’un Wi-Fi public à la place de la réponse', () => new Response('<html></html>', { status: 200 }), /n’est pas partie\. Réessayez/],
    ['pt', 'e-mail non parti', () => new Response('{}', { status: 500 }), /não foi enviado\. Tente novamente ou escreva-nos/],
  ] as const)('%s, %s : la page le dit et garde la saisie', async (langue, _cas, retour, attendu) => {
    envoi.mockResolvedValueOnce(retour())
    render(page(langue))
    saisir({ cabinet: 'Cabinet Essai', nom: 'Jeanne Essai', email: 'jeanne@example.test' })
    envoyer()
    expect((await screen.findByRole('alert')).textContent).toMatch(attendu)
    expect(screen.queryByText(/^(Demande envoyée|Pedido enviado)$/)).toBeNull()
    expect(champ('cabinet').value).toBe('Cabinet Essai')
    expect(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled).toBe(false)
  })

  it('cabinet et nom : des espaces ne suffisent pas', () => {
    render(page('fr'))
    saisir({ cabinet: '   ', nom: ' ' })
    expect([champ('cabinet').validity.patternMismatch, champ('nom').validity.patternMismatch]).toEqual([true, true])
    saisir({ cabinet: 'Cabinet Essai', nom: 'J. Essai' })
    expect([champ('cabinet').checkValidity(), champ('nom').checkValidity()]).toEqual([true, true])
  })

  it('réseau coupé', async () => {
    envoi.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(page('fr'))
    envoyer()
    expect((await screen.findByRole('alert')).textContent).toMatch(/n’est pas partie\. Réessayez/)
  })

  it.each([['fr'], ['pt']] as const)('%s : ni essai gratuit ni compte promis, sur la page comme sur la connexion', langue => {
    const { container } = render(<LanguageProvider initialLocale={langue}><DemandeAcces /><ConnexionSyndic /></LanguageProvider>)
    expect(container.textContent).not.toMatch(/14 jours|14 dias|gratuit|Créer un compte|Compte créé/i)
    expect(screen.getByRole('link', { name: 'Demander un accès' }).getAttribute('href')).toMatch(/^\/syndic\/register/)
  })
})

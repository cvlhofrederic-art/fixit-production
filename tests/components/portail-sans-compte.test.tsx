// tests/components/portail-sans-compte.test.tsx
//
// « Signaler un problème à votre syndic » (/coproprietaire/portail), sans compte. Jusqu'au 23/12/2026, la page prêtait à tout
// visiteur le profil d'une résidente fictive et annonçait « envoyé » sans qu'aucune requête ne parte. Elle demande désormais
// le nom, l'immeuble et un moyen de réponse, n'écrit qu'au syndic désigné par l'adresse (?cabinet=), et n'annonce l'envoi
// qu'une fois la demande enregistrée.

import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const adresse = vi.hoisted(() => ({ parametres: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(adresse.parametres) }))

import { LanguageProvider } from '@/lib/i18n/context'
import { TYPES_PROBLEME, ZONES_COMMUNES } from '@/lib/coproprietaire/textes'
import PortailSansCompte from '@/app/(commun)/coproprietaire/portail/page'

const CABINET = '11111111-2222-4333-8444-555555555555'
const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const enregistre = () => reponse({ signalement: { id: 'a1b2c3d4-0000-4000-8000-000000000000' } })
const envoi = vi.fn(async (_adresse: string, _requete: RequestInit) => enregistre())

beforeEach(() => {
  envoi.mockClear()
  vi.stubGlobal('fetch', envoi)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  adresse.parametres = `cabinet=${CABINET}`
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const page = (langue: 'fr' | 'pt') => <LanguageProvider initialLocale={langue}><PortailSansCompte /></LanguageProvider>
const champ = (id: string) => document.getElementById(id) as HTMLInputElement
const saisir = (valeurs: Record<string, string>) => {
  for (const [id, value] of Object.entries(valeurs)) fireEvent.change(champ(id), { target: { value } })
}
const envoyer = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement)
const corpsEnvoye = () => JSON.parse(String(envoi.mock.calls[0][1].body))

const SAISIE = {
  nom: 'Jeanne Essai', immeuble: 'Résidence Essai', telephone: '06 00 00 00 00',
  lieu: 'logement', type: TYPES_PROBLEME.fr[0], description: 'Fuite sous l’évier de la cuisine', urgence: 'normale',
}

describe('portail sans compte : la demande part vraiment', () => {
  it.each(['fr', 'pt'] as const)('%s : aucun profil prérempli, seul le syndic a un « name » (envoi avant que la page soit prête), consigne 112', langue => {
    window.localStorage.setItem('portail_profile', JSON.stringify({ prenom: 'Ancien', nom: 'Profil', immeuble: 'Ancien immeuble' }))
    render(page(langue))
    expect([...document.querySelectorAll<HTMLInputElement>('form [name]')].map(c => [c.name, c.value])).toEqual([['cabinet', CABINET]])
    for (const saisie of document.querySelectorAll<HTMLInputElement>('form input[id], form select, form textarea')) expect(saisie.value).toBe('')
    expect(screen.getByText(/112/)).toBeTruthy()
    window.localStorage.removeItem('portail_profile')
  })

  it('texte remis par le navigateur, parties communes : tout part, sans qualité supposée ni jeton', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(page('fr'))
    champ('description').value = 'Lampe cassée depuis lundi'
    render(page('fr'), { container, hydrate: true })
    const { description: _dejaSaisie, ...reste } = SAISIE
    saisir({ ...reste, email: 'Jeanne@Example.test', batiment: 'B', etage: '3', lot: '12', lieu: ZONES_COMMUNES.fr[2], urgence: 'urgente' })
    envoyer()

    expect(await screen.findByText(/^Votre demande a bien été envoyée à votre syndic le/)).toBeTruthy()
    // Le focus passe sur la confirmation dans un effet, qui peut s’exécuter juste après l’affichage du texte.
    await waitFor(() => expect(screen.getByText('Numéro : A1B2C3D4').closest('[tabindex="-1"]')).toBe(document.activeElement))
    expect(document.querySelector('form')).toBeNull()
    const [route, requete] = envoi.mock.calls[0]
    expect(route).toBe('/api/coproprietaire/signalement')
    expect(requete.headers).not.toHaveProperty('Authorization')
    expect(corpsEnvoye()).toEqual({
      cabinetId: CABINET, demandeurNom: 'Jeanne Essai', demandeurTelephone: '06 00 00 00 00', demandeurEmail: 'jeanne@example.test',
      immeuble: 'Résidence Essai', batiment: 'B', etage: '3', numLot: '12', typeIntervention: TYPES_PROBLEME.fr[0],
      description: 'Lampe cassée depuis lundi', priorite: 'urgente', estPartieCommune: true,
      // Le syndic et le prestataire ne lisent que la zone : bâtiment et étage y figurent, pas la porte, que les voisins y liraient.
      zoneSignalee: `${ZONES_COMMUNES.fr[2]}, Bâtiment B, Étage 3`,
    })
  })

  it('« Mon logement » : ni partie commune ni zone', async () => {
    render(page('pt'))
    saisir({ ...SAISIE, type: TYPES_PROBLEME.pt[0] })
    envoyer()
    expect(await screen.findByText(/^O seu pedido foi enviado ao seu administrador em/)).toBeTruthy()
    expect(corpsEnvoye()).toMatchObject({ estPartieCommune: false, priorite: 'normale', cabinetId: CABINET })
    expect(corpsEnvoye()).not.toHaveProperty('zoneSignalee')
  })

  it('« Faire une autre demande » rend un formulaire vide, prêt à être rempli au clavier', async () => {
    render(page('fr'))
    saisir(SAISIE)
    envoyer()
    fireEvent.click(await screen.findByText('Faire une autre demande'))
    expect(champ('description').value).toBe('')
    expect(champ('nom')).toBe(document.activeElement)
  })

  it('double envoi : une seule demande', async () => {
    render(page('fr'))
    saisir(SAISIE)
    envoyer()
    envoyer()
    await screen.findByText(/^Votre demande a bien été envoyée/)
    expect(envoi).toHaveBeenCalledTimes(1)
  })
})

describe('portail sans compte : rien n’est annoncé quand rien n’est enregistré', () => {
  it.each([
    ['fr', '', /^L’adresse de cette page est incomplète.*Ouvrez le lien complet que votre syndic vous a donné/],
    ['pt', 'cabinet=nimporte-quoi', /^O endereço desta página está incompleto.*Abra a ligação completa/],
  ] as const)('%s, adresse « ?%s » sans syndic reconnaissable : la page le dit d’emblée, sans formulaire', (langue, parametres, attendu) => {
    adresse.parametres = parametres
    const { container } = render(page(langue))
    expect(screen.getByText(attendu)).toBeTruthy()
    expect(container.textContent).not.toMatch(/votre demande arrive|o seu pedido chega/)
    expect(document.querySelector('form')).toBeNull()
  })

  it.each([
    ['fr', 'immeuble inconnu', () => reponse({ error: 'immeuble_inconnu' }, 404), /pas d’immeuble de ce nom chez votre syndic : votre demande n’a pas été envoyée/],
    ['fr', 'saisie refusée', () => reponse({}, 400), /n’a pas été envoyée : vérifiez votre nom, vos coordonnées et la description/],
    ['fr', 'trop d’envois', () => reponse({}, 429), /réessayez dans une minute/],
    ['fr', 'erreur du serveur', () => reponse({}, 500), /n’a pas pu être envoyé/],
    ['fr', 'page d’un Wi-Fi public à la place de la réponse', () => new Response('<html></html>', { status: 200 }), /n’a pas pu être envoyé/],
    ['pt', 'immeuble inconnu', () => reponse({ error: 'immeuble_inconnu' }, 404), /nenhum edifício com este nome junto do seu administrador: o seu pedido não foi enviado/],
  ] as const)('%s, %s : la page le dit et garde la saisie', async (langue, _cas, retour, attendu) => {
    envoi.mockResolvedValueOnce(retour())
    render(page(langue))
    saisir({ ...SAISIE, type: TYPES_PROBLEME[langue][0] })
    envoyer()
    expect((await screen.findByRole('alert')).textContent).toMatch(attendu)
    expect(screen.queryByText(/bien été envoyée|foi enviado ao/)).toBeNull()
    expect(champ('description').value).toBe(SAISIE.description)
    expect(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled).toBe(false)
  })

  it('réseau coupé', async () => {
    envoi.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(page('fr'))
    saisir(SAISIE)
    envoyer()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Connexion impossible/)
  })

  it.each([
    ['ni téléphone ni e-mail', { telephone: '', email: '' }, 'telephone', /Indiquez un téléphone ou un e-mail/],
    ['téléphone incomplet', { telephone: '06 00' }, 'telephone', /numéro de téléphone est incomplet/],
    ['e-mail sans extension, même avec un téléphone', { email: 'jeanne@example' }, 'email', /adresse e-mail est incomplète/],
  ])('%s : le syndic ne pourrait pas répondre, rien ne part', (_cas, contact, fautif, attendu) => {
    render(page('fr'))
    saisir({ ...SAISIE, ...contact })
    envoyer()
    expect(document.getElementById(`${fautif}-aide`)?.textContent).toMatch(attendu)
    expect(champ(fautif).getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(champ(fautif))
    expect(envoi).not.toHaveBeenCalled()
  })
})

// tests/components/coproprietaire/invitation.test.tsx
//
// Page où un résident invité par son syndic ouvre son espace (app/(commun)/coproprietaire/invitation) :
//   - adresse sans compte : il choisit un mot de passe, vérifié avant l'envoi ; adresse qui a déjà un compte : un seul champ ;
//   - invitation acceptée : la session du serveur est posée et il entre dans son espace, dans sa langue ;
//   - lien refusé, connexion coupée, session non rendue : l'écran dit quoi faire, jamais « ouvert » à tort.
// Le serveur est simulé ici ; ses routes sont testées par tests/api/syndic-coproprios-acces.test.ts.

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ setSession: vi.fn(), replace: vi.fn(), langue: 'fr' as 'fr' | 'pt' }))

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('token=lien-signe'), usePathname: () => null }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { setSession: h.setSession } } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => h.langue }))

const { default: InvitationResident } = await import('@/app/(commun)/coproprietaire/invitation/page')

const SESSION = { access_token: 'jeton-acces', refresh_token: 'jeton-renouvellement', expires_in: 3600 }
const INVITATION = { email: 'so***@example.fr', nom: 'Sophie Martin', cabinet: 'Cabinet Durand', immeuble: 'Résidence Le Prado', compteExistant: false }

type Reponse = { statut: number; corps: Record<string, unknown> } | 'coupure'

/** Réponses du serveur à la lecture du lien puis à l'envoi du mot de passe ; rend les corps envoyés. */
function simulerServeur(lecture: Reponse, envoi: Reponse = { statut: 200, corps: { ok: true, session: SESSION } }) {
  const envois: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (adresse: string, init?: RequestInit) => {
    if (init) envois.push(JSON.parse(String(init.body)))
    else expect(adresse).toBe('/api/coproprietaire/invitation?token=lien-signe')
    const reponse = init ? envoi : lecture
    if (reponse === 'coupure') throw new TypeError('Failed to fetch')
    return Response.json(reponse.corps, { status: reponse.statut })
  }))
  return envois
}

const ouverte = (compteExistant = false): Reponse => ({ statut: 200, corps: { ...INVITATION, compteExistant } })

/** Remplit les champs présents (un seul pour un compte existant) et envoie. */
async function envoyer(motDePasse: string, confirmation = motDePasse) {
  const bouton = await screen.findByRole('button', { name: /Ouvrir mon espace|Abrir o meu espaço/ })
  fireEvent.change(document.getElementById('mot-de-passe') as HTMLElement, { target: { value: motDePasse } })
  const second = document.getElementById('confirmation')
  if (second) fireEvent.change(second, { target: { value: confirmation } })
  fireEvent.click(bouton)
}

beforeEach(() => {
  h.setSession.mockReset().mockResolvedValue({ data: {}, error: null })
  h.replace.mockReset()
  h.langue = 'fr'
  vi.stubGlobal('location', { ...window.location, replace: h.replace })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('le résident entre', () => {
  it('sans compte : il choisit son mot de passe, sa session est posée, il arrive dans son espace', async () => {
    const envois = simulerServeur(ouverte())
    render(<InvitationResident />)
    expect(await screen.findByText('Bonjour Sophie Martin. Cabinet Durand vous donne accès à votre espace en ligne, pour l’immeuble Résidence Le Prado.')).toBeInTheDocument()
    expect(screen.getByLabelText('Votre mot de passe')).toHaveAttribute('autocomplete', 'new-password')
    await envoyer('Mimosa2027')
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/fr/coproprietaire/dashboard/'))
    expect(h.setSession).toHaveBeenCalledWith(SESSION)
    expect(envois).toEqual([{ token: 'lien-signe', password: 'Mimosa2027' }])
  })

  it('avec un compte : un seul champ, son mot de passe part tel quel, même ancien', async () => {
    const envois = simulerServeur(ouverte(true))
    render(<InvitationResident />)
    expect(await screen.findByLabelText('Mot de passe de votre compte')).toHaveAttribute('autocomplete', 'current-password')
    expect(document.getElementById('confirmation')).toBeNull()
    expect(screen.getByRole('link', { name: 'Mot de passe oublié ?' })).toHaveAttribute('href', '/fr/auth/reset-password/')
    // Un compte ouvert avec Google n'a pas de mot de passe : l'écran dit comment en choisir un, puis revenir.
    expect(screen.getByText(/si vous n’en avez jamais choisi.*rouvrez le lien de votre invitation/)).toBeInTheDocument()
    await envoyer('ancien')
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/fr/coproprietaire/dashboard/'))
    expect(envois).toEqual([{ token: 'lien-signe', password: 'ancien' }])
  })

  it('en portugais : textes et espace en portugais', async () => {
    h.langue = 'pt'
    simulerServeur(ouverte())
    render(<InvitationResident />)
    expect(await screen.findByRole('heading', { name: 'Abrir o seu espaço' })).toBeInTheDocument()
    await envoyer('Mimosa2027')
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/pt/coproprietaire/dashboard/'))
  })
})

describe('le mot de passe ne convient pas', () => {
  it('trop faible ou confirmé de travers : dit sur place, rien ne part', async () => {
    const envois = simulerServeur(ouverte())
    render(<InvitationResident />)
    await envoyer('mimosa', 'autre')
    for (const texte of ['Le mot de passe doit avoir au moins 8 caractères.', 'Le mot de passe doit contenir une majuscule.', 'Le mot de passe doit contenir un chiffre.', 'Les deux mots de passe sont différents.']) {
      expect(screen.getByText(texte)).toBeInTheDocument()
    }
    expect(envois).toHaveLength(0)
  })

  it.each([
    [401, 'mot_de_passe_incorrect', /Ce n’est pas le mot de passe de votre compte/],
    [400, 'mot_de_passe_refuse', /Ce mot de passe n’est pas accepté/],
    [429, 'Trop de requêtes', /Trop d’essais en peu de temps/],
    [500, 'erreur', /Votre espace n’a pas pu être ouvert/],
    [400, 'requete', /Votre espace n’a pas pu être ouvert/],
  ])('refus %i %s : message sous le formulaire, qui reste utilisable', async (statut, error, message) => {
    simulerServeur(ouverte(true), { statut, corps: { error } })
    render(<InvitationResident />)
    await envoyer('ancien')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ouvrir mon espace' })).toBeEnabled()
    expect(h.setSession).not.toHaveBeenCalled()
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('compte ouvert depuis l’affichage (autre onglet) : le formulaire demande désormais son mot de passe', async () => {
    simulerServeur(ouverte(), { statut: 401, corps: { error: 'mot_de_passe_incorrect' } })
    render(<InvitationResident />)
    await envoyer('Mimosa2027')
    expect(await screen.findByLabelText('Mot de passe de votre compte')).toBeInTheDocument()
    expect(document.getElementById('confirmation')).toBeNull()
    expect(screen.getByText(/Ce n’est pas le mot de passe de votre compte/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mot de passe oublié ?' })).toBeInTheDocument()
  })

  it('connexion coupée pendant l’envoi : dit, et le formulaire reste', async () => {
    simulerServeur(ouverte(), 'coupure')
    render(<InvitationResident />)
    await envoyer('Mimosa2027')
    expect(await screen.findByText(/La connexion a été coupée/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ouvrir mon espace' })).toBeEnabled()
  })
})

describe('pas de formulaire', () => {
  it.each([
    [404, 'invalide', 'Ce lien n’est plus valable'],
    [410, 'expiree', 'Cette invitation a expiré'],
    [409, 'autre_espace', 'Cette adresse a déjà un autre compte VITFIX'],
    [503, 'erreur', 'Votre invitation n’a pas pu être vérifiée'],
    [429, 'Trop de requêtes', 'Votre invitation n’a pas pu être vérifiée'],
  ])('lecture %i %s : « %s », sans bouton de connexion', async (statut, error, titre) => {
    simulerServeur({ statut, corps: { error } })
    render(<InvitationResident />)
    expect(await screen.findByText(titre)).toBeInTheDocument()
    expect(document.getElementById('mot-de-passe')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Se connecter' })).toBeNull()
  })

  it('espace déjà ouvert : « Se connecter » et « Mot de passe oublié ? »', async () => {
    simulerServeur({ statut: 409, corps: { error: 'deja_utilisee' } })
    render(<InvitationResident />)
    expect(await screen.findByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/fr/auth/login/')
    expect(screen.getByRole('link', { name: 'Mot de passe oublié ?' })).toBeInTheDocument()
  })

  it('sans réseau à l’ouverture : « Réessayer »', async () => {
    simulerServeur('coupure')
    render(<InvitationResident />)
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  })

  it.each([
    ['non rendue par le serveur', null, null],
    ['refusée par le navigateur', SESSION, { message: 'Invalid Refresh Token' }],
  ])('espace ouvert mais session %s : il se connecte lui-même', async (_cas, session, error) => {
    h.setSession.mockResolvedValue({ data: {}, error })
    simulerServeur(ouverte(), { statut: 200, corps: { ok: true, session } })
    render(<InvitationResident />)
    await envoyer('Mimosa2027')
    expect(await screen.findByText('Votre espace est ouvert')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Se connecter' })).toBeInTheDocument()
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('invitation reprise ailleurs pendant la saisie : l’écran le dit', async () => {
    simulerServeur(ouverte(), { statut: 409, corps: { error: 'deja_utilisee' } })
    render(<InvitationResident />)
    await envoyer('Mimosa2027')
    expect(await screen.findByText('Votre espace est déjà ouvert')).toBeInTheDocument()
  })
})

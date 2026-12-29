// tests/components/recrutement-ecran-actuel.test.tsx
//
// « Recruter sous-traitants », écran d'origine : ce qu'il demande au serveur, ce qu'il envoie et ce qu'il dit ensuite.
// Écrits sur l'ancien code avant d'en sortir la logique vers hooks/dashboard/ : ils décrivent ce que l'écran fait,
// défauts compris.

import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({
  jeton: 'jeton-de-session' as string | null,
  fiche: null as Record<string, unknown> | null,
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: h.jeton ? { access_token: h.jeton, user: { id: 'compte-1', email: 'compte@exemple.test' } } : null } })) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: h.fiche }) }) }) }),
  },
}))

import SousTraitanceOffresSection from '@/components/dashboard/SousTraitanceOffresSection'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

const LISTE = '/api/marches/sous-traitance?btp_company_id=fiche-1'
const SOCIETE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Bâtiment du Banc', email: 'fiche@exemple.test' } as Artisan
const annonce = (id: string, title: string) => ({
  id, title, description: '', category: 'pintura', mission_type: 'renfort_equipe', location_city: 'Braga', deadline: '2030-01-31', urgency: 'normal',
  candidatures_count: 1, require_rc_pro: false, require_decennale: false, require_qualibat: false, status: 'open', created_at: '2026-01-01',
})
const candidat = (id: string, nom: string) => ({
  id, artisan_id: `fiche-${id}`, artisan_user_id: `compte-${id}`, artisan_company_name: nom, price: 900, timeline: '1 mois', description: '', materials_included: false, status: 'pending', created_at: '2026-01-02',
})

interface Appel { url: string; methode: string; jeton: string | undefined; corps: unknown }
let appels: Appel[]
let repondre: (appel: Appel) => { statut?: number; corps: unknown }
const lus = (methode = 'GET') => appels.filter((appel) => appel.methode === methode)
const pause = () => act(async () => { await new Promise((fin) => setTimeout(fin, 0)) })
const appuyer = async (nom: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name: nom })); await pause() }

beforeEach(() => {
  h.jeton = 'jeton-de-session'
  h.fiche = null
  appels = []
  repondre = ({ url }) => ({ corps: url.includes('offer_id=') ? { candidatures: [candidat('c1', 'Peintures Lima'), candidat('c2', 'Tintas Rocha')] } : { offers: [annonce('a1', 'Peinture de la façade')] } })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const appel = { url, methode: init.method ?? 'GET', jeton: new Headers(init.headers).get('authorization') ?? undefined, corps: init.body ? JSON.parse(String(init.body)) : undefined }
    appels.push(appel)
    const { statut = 200, corps } = repondre(appel)
    return new Response(JSON.stringify(corps), { status: statut })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function ouvrir(langue: 'fr' | 'pt' = 'fr') {
  render(<LanguageProvider initialLocale={langue}><SousTraitanceOffresSection artisan={SOCIETE} orgRole="pro_societe" /></LanguageProvider>)
  await pause()
}
const champ = (indice: string) => screen.getByPlaceholderText(indice)
const taper = (zone: Element, value: string) => fireEvent.change(zone, { target: { value } })
async function remplir() {
  await ouvrir()
  await appuyer('+ Publier une offre')
  taper(champ('ex : Pose carrelage 120m²'), 'Cloisons')
  taper(champ('Décrivez les travaux, les conditions...'), 'Trois niveaux')
  taper(champ('ex : Marseille'), 'Nice')
  const dates = document.querySelectorAll('input[type="date"]')
  taper(dates[1], '2030-02-15')
}

describe('candidatures', () => {
  it("se lisent avec le jeton du compte, pour l'annonce choisie", async () => {
    await ouvrir()
    await appuyer(/^Voir candidats/)
    expect(lus()[1]).toEqual({ url: `${LISTE}&offer_id=a1`, methode: 'GET', jeton: 'Bearer jeton-de-session', corps: undefined })
    expect(screen.getByText('Peintures Lima')).toBeInTheDocument()
  })
  it('un refus du serveur montre une liste vide, sans message', async () => {
    const lire = repondre
    repondre = (appel) => (appel.url.includes('offer_id=') ? { statut: 500, corps: {} } : lire(appel))
    await ouvrir()
    await appuyer(/^Voir candidats/)
    expect(screen.getByText('Aucune candidature pour le moment.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
  it('accepter : un seul envoi, statut changé, annonces relues, sans quitter la liste', async () => {
    await ouvrir()
    await appuyer(/^Voir candidats/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Accepter' })[1])
    await pause()
    expect(lus('PATCH')).toEqual([{ url: '/api/marches/a1/candidature/c2', methode: 'PATCH', jeton: 'Bearer jeton-de-session', corps: { status: 'accepted' } }])
    expect(screen.getByText('Accepté')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Accepter' })).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Candidature acceptée')
    expect(appels[appels.length - 1]).toMatchObject({ url: LISTE, methode: 'GET' })
  })
  it('refuser, en portugais', async () => {
    await ouvrir('pt')
    await appuyer(/^Ver candidaturas/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Recusar' })[0])
    await pause()
    expect(lus('PATCH')[0].corps).toEqual({ status: 'rejected' })
    expect(screen.getByText('Recusada')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Candidatura recusada')
  })
  it("réponse refusée par le serveur : dite, la candidature reste en attente et les annonces ne sont pas relues", async () => {
    const lire = repondre
    repondre = (appel) => (appel.methode === 'PATCH' ? { statut: 500, corps: {} } : lire(appel))
    await ouvrir()
    await appuyer(/^Voir candidats/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Accepter' })[0])
    await pause()
    expect(screen.getAllByText('En attente')).toHaveLength(2)
    expect(screen.getByRole('status')).toHaveTextContent('Erreur lors de la mise à jour')
    expect(appels).toHaveLength(3)
  })
})

describe('publication', () => {
  it("un champ obligatoire vide n'envoie rien", async () => {
    await ouvrir()
    await appuyer('+ Publier une offre')
    await appuyer("Publier l'offre")
    expect(screen.getByText('Renseignez les champs obligatoires : titre, description, ville, date limite.')).toBeInTheDocument()
    expect(lus('POST')).toHaveLength(0)
  })
  it('envoie la saisie telle quelle, avec les coordonnées de la fiche, sans pays', async () => {
    h.fiche = { company_name: 'Société relue', email: 'relu@exemple.test', phone: '000' }
    await remplir()
    await appuyer("Publier l'offre")
    expect(lus('POST')).toEqual([{
      url: '/api/marches/sous-traitance', methode: 'POST', jeton: 'Bearer jeton-de-session',
      corps: {
        btp_company_id: 'fiche-1', btp_company_name: 'Société relue', publisher_user_id: 'compte-1', publisher_name: 'Société relue', publisher_email: 'relu@exemple.test', publisher_phone: '000',
        title: 'Cloisons', description: 'Trois niveaux', category: 'maconnerie', mission_type: 'sous_traitance_complete', location_city: 'Nice', deadline: '2030-02-15', urgency: 'normal',
        require_rc_pro: false, require_decennale: false, require_qualibat: false, photos: [],
      },
    }])
    expect(screen.getByRole('status')).toHaveTextContent('Annonce publiée — les artisans correspondants ont été notifiés')
    expect(screen.getByText('Peinture de la façade')).toBeInTheDocument()
  })
  it('les montants et le nombre de personnes partent en nombres ; sans fiche relue, celle du compte sert', async () => {
    await remplir()
    taper(champ('5000'), '1200.5')
    taper(champ('15000'), '3000')
    taper(champ('1'), '4')
    await appuyer("Publier l'offre")
    expect(lus('POST')[0].corps).toMatchObject({ budget_min: 1200.5, budget_max: 3000, nb_intervenants_souhaite: 4, publisher_name: 'Bâtiment du Banc', publisher_email: 'fiche@exemple.test' })
  })
  it('un refus du serveur montre sa phrase et garde la saisie', async () => {
    const lire = repondre
    repondre = (appel) => (appel.methode === 'POST' ? { statut: 400, corps: { error: 'Données invalides' } } : lire(appel))
    await remplir()
    await appuyer("Publier l'offre")
    expect(screen.getByText('Données invalides')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Cloisons')).toBeInTheDocument()
  })
  it('sans session, rien ne part', async () => {
    await remplir()
    h.jeton = null
    await appuyer("Publier l'offre")
    expect(screen.getByText('Non connecté')).toBeInTheDocument()
    expect(lus('POST')).toHaveLength(0)
  })
})

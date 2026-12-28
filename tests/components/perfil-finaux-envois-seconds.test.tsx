/**
 * Mon profil du design final, seconde relecture : ce qui pouvait se perdre, ou partir sans qu'on l'ait demandé, entre deux envois,
 * d'un compte à l'autre, ou par le Retour du navigateur.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const messages = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }))
vi.mock('sonner', () => ({ toast: messages }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/services-mon-profil')).supabaseDuProfil())
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => ({ dataUrl: 'data:image/webp;base64,AAAA' }) }))

import { conditionsGardees } from '@/hooks/dashboard/useConditionsIntervention'
import { disponibilite } from '@/components/dashboard/final/commun/conditions'
import { dateDuJourLocale } from '@/lib/conditions-intervention'
import type { Artisan } from '@/lib/types'
import { GERANT, image, laisserFinir, MODES, serveurDuProfil } from '../helpers/mon-profil'
import { dans, ouvrirMonProfil, page } from '../helpers/page-mon-profil'
import { remettreLesServices, services } from '../helpers/services-mon-profil'

const FICHE = '/api/artisan-settings'
const saisir = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })
const enregistrer = (nom = 'Enregistrer') => fireEvent.click(screen.getByRole('button', { name: nom }))
const invite = (role: string, reste: object = {}) => ({
  ...GERANT, user_id: 'compte-invite', _is_sub_account: true, _org_type: 'pro_societe', role, intervention_zones: null, conditions_intervention: null, ...reste,
}) as unknown as Artisan

/** Retient les envois de l'adresse choisie jusqu'à ce qu'on les laisse répondre. */
function retenir(choisi: (corps: Record<string, unknown>) => boolean): () => void {
  const repondre = vi.mocked(fetch).getMockImplementation()!
  let laisser = () => {}
  const attente = new Promise<void>((resoudre) => { laisser = resoudre })
  vi.mocked(fetch).mockImplementation(async (adresse, init) => {
    const reponse = await repondre(adresse, init)
    if (init?.method === 'POST' && typeof init.body === 'string' && choisi(JSON.parse(init.body))) await attente
    return reponse
  })
  return () => laisser()
}

beforeEach(() => {
  remettreLesServices()
  localStorage.clear()
  vi.clearAllMocks()
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fiche', () => {
  it('un logo et des zones enregistrés pendant l’envoi de la fiche restent sur celle que garde la page', async () => {
    serveurDuProfil({ envois: { '/api/save-logo': { corps: { success: true, url: 'https://exemplo.test/novo.webp' } } } })
    const { container } = await ouvrirMonProfil()
    const laisser = retenir((corps) => 'phone' in corps)
    saisir(screen.getByLabelText('Téléphone'), '+351 211 111 111')
    enregistrer()
    fireEvent.change(container.querySelectorAll('input[type="file"]')[1], { target: { files: [image()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    enregistrer('Enregistrer les zones')
    await laisserFinir()
    const logo = (page.fiche as unknown as { logo_url?: string }).logo_url
    expect(logo).toBeTruthy()
    laisser()
    await laisserFinir()
    expect(page.fiche).toMatchObject({ phone: '+351 211 111 111', logo_url: logo, intervention_zones: { regions: [], departments: ['13 - Porto'], cities: ['Porto'] } })
  })

  it('fiche sans e-mail : effacer celui de connexion, proposé, laisse la fiche sans e-mail et enregistre le reste', async () => {
    const envois = serveurDuProfil()
    await ouvrirMonProfil({ fiche: { ...GERANT, email: null } as unknown as Artisan })
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
    saisir(screen.getByLabelText('E-mail professionnel'), '')
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
    saisir(screen.getByLabelText('Téléphone'), '+351 211 111 111')
    enregistrer()
    await laisserFinir()
    expect(envois).toEqual([{ adresse: FICHE, corps: { phone: '+351 211 111 111' } }])
    expect(messages.warning).not.toHaveBeenCalled()
  })

  it.each(['joão@exemplo.test', 'a..b@exemplo.test', '.a@exemplo.test', 'a.@exemplo.test', 'a@exemplo..test'])('e-mail que le serveur refuserait (%s) : dit devant le champ, rien ne part', async (adresse) => {
    const envois = serveurDuProfil()
    await ouvrirMonProfil()
    saisir(screen.getByLabelText('E-mail professionnel'), adresse)
    enregistrer()
    await laisserFinir()
    expect(envois).toEqual([])
    expect(messages.warning.mock.calls).toEqual([['Indiquez un e-mail valide.']])
  })

  it.each(['ouvrier', 'comptable'])('Entrée dans un champ en lecture seule (%s) : rien ne part et rien ne se dit', async (role) => {
    const paiement = { corps: { paiement_modes: MODES.map((mode) => ({ ...mode, actif: mode.type === 'cheque' })), paiement_mention_devis: true, paiement_mention_facture: true } }
    const envois = serveurDuProfil({ paiement })
    const { container } = await ouvrirMonProfil({ fiche: invite(role), ficheModifiable: false, ficheEnTeteSeulement: role === 'ouvrier' })
    for (const formulaire of container.querySelectorAll('form')) fireEvent.submit(formulaire)
    await laisserFinir()
    expect(envois).toEqual([])
    expect(Object.values(messages).flatMap((dire) => dire.mock.calls)).toEqual([])
  })
})

/** 48 heures, l'un des délais proposés. */
const choisirLeDelai = (liste: HTMLElement) => saisir(liste, [...(liste as HTMLSelectElement).options].find(({ value }) => value.includes('48'))!.value)

describe('zones et conditions', () => {
  it('fiche sans zones : celles gardées sur le poste, d’un autre compte peut-être, ne sont pas proposées', async () => {
    serveurDuProfil()
    services.colonnes = { intervention_zones: null, conditions_intervention: null }
    localStorage.setItem('vitfix_intervention_zones', JSON.stringify({ regions: ['Algarve'], depts: ['08 - Faro'], cities: ['Faro'] }))
    const { container } = await ouvrirMonProfil()
    expect(dans(container, "Zones d'intervention").getByText('Aucune zone choisie.')).toBeInTheDocument()
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
  })

  it('conditions : quitter l’écran pendant l’envoi puis revenir montre ce qui a été envoyé', async () => {
    serveurDuProfil()
    services.colonnes = { ...services.colonnes, conditions_intervention: null }
    const { container, unmount } = await ouvrirMonProfil()
    const laisser = retenir((corps) => 'conditions_intervention' in corps)
    const carte = dans(container, "Conditions d'intervention")
    choisirLeDelai(carte.getByLabelText('Délai de visite'))
    fireEvent.click(carte.getByRole('button', { name: /^Enregistrer/ }))
    await laisserFinir()
    unmount()
    const envoye = JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)![1]!.body)) as { conditions_intervention: unknown }
    expect(envoye.conditions_intervention).toMatchObject({ delai_visite: { valeur: 48 } })
    const retour = await ouvrirMonProfil()
    services.colonnes = { ...services.colonnes, ...envoye }
    laisser()
    await laisserFinir()
    expect(dans(retour.container, "Conditions d'intervention").getByLabelText('Délai de visite')).toHaveDisplayValue(/48/)
  })

  it('conditions d’un compte invité : l’écran Aide lit celles qui viennent d’être enregistrées', async () => {
    serveurDuProfil()
    const fiche = invite('secretaire', { fiche_societe_id: 'fiche-de-l-invite' })
    const { container } = await ouvrirMonProfil({ fiche })
    const carte = dans(container, "Conditions d'intervention")
    choisirLeDelai(carte.getByLabelText('Délai de visite'))
    fireEvent.click(carte.getByRole('button', { name: /^Enregistrer/ }))
    await laisserFinir()
    expect(conditionsGardees('fiche-de-l-invite', null)).toMatchObject({ delai_visite: { valeur: 48 } })
    expect(conditionsGardees('autre-fiche', null)).toBeNull()
  })
})

describe('Retour du navigateur', () => {
  const adresse = () => globalThis.location.search
  const reculer = () => act(async () => { globalThis.history.back(); await new Promise((resoudre) => setTimeout(resoudre, 60)) })

  it('des zones pas enregistrées demandent confirmation ; quitter mène bien à l’écran d’avant', async () => {
    globalThis.history.pushState({}, '', '?p=devis')
    globalThis.history.pushState({}, '', '?p=settings')
    serveurDuProfil()
    await ouvrirMonProfil()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    await laisserFinir()
    await reculer()
    expect(adresse()).toBe('?p=settings')
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Retirer Norte' })).toBeNull()

    await reculer()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitter sans enregistrer' }))
    await laisserFinir()
    await waitFor(() => expect(adresse()).toBe('?p=devis'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('rien à perdre, ou tout enregistré : le Retour passe du premier coup', async () => {
    globalThis.history.pushState({}, '', '?p=devis')
    globalThis.history.pushState({}, '', '?p=settings')
    serveurDuProfil()
    await ouvrirMonProfil()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    enregistrer('Enregistrer les zones')
    await laisserFinir()
    await laisserFinir()
    await reculer()
    expect(adresse()).toBe('?p=devis')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})

describe('mot de passe', () => {
  it.each([
    ['fr', 'weak_password', /plus difficile à deviner/], ['pt', 'weak_password', /mais difícil de adivinhar/], ['fr', 'session_not_found', /Reconnectez-vous/],
  ] as const)('%s, refus « %s » : la vraie raison, et les champs restent remplis', async (langue, code, attendu) => {
    serveurDuProfil()
    services.updateUser.mockResolvedValue({ error: { code, message: 'texte anglais' } })
    const { container } = await ouvrirMonProfil({ langue })
    const champs = [...container.querySelectorAll<HTMLInputElement>('input[type="password"]')]
    for (const champ of champs) saisir(champ, 'Exemplo-Longo-1')
    fireEvent.submit(champs[0].closest('form')!)
    await laisserFinir()
    expect(messages.error.mock.calls.flat()).toEqual([expect.stringMatching(attendu)])
    expect(champs.map(({ value }) => value)).toEqual(['Exemplo-Longo-1', 'Exemplo-Longo-1'])
  })
})

describe('« Disponible dès le »', () => {
  const a = (heure: string, debut: string) => {
    vi.useFakeTimers({ now: new Date(heure) })
    const conditions = { delai_visite: null, visite: null, visite_prix_ttc: null, visite_deduite: false, debut_travaux: debut, rapport_assurance: false } as const
    const { valeur, graphique } = disponibilite({ pret: true, enregistrees: conditions, aujourdhui: dateDuJourLocale() }, false)
    vi.useRealTimers()
    const cases = graphique?.type === 'cases' ? graphique.elements.flatMap(({ texte }, rang) => (texte ? [rang] : [])) : []
    return [String(valeur).replaceAll(/\s/g, ' '), ...cases]
  }
  it.each([
    ['passé', '2027-01-15T12:00:00', '2027-01-14', ['Dès maintenant', 0]],
    ['aujourd’hui, juste après minuit', '2027-01-15T00:00:01', '2027-01-15', ['Dès maintenant', 0]],
    ['demain, juste avant minuit', '2027-01-15T23:59:59', '2027-01-16', ['16/01', 1]],
    ['par-dessus le changement d’heure', '2027-03-27T23:30:00', '2027-03-29', ['29/03', 2]],
    ['dans un an moins un jour', '2027-01-15T12:00:00', '2028-01-14', ['14/01']],
    ['dans un an', '2027-01-15T12:00:00', '2028-01-15', ['15/01/2028']],
  ])('%s', (_cas, maintenant, debut, attendu) => { expect(a(maintenant, debut)).toEqual(attendu) })
})

// tests/components/situations-travaux-ecran.test.tsx
//
// Écran « Situations de travaux » actuel (components/dashboard/btp/SituationsTravaux.tsx). Écrits le 26/12/2026 sur
// l'ancien code, avant de sortir sa logique dans hooks/dashboard/useSituations.ts : montants facturés au client, envois
// exacts au serveur, numérotation, saisies gardées ou remises à zéro. Les textes portugais ont déjà leurs essais
// (i18n-pt-modules-btp-2), la clé de cache aussi (btp-cle-cache-compte).
// Les cas « comme aujourd'hui » figent un comportement connu, pas un souhait.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
    },
  },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { SituationsTravaux } from '@/components/dashboard/btp/SituationsTravaux'
import { LanguageProvider } from '@/lib/i18n/context'

type Ligne = Record<string, unknown>
const poste = (nom: string, quantite: number, prixUnit: number, avancement: number, unite = 'u') => ({ poste: nom, quantite, unite, prixUnit, avancement })
const situation = (id: string, plus: Ligne = {}): Ligne => ({
  id, chantier_id: null, chantier: 'Obra Norte', client: 'Cliente A', numero: 1, date: '2026-11-05', montant_marche: 20000,
  travaux: [poste('Fundações', 3, 33.33, 50)], statut: 'brouillon', ...plus,
})

/** Lignes en base, lues et écrites par le serveur simulé. */
let base: { chantiers: Ligne[]; situations: Ligne[] }
let envois: Array<{ table: string; action: string; id?: string; data?: Ligne }>
let refuser: boolean
/** Tant qu'elle est en place, la réponse aux écritures attend ce signal. */
let retenue: Promise<void> | undefined

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
const lue = (ligne: Ligne) => (typeof ligne.travaux === 'string' ? { ...ligne, travaux: JSON.parse(ligne.travaux) as unknown } : ligne)
function ecrire({ action, id, data }: (typeof envois)[number]) {
  if (refuser) return json({ error: 'Refusé.' }, 500)
  const ligne = lue(action === 'update' ? { ...base.situations.find((s) => s.id === id), ...data } : { id: 'neuve', ...data })
  base.situations = action === 'update' ? base.situations.map((s) => (s.id === id ? ligne : s)) : [ligne, ...base.situations]
  return json({ row: ligne }, 201)
}

// Un compte par rendu : le hook garde ses lectures en cache par compte.
let comptes = 0
const monter = (langue: 'fr' | 'pt' = 'fr') => {
  comptes += 1
  return render(
    <LanguageProvider initialLocale={langue}><SituationsTravaux orgRole="pro_societe" userId={`fiche-${comptes}`} authUserId={`compte-${comptes}`} /></LanguageProvider>,
  )
}
/** Nombre d'euros comme l'écran l'écrit. */
const euros = (montant: number) => `${montant.toLocaleString('fr-FR')} €`
const cartes = () => [...document.querySelectorAll<HTMLElement>('.v5-sg2 > div:first-child > .v5-card:not(.etat-vide)')]
const lignes = () => [...document.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent))
const total = () => document.querySelector('tfoot td:last-child')?.textContent
const etape = () => document.querySelector('.v5-tab-b.active')?.textContent
const ouvrir = async (rang = 0) => { await waitFor(() => expect(cartes().length).toBeGreaterThan(rang)); fireEvent.click(cartes()[rang]) }
const remplirPoste = (nom: string, quantite: string, prix: string, avancement: string) => {
  fireEvent.change(screen.getByPlaceholderText('Poste'), { target: { value: nom } })
  fireEvent.change(screen.getByPlaceholderText('Qté'), { target: { value: quantite } })
  fireEvent.change(screen.getByPlaceholderText('P.U. €'), { target: { value: prix } })
  fireEvent.change(document.querySelector('input[type=range]')!, { target: { value: avancement } })
}

beforeEach(() => {
  base = { chantiers: [], situations: [] }
  envois = []
  refuser = false
  retenue = undefined
  localStorage.clear()
  vi.mocked(toast.error).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body)) as (typeof envois)[number]
      envois.push(corps)
      await retenue
      return ecrire(corps)
    }
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') as keyof typeof base
    return json({ [table]: base[table] })
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Situations : la liste et le détail', () => {
  it('montre chaque situation dans l’ordre du serveur, avec son total', async () => {
    base.situations = [
      situation('b', { numero: 3, statut: 'payée', travaux: [poste('Muro', 12.5, 48.4, 100, 'm²'), poste('Laje', 1, 24500, 14.23, 'forfait')] }),
      situation('a', { chantier: 'Obra Sul', client: 'Cliente B' }), situation('c', { travaux: [], statut: 'envoyée' }),
    ]
    monter()
    expect(document.body.textContent).toContain('Chargement...')
    expect(document.body.textContent).toContain('Créez votre première situation de travaux')
    await waitFor(() => expect(cartes()).toHaveLength(3))
    expect(cartes().map((carte) => carte.textContent)).toEqual([
      `Situation n°3payéeObra NorteCliente A${euros(4091.35)}`, `Situation n°1brouillonObra SulCliente B${euros(49.995)}`, `Situation n°1envoyéeObra NorteCliente A${euros(0)}`,
    ])
    expect(document.body.textContent).toContain('Sélectionnez une situation')
  })

  it('le détail écrit chaque poste, son montant et le total', async () => {
    base.situations = [situation('b', { numero: 3, travaux: [poste('Muro', 12.5, 48.4, 100, 'm²'), poste('Laje', 1, 24500, 14.23, 'forfait')] })]
    monter()
    await ouvrir()
    expect(lignes()).toEqual([
      ['Muro', '12.5', 'm²', (48.4).toLocaleString('fr-FR'), '100%', euros(605)],
      ['Laje', '1', 'forfait', (24500).toLocaleString('fr-FR'), '14.23%', euros(3486.35)],
    ])
    expect(total()).toBe(euros(4091.35))
    expect(etape()).toBe('brouillon')
  })

  it('le total n’arrondit pas chaque poste, comme aujourd’hui : trois tiers de centime en font un', async () => {
    const tiers = poste('Tiers', 1, 0.01, 33.3334)
    base.situations = [situation('a', { travaux: [tiers, tiers, tiers] })]
    monter()
    await ouvrir()
    expect(total()).toBe(euros(0.01))
  })
})

describe('Situations : créer', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24, 10, 0) }) })
  const CHANTIERS = [
    { id: 'c1', titre: 'Obra Norte', client: 'Cliente A', statut: 'En cours', budget: 30000 }, { id: 'c2', titre: 'Obra Nova', client: '', statut: 'En cours' },
  ]
  const nouvelle = () => fireEvent.click(screen.getByRole('button', { name: /Nouvelle situation/ }))
  const creer = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Créer' })
  const champClient = () => document.querySelector<HTMLInputElement>('.v5-fr input')!
  const champMontant = () => document.querySelector<HTMLInputElement>('.v5-fr + div input')!
  const choisir = async (id: string) => {
    await waitFor(() => expect(document.querySelectorAll('.v5-fr select option')).toHaveLength(3))
    fireEvent.change(document.querySelector('.v5-fr select')!, { target: { value: id } })
  }

  it('le numéro suit le plus grand du même chantier, le client vient du chantier, la situation créée s’ouvre', async () => {
    base = { chantiers: CHANTIERS, situations: [situation('a', { numero: 2 }), situation('b', { numero: 5 }), situation('c', { chantier: 'Obra Sul', numero: 9 })] }
    monter()
    await waitFor(() => expect(cartes()).toHaveLength(3))
    nouvelle()
    expect(creer().disabled).toBe(true)
    await choisir('c1')
    expect(champClient().value).toBe('Cliente A')
    expect(champMontant().value).toBe('0')
    fireEvent.change(champMontant(), { target: { value: '30000.5' } })
    fireEvent.click(creer())
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toEqual({
      table: 'situations_btp', action: 'insert',
      data: { chantier_id: 'c1', chantier: 'Obra Norte', client: 'Cliente A', numero: 6, date: '2026-12-24', montant_marche: 30000.5, travaux: '[]', statut: 'brouillon' },
    })
    await waitFor(() => expect(cartes()).toHaveLength(4))
    expect(document.querySelector('.carte-entete')?.textContent).toContain('Situation n°6 — Obra Norte')
    expect(screen.queryByRole('button', { name: 'Créer' })).toBeNull()
    // La saisie reste dans le formulaire, comme aujourd'hui.
    nouvelle()
    expect([champClient().value, champMontant().value]).toEqual(['Cliente A', '30000.5'])
  })

  it('première situation d’un chantier : numéro 1 ; sans client, rien ne part', async () => {
    base.chantiers = CHANTIERS
    monter()
    nouvelle()
    await choisir('c2')
    expect(creer().disabled).toBe(true)
    fireEvent.change(champClient(), { target: { value: 'Cliente C' } })
    fireEvent.click(creer())
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0].data).toMatchObject({ numero: 1, client: 'Cliente C', montant_marche: 0 })
  })

  it('refusée : la raison s’affiche, le formulaire et sa saisie restent', async () => {
    base.chantiers = CHANTIERS
    refuser = true
    monter()
    nouvelle()
    await choisir('c1')
    fireEvent.click(creer())
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(champClient().value).toBe('Cliente A')
    expect(document.body.textContent).toContain('Sélectionnez une situation')
  })
})

describe('Situations : ajouter un poste', () => {
  it('le poste s’ajoute à la suite des autres, rien d’autre n’est réécrit, la saisie repart à zéro', async () => {
    base.situations = [situation('a')]
    monter()
    await ouvrir()
    const ajouter = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Ajouter' })
    expect(ajouter().disabled).toBe(true)
    remplirPoste('Cobertura', '2.5', '120', '40')
    fireEvent.change(document.querySelector('select')!, { target: { value: 'forfait' } })
    fireEvent.click(ajouter())
    await waitFor(() => expect(lignes()).toHaveLength(2))
    expect(envois).toEqual([{
      table: 'situations_btp', action: 'update', id: 'a',
      data: { travaux: JSON.stringify([poste('Fundações', 3, 33.33, 50), poste('Cobertura', 2.5, 120, 40, 'forfait')]) },
    }])
    expect(total()).toBe(euros(169.995))
    await waitFor(() => expect(screen.getByPlaceholderText<HTMLInputElement>('Poste').value).toBe(''))
    expect([document.querySelector('select')?.value, document.querySelector<HTMLInputElement>('input[type=range]')?.value]).toEqual(['u', '0'])
  })

  it('refusé : la raison s’affiche, la saisie reste et la liste ne change pas', async () => {
    base.situations = [situation('a')]
    refuser = true
    monter()
    await ouvrir()
    remplirPoste('Cobertura', '2', '120', '40')
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByPlaceholderText<HTMLInputElement>('Poste').value).toBe('Cobertura')
    expect(lignes()).toHaveLength(1)
  })
})

describe('Situations : changer d’étape', () => {
  it('la nouvelle étape part seule et s’affiche, en avant comme en arrière', async () => {
    base.situations = [situation('a', { statut: 'validée' })]
    monter()
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'envoyée' }))
    await waitFor(() => expect(etape()).toBe('envoyée'))
    expect(envois).toEqual([{ table: 'situations_btp', action: 'update', id: 'a', data: { statut: 'envoyée' } }])
    expect(cartes()[0].textContent).toContain('envoyée')
  })

  // Écart voulu : l'ancien code montrait la nouvelle étape même refusée.
  it('refusée : la raison s’affiche et l’étape enregistrée reste', async () => {
    base.situations = [situation('a'), situation('b', { numero: 7, statut: 'validée' })]
    refuser = true
    monter()
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'payée' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(etape()).toBe('brouillon')
  })
})

// Écart voulu : dans l'ancien code, un refus tardif marquait l'autre situation, et un poste tardif la refermait.
describe('Situations : une réponse tardive', () => {
  /** Ouvre la seconde situation pendant que la réponse à l'envoi se fait attendre, puis laisse la réponse arriver. */
  async function repondreAilleurs(envoyer: () => void, avantLaReponse = () => {}) {
    base.situations = [situation('a'), situation('b', { numero: 7, statut: 'validée' })]
    monter()
    await ouvrir()
    let repondre = () => {}
    retenue = new Promise((suite) => { repondre = suite })
    envoyer()
    await waitFor(() => expect(envois).toHaveLength(1))
    await ouvrir(1)
    avantLaReponse()
    await act(async () => { repondre(); await new Promise((suite) => setTimeout(suite, 30)) })
    expect(document.querySelector('.carte-entete')?.textContent).toContain('n°7')
    expect(etape()).toBe('validée')
  }

  it('étape enregistrée ou refusée : l’autre situation, ouverte entre-temps, garde la sienne', async () => {
    await repondreAilleurs(() => fireEvent.click(screen.getByRole('button', { name: 'payée' })))
    expect(cartes()[0].textContent).toContain('payée')
    cleanup()
    envois = []
    refuser = true
    await repondreAilleurs(() => fireEvent.click(screen.getByRole('button', { name: 'payée' })))
    expect(cartes()[0].textContent).toContain('brouillon')
  })

  it('poste enregistré : l’autre situation reste ouverte, et le poste commencé entre-temps reste saisi', async () => {
    await repondreAilleurs(
      () => { remplirPoste('Cobertura', '2', '100', '50'); fireEvent.click(screen.getByRole('button', { name: 'Ajouter' })) },
      () => remplirPoste('Pintura', '1', '10', '100'),
    )
    expect(cartes()[0].textContent).toContain(euros(149.995))
    expect(lignes()).toHaveLength(1)
    expect(screen.getByPlaceholderText<HTMLInputElement>('Poste').value).toBe('Pintura')
  })
})

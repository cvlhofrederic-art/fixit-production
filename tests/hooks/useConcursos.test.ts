// tests/hooks/useConcursos.test.ts
//
// Appels d'offres (hooks/dashboard/useConcursos.ts) : ce que le design final lui demande en plus de l'écran actuel. La base
// remplace la liste des lots d'un seul tenant : un lot ajouté ne doit jamais effacer celui qu'un collègue vient d'ajouter.
// L'écran actuel a ses essais (tests/components/dpgf-ecran.test.tsx).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: vi.fn() } } }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))

import { useConcursos } from '@/hooks/dashboard/useConcursos'

const lot = (designation: string) => ({ numero: '1', designation, montantHT: 10 })
const ligne = (id: string, plus: Record<string, unknown> = {}) => ({
  id, titre: 'Escola Nova', client: 'Cliente A', date_remise: '2027-02-10', montant_estime: 1000, statut: 'en_cours', lots: [lot('Premier')], ...plus,
})
const SAISIE = { titre: 'Muro', client: 'Cliente B', dateRemise: '2027-03-01', montantEstime: 500 }

/** Table du serveur simulé ; `panne` fait échouer les lectures, `refus` les écritures. */
let table: Record<string, unknown>[]
let panne: boolean
let refus: boolean
let coupee: boolean
const envois = vi.fn<(envoi: { id?: string; data: Record<string, unknown> }) => void>()
const reponse = (corps: unknown, status = 200) => Response.json(corps, { status })
/** Les lots voyagent en JSON dans l'envoi. */
const lotsEnvoyes = () => JSON.parse(String(envois.mock.lastCall?.[0].data.lots)) as unknown

function ecrire(envoi: { id?: string; data: Record<string, unknown> }): Response {
  envois(envoi)
  if (refus) return reponse({ error: 'Refusé.' }, 400)
  const row = envoi.id ? { ...table.find(({ id }) => id === envoi.id), ...envoi.data } : { id: 'nouveau', ...envoi.data }
  table = envoi.id ? table.map((l) => (l.id === envoi.id ? row : l)) : [row, ...table]
  return reponse({ row }, 201)
}

beforeEach(() => {
  table = [ligne('a1'), ligne('a2', { titre: 'Outro', lots: [] })]
  panne = false
  refus = false
  coupee = false
  envois.mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (init?.method === 'POST') return ecrire(JSON.parse(String(init.body)))
    return panne ? reponse({ error: 'Indisponible.' }, 503) : reponse({ dpgf: table, ...(coupee && { plafondsAtteints: { dpgf: table.length } }) })
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// Un compte par essai : les lectures sont gardées en cache par compte.
let rang = 0
async function lire(relireAvantEcriture = true) {
  rang += 1
  const { result } = renderHook(() => useConcursos({ userId: `fiche-${rang}`, authUserId: `compte-${rang}`, relireAvantEcriture }))
  expect([result.current.enLecture, result.current.lue]).toEqual([true, false])
  await waitFor(() => expect(result.current.enLecture).toBe(false))
  return result
}
/** Lit la liste et ouvre le premier appel d'offres. */
async function ouvrirLePremier() {
  const ecran = await lire()
  act(() => ecran.current.ouvrir(ecran.current.concursos[0]))
  return ecran
}

describe('ajouter un lot', () => {
  it('un lot fait à partir des lots déjà là voit ceux qu’un collègue vient d’ajouter', async () => {
    const ecran = await ouvrirLePremier()
    table = [ligne('a1', { lots: [lot('Premier'), lot('Collègue')] })]
    const faire = vi.fn((dejaLa: unknown) => ({ ...lot('Le mien'), numero: String((dejaLa as unknown[]).length + 1) }))
    expect(await act(() => ecran.current.ajouterLot('a1', faire))).toBe('ajouté')
    expect(lotsEnvoyes()).toEqual([lot('Premier'), lot('Collègue'), { ...lot('Le mien'), numero: '3' }])
  })

  it('garde celui qu’un collègue vient d’enregistrer, et le métré ouvert montre les deux', async () => {
    const ecran = await ouvrirLePremier()
    table = [ligne('a1', { lots: [lot('Premier'), lot('Du collègue')] }), table[1]]
    expect(await act(() => ecran.current.ajouterLot('a1', lot('Le mien')))).toBe('ajouté')
    expect(lotsEnvoyes()).toEqual([lot('Premier'), lot('Du collègue'), lot('Le mien')])
    expect(ecran.current.ouvert?.lots.map((l) => l.designation)).toEqual(['Premier', 'Du collègue', 'Le mien'])
  })

  it('liste illisible à ce moment-là : rien ne part, et le dire', async () => {
    const ecran = await ouvrirLePremier()
    panne = true
    expect(await act(() => ecran.current.ajouterLot('a1', lot('Le mien')))).toBe('non relu')
    expect(envois).not.toHaveBeenCalled()
  })

  it('un lot commencé pendant l’envoi du précédent reste ; sinon la saisie se vide', async () => {
    const ecran = await ouvrirLePremier()
    act(() => ecran.current.setLot(lot('Un')))
    let envoi: Promise<unknown> = Promise.resolve()
    act(() => { envoi = ecran.current.ajouterLot('a1') })
    act(() => ecran.current.setLot(lot('Deux')))
    await act(() => envoi)
    expect(ecran.current.lot.designation).toBe('Deux')
    await act(() => ecran.current.ajouterLot('a1'))
    expect(ecran.current.lot.designation).toBe('')
    expect(lotsEnvoyes()).toEqual([lot('Premier'), lot('Un'), lot('Deux')])
  })

  it('appel d’offres absent de la liste relue : rien ne part, et le métré reste ouvert', async () => {
    const ecran = await ouvrirLePremier()
    table = [table[1]]
    expect(await act(() => ecran.current.ajouterLot('a1', lot('Le mien')))).toBe('disparu')
    expect(envois).not.toHaveBeenCalled()
    expect(ecran.current.ouvert?.id).toBe('a1')
  })

  it('refusé par le serveur : le métré ne change pas', async () => {
    const ecran = await ouvrirLePremier()
    refus = true
    expect(await act(() => ecran.current.ajouterLot('a1', lot('Le mien')))).toBe('refusé')
    expect(ecran.current.ouvert?.lots).toHaveLength(1)
  })

  it.each([null, 'illisible', { designation: 'seul' }])('ancien dossier sans liste de lots (%j) : le lot devient le premier', async (lots) => {
    table = [ligne('a1', { lots })]
    const ecran = await lire()
    expect(await act(() => ecran.current.ajouterLot('a1', lot('Le mien')))).toBe('ajouté')
    expect(lotsEnvoyes()).toEqual([lot('Le mien')])
  })

  it('l’écran actuel n’a pas l’option : il écrit sur la liste qu’il a, sans la relire', async () => {
    const ecran = await lire(false)
    panne = true
    expect(await act(() => ecran.current.ajouterLot('a1', lot('Le mien')))).toBe('ajouté')
    expect(lotsEnvoyes()).toEqual([lot('Premier'), lot('Le mien')])
  })

  it('l’écran actuel ajoute aussi au dossier qu’il vient de créer, même si la liste n’a pas pu être relue depuis', async () => {
    const ecran = await lire(false)
    panne = true
    await act(() => ecran.current.creer(SAISIE))
    expect(ecran.current.concursos).toHaveLength(2)
    expect(await act(() => ecran.current.ajouterLot('nouveau', lot('Le mien')))).toBe('ajouté')
    expect(lotsEnvoyes()).toEqual([lot('Le mien')])
  })
})

describe('créer un appel d’offres', () => {
  it('l’enregistre en cours et sans lot, puis l’ouvre', async () => {
    const ecran = await lire()
    const cree = await act(() => ecran.current.creer(SAISIE))
    expect(envois.mock.lastCall?.[0].data).toEqual({
      titre: 'Muro', client: 'Cliente B', date_remise: '2027-03-01', montant_estime: 500, statut: 'en_cours', lots: '[]',
    })
    expect([cree?.id, ecran.current.ouvert?.titre]).toEqual(['nouveau', 'Muro'])
  })

  it('refusé : rien ne s’ouvre', async () => {
    const ecran = await lire()
    refus = true
    expect(await act(() => ecran.current.creer(SAISIE))).toBeNull()
    expect(ecran.current.ouvert).toBeNull()
  })
})

describe('changer de statut', () => {
  it('n’envoie que le statut ; le métré le montre une fois enregistré, jamais après un refus', async () => {
    const ecran = await ouvrirLePremier()
    refus = true
    expect(await act(() => ecran.current.changerStatut('a1', 'soumis'))).toBe(false)
    expect(ecran.current.ouvert?.statut).toBe('en_cours')
    refus = false
    expect(await act(() => ecran.current.changerStatut('a1', 'soumis'))).toBe(true)
    expect(envois.mock.lastCall?.[0]).toMatchObject({ id: 'a1', data: { statut: 'soumis' } })
    expect(ecran.current.ouvert?.statut).toBe('soumis')
  })

  it('celui d’un autre appel d’offres que celui qui est ouvert ne touche pas à l’affichage', async () => {
    const ecran = await ouvrirLePremier()
    await act(() => ecran.current.changerStatut('a2', 'perdu'))
    expect([ecran.current.ouvert?.id, ecran.current.ouvert?.statut]).toEqual(['a1', 'en_cours'])
  })
})

describe('la liste', () => {
  it('relue : le métré ouvert montre ce qu’un collègue y a changé', async () => {
    const ecran = await ouvrirLePremier()
    table = [ligne('a1', { statut: 'gagné' }), table[1]]
    await act(() => ecran.current.changerStatut('a2', 'soumis'))
    expect(ecran.current.ouvert?.statut).toBe('gagné')
  })

  it('jamais lue : inconnue, pas vide', async () => {
    panne = true
    const ecran = await lire()
    expect([ecran.current.lue, ecran.current.concursos]).toEqual([false, []])
  })

  it('coupée par le serveur : le dit', async () => {
    coupee = true
    const ecran = await lire()
    expect([ecran.current.lue, ecran.current.coupee]).toEqual([true, true])
  })
})

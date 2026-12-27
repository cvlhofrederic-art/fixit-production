// tests/hooks/useClients.test.ts
//
// Base clients (hooks/dashboard/useClients.ts), partagée par l'écran actuel et par le design final. La lecture, la
// recherche, la saisie et le stockage sont vérifiés à travers l'écran (tests/components/clients-section-comportement.test.tsx).
// Ici, ce qu'il ne montre pas et que le design final lira : lecture en échec, résultat des actions, liste complète.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const lireSession = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: lireSession } } }))

import { useClients, type EntreeClients } from '@/hooks/dashboard/useClients'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

const CLE = 'fixit_manual_clients_fiche-1'
const ALPHA = { id: 'f1', name: 'Cabinet Alpha', type: 'syndic', origine: 'import' }
const BRUNO = { id: 'f2', name: 'Bruno Exemple', type: 'particulier' }
const serveur = vi.fn()
const demanderConfirmation = vi.fn()

const entree = (id: string): EntreeClients => ({ artisan: { id } as EntreeClients['artisan'], orgRole: 'pro_societe' })
const enregistrees = () => JSON.parse(localStorage.getItem(CLE) ?? 'null')

/** Ouvre la base clients d'une société BTP, lecture finie. */
async function ouvrir(options: Partial<EntreeClients> = {}) {
  const rendu = renderHook(useClients, { initialProps: { ...entree('fiche-1'), ...options } })
  await waitFor(() => expect(rendu.result.current.chargement).toBe(false))
  return rendu
}

/** Lance une action du hook et rend son résultat, que act ne rend pas. */
function faire<T>(action: () => T): T {
  let resultat!: T
  act(() => { resultat = action() })
  return resultat
}

beforeEach(() => {
  localStorage.setItem(CLE, JSON.stringify([ALPHA, BRUNO]))
  lireSession.mockResolvedValue({ data: { session: null } })
  serveur.mockResolvedValue({ ok: true, json: async () => ({ clients: [] }) })
  vi.stubGlobal('fetch', serveur)
  vi.stubGlobal('confirm', demanderConfirmation)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  localStorage.clear()
})

describe('useClients', () => {
  it.each([
    ['refus du serveur', () => serveur.mockResolvedValueOnce({ ok: false, status: 500 })],
    ['réponse sans liste', () => serveur.mockResolvedValueOnce({ ok: true, json: async () => ({}) })],
    ['session illisible', () => lireSession.mockRejectedValueOnce(new Error('verrou'))],
  ])('%s : échec signalé une fois la lecture finie, oublié dès la lecture suivante', async (_cas, preparer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    preparer()
    const { result, rerender } = await ouvrir()
    expect(result.current.echecLecture).toBe(true)
    expect(result.current.clients.map((c) => c.name)).toEqual(['Cabinet Alpha', 'Bruno Exemple'])

    rerender(entree('fiche-2'))
    expect(result.current).toMatchObject({ chargement: true, echecLecture: false })
    await waitFor(() => expect(result.current.chargement).toBe(false))
    expect(result.current.echecLecture).toBe(false)
  })

  it('enregistrer rend la fiche enregistrée, ou null si rien ne l’est : formulaire incomplet, client qui a un compte', async () => {
    const { result } = await ouvrir()
    act(() => result.current.ouvrirNouveau())
    expect(faire(() => result.current.enregistrer())).toBeNull()
    expect(result.current.fenetreOuverte).toBe(true)

    act(() => result.current.setFormulaire((avant) => ({ ...avant, firstName: 'Carla', lastName: 'Exemple' })))
    const neuve = faire(() => result.current.enregistrer())
    expect(neuve).toMatchObject({ id: expect.stringMatching(/^manual_\d+$/), name: 'Carla Exemple', bookings: [] })
    expect(result.current.fenetreOuverte).toBe(false)

    act(() => result.current.ouvrirModification(result.current.clients[1]))
    act(() => result.current.setFormulaire((avant) => ({ ...avant, phone: '01 00 00 00 01' })))
    const modifiee = faire(() => result.current.enregistrer())
    expect(modifiee).toMatchObject({ ...ALPHA, phone: '01 00 00 00 01' })
    act(() => result.current.ouvrirModification({ id: 'compte-1', name: 'Ana Exemple', type: 'societe' }))
    expect(faire(() => result.current.enregistrer())).toBeNull()
    expect(enregistrees()).toEqual([neuve, modifiee, BRUNO])
  })

  it('supprimer dit si la fiche y était, sans demander confirmation : c’est à l’écran de le faire', async () => {
    const { result } = await ouvrir()
    expect(faire(() => result.current.supprimer('compte-1'))).toBe(false)
    expect(faire(() => result.current.supprimer('f1'))).toBe(true)
    expect(enregistrees()).toEqual([BRUNO])
    expect(demanderConfirmation).not.toHaveBeenCalled()
  })

  it('la liste complète reste la même pendant une recherche : le design final la trie et la filtre lui-même', async () => {
    const { result } = await ouvrir()
    const complete = result.current.clients
    act(() => { result.current.setRecherche('alpha'); result.current.setFamille('particuliers') })
    expect(result.current.clientsFiltres).toEqual([])
    act(() => result.current.setFamille('entreprises'))
    expect(result.current.clientsFiltres).toEqual([{ ...ALPHA, source: 'manual' }])
    expect(result.current.clients).toBe(complete)
    expect(result.current).toMatchObject({ nombreDeParticuliers: 1, nombreDEntreprises: 1 })
  })

  describe('fiche ajoutée au navigateur depuis l’ouverture (autre onglet, réservation confirmée)', () => {
    const CARLA = { id: 'f3', name: 'Carla Exemple', type: 'particulier' }
    /** Modifie Alpha, puis supprime Bruno, alors que Carla vient d'arriver. */
    async function modifierPuisSupprimer(options?: Partial<EntreeClients>) {
      const { result } = await ouvrir(options)
      localStorage.setItem(CLE, JSON.stringify([ALPHA, BRUNO, CARLA]))
      act(() => result.current.ouvrirModification(result.current.clients[0]))
      act(() => result.current.setFormulaire((avant) => ({ ...avant, phone: '01 00 00 00 01' })))
      act(() => { result.current.enregistrer() })
      act(() => { result.current.supprimer('f2') })
      expect(result.current.clients.map((c) => c.id)).toEqual(enregistrees().map((c: { id: string }) => c.id))
      return enregistrees()
    }

    it('relue avant d’écrire : elle est gardée, et s’affiche', async () => {
      expect(await modifierPuisSupprimer({ relireAvantEcriture: true })).toMatchObject([{ id: 'f1', phone: '01 00 00 00 01' }, CARLA])
    })

    it('par défaut, comme dans l’écran actuel, la liste lue à l’ouverture est réécrite', async () => {
      expect(await modifierPuisSupprimer()).toMatchObject([{ id: 'f1', phone: '01 00 00 00 01' }])
    })
  })

  it('données du navigateur effacées pendant que l’écran est ouvert : les fiches affichées sont réécrites avec la nouvelle', async () => {
    const { result } = await ouvrir({ relireAvantEcriture: true })
    localStorage.clear()
    act(() => result.current.ouvrirNouveau())
    act(() => result.current.setFormulaire((avant) => ({ ...avant, firstName: 'Carla', lastName: 'Exemple' })))
    act(() => { result.current.enregistrer() })
    expect(enregistrees()).toMatchObject([{ name: 'Carla Exemple' }, ALPHA, BRUNO])
  })

  it.each([
    ['relue avant d’écrire : la liste affichée ne change pas', true, ['Cabinet Alpha', 'Bruno Exemple']],
    ['par défaut, comme dans l’écran actuel : la liste affichée porte déjà la fiche refusée', false, ['Carla Exemple', 'Cabinet Alpha', 'Bruno Exemple']],
  ])('stockage plein, %s', async (_cas, relireAvantEcriture, affiches) => {
    const { result } = await ouvrir({ relireAvantEcriture })
    act(() => result.current.ouvrirNouveau())
    act(() => result.current.setFormulaire((avant) => ({ ...avant, firstName: 'Carla', lastName: 'Exemple' })))
    remplirLeStockage()
    act(() => { expect(() => result.current.enregistrer()).toThrow('quota') })
    expect(result.current.fenetreOuverte).toBe(true)
    expect(result.current.clients.map((c) => c.name)).toEqual(affiches)
    expect(enregistrees()).toEqual([ALPHA, BRUNO])
  })
})

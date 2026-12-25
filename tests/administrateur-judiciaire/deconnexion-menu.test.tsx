import './fuseau-paris'
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { monterShellJudiciaire as monterShell, preparerShellJudiciaire } from '../helpers/shell-judiciaire'

/**
 * « Déconnexion » ferme vraiment la session de ce navigateur, puis ouvre la page de connexion syndic (suite C4 du
 * 18/12/2026). Trois chemins : le menu, la palette de commandes et le menu du téléphone. Aucune base locale ni aucune
 * préférence n'est effacée (une base par compte, décision du 16/12/2026). Si la fermeture échoue : un message, et on
 * reste dans le module. Données fictives.
 */

const simul = vi.hoisted(() => ({ signOut: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      signOut: (options: unknown) => simul.signOut(options),
    },
  },
}))

vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return <div data-testid="ecran-registre" />
    },
}))

preparerShellJudiciaire()

const CONNEXION = '/fr/syndic/login/'
/** Navigations demandées (jsdom ne navigue pas), dans l'ordre. */
let navigations: string[] = []
let descripteurLocation: PropertyDescriptor | undefined

beforeEach(() => {
  navigations = []
  simul.signOut.mockReset()
  simul.signOut.mockResolvedValue({ error: null })
  descripteurLocation = Object.getOwnPropertyDescriptor(window, 'location')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      origin: 'https://vitfix.io',
      pathname: '/fr/administrateur-judiciaire/',
      search: '',
      hash: '#tresorerie',
      assign: (destination: string) => navigations.push(`assign ${destination}`),
      replace: (destination: string) => navigations.push(`replace ${destination}`),
      reload: () => navigations.push('reload'),
    },
  })
})

afterEach(() => {
  if (descripteurLocation) Object.defineProperty(window, 'location', descripteurLocation)
  vi.restoreAllMocks()
})

const menu = () => document.querySelector('aside.sidebar') as HTMLElement
const entreeDuMenu = () => within(menu()).getByRole('button', { name: 'Déconnexion' })
const rechercheDeLaPalette = () =>
  within(screen.getByRole('dialog', { name: 'Palette de commandes' })).getByRole('textbox', { name: 'Rechercher' })

/** Ouvre la palette (Ctrl+K) et y cherche « déconnexion ». */
function chercherDansLaPalette(): void {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  fireEvent.change(rechercheDeLaPalette(), { target: { value: 'déconnexion' } })
}

/** Les trois chemins vers « Déconnexion ». */
const CHEMINS: [nom: string, demander: () => void][] = [
  ['menu', () => fireEvent.click(entreeDuMenu())],
  [
    'menu du téléphone',
    () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }))
      expect(menu()).toHaveClass('is-open')
      fireEvent.click(entreeDuMenu())
    },
  ],
  [
    'palette, au clic',
    () => {
      chercherDansLaPalette()
      fireEvent.click(screen.getByRole('option', { name: /Déconnexion/ }))
    },
  ],
  [
    'palette, avec Entrée',
    () => {
      chercherDansLaPalette()
      fireEvent.keyDown(rechercheDeLaPalette(), { key: 'Enter' })
    },
  ],
]

describe('« Déconnexion » : la session est fermée, puis la page de connexion s’ouvre', () => {
  it.each(CHEMINS)('%s : session de ce navigateur seulement, puis connexion syndic à la place du module', async (_nom, demander) => {
    await monterShell()
    demander()
    await waitFor(() => expect(navigations).toEqual([`replace ${CONNEXION}`]))
    expect(simul.signOut).toHaveBeenCalledTimes(1)
    expect(simul.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(document.body).not.toHaveTextContent(/démonstration\)|Fin de session/)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('la page de connexion n’est demandée qu’une fois la session fermée', async () => {
    let fermer!: (reponse: { error: null }) => void
    simul.signOut.mockReturnValue(new Promise((resolution) => (fermer = resolution)))
    await monterShell()
    await act(async () => {
      fireEvent.click(entreeDuMenu())
    })
    expect(simul.signOut).toHaveBeenCalledTimes(1)
    expect(navigations).toEqual([])
    await act(async () => fermer({ error: null }))
    expect(navigations).toEqual([`replace ${CONNEXION}`])
  })

  it('un second clic pendant la fermeture ne la demande pas deux fois', async () => {
    let fermer!: (reponse: { error: null }) => void
    simul.signOut.mockReturnValue(new Promise((resolution) => (fermer = resolution)))
    await monterShell()
    await act(async () => {
      fireEvent.click(entreeDuMenu())
      fireEvent.click(entreeDuMenu())
    })
    expect(simul.signOut).toHaveBeenCalledTimes(1)
    await act(async () => fermer({ error: null }))
    expect(navigations).toEqual([`replace ${CONNEXION}`])
  })

  it.each(['dé', 'déc', 'ex', 'conn', 'éco'])('palette, « %s » puis Entrée : la session n’est pas fermée', async (debut) => {
    await monterShell()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    fireEvent.change(rechercheDeLaPalette(), { target: { value: debut } })
    const premier = screen.getAllByRole('option')[0]
    expect(premier).not.toHaveTextContent('Déconnexion')
    await act(async () => {
      fireEvent.keyDown(rechercheDeLaPalette(), { key: 'Enter' })
    })
    expect(simul.signOut).not.toHaveBeenCalled()
    expect(navigations).toEqual([])
  })

  it('aucune base locale ni préférence du module n’est effacée', async () => {
    localStorage.setItem('vitfix.aj.mode.v2', 'demo')
    localStorage.setItem('vitfix.aj.role', 'Comptable')
    await monterShell()
    const bases = await Dexie.getDatabaseNames()
    const copros = await ajDb.coproprietes.count()
    const preferences = JSON.stringify(Object.entries(localStorage))
    expect(bases).toContain(ajDb.name)
    expect(copros).toBeGreaterThan(0)
    await act(async () => {
      fireEvent.click(entreeDuMenu())
    })
    await waitFor(() => expect(navigations).toHaveLength(1))
    expect(await Dexie.getDatabaseNames()).toEqual(bases)
    expect(await ajDb.coproprietes.count()).toBe(copros)
    expect(JSON.stringify(Object.entries(localStorage))).toBe(preferences)
  })
})

describe('fermeture impossible : on ne fait pas croire que la session est fermée', () => {
  it.each([
    ['erreur renvoyée', () => simul.signOut.mockResolvedValue({ error: new Error('détail interne') })],
    ['exception', () => simul.signOut.mockRejectedValue(new Error('détail interne'))],
  ])('%s : message, on reste dans le module', async (_nom, simuler) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    simuler()
    await monterShell()
    await act(async () => {
      fireEvent.click(entreeDuMenu())
    })
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Déconnexion impossible')
    expect(alerte).toHaveTextContent('Votre session est toujours ouverte dans ce navigateur. Vérifiez la connexion au réseau, puis réessayez.')
    expect(alerte).not.toHaveTextContent('détail interne')
    expect(navigations).toEqual([])
    expect(menu()).toBeInTheDocument()
  })

  it('un nouvel essai après l’échec ferme la session', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    simul.signOut.mockResolvedValueOnce({ error: new Error('réseau') })
    await monterShell()
    await act(async () => {
      fireEvent.click(entreeDuMenu())
    })
    expect(navigations).toEqual([])
    await act(async () => {
      fireEvent.click(entreeDuMenu())
    })
    expect(navigations).toEqual([`replace ${CONNEXION}`])
  })
})

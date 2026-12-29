import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Chargeur de l'application : le compte est vérifié par le serveur (supabase.auth.getUser) AVANT tout chargement de la
 * base locale, à CHAQUE montage (décision du 16/12/2026 du responsable du projet). Échec : message, aucune base ouverte.
 * Compte ou mode changé (navigation interne, autre onglet) : la page est rechargée. Identifiants fictifs.
 */

const COMPTE_A = '00000000-0000-4000-8000-00000000000a'
const COMPTE_B = '00000000-0000-4000-8000-00000000000b'
const CLE_MODE = 'vitfix.aj.mode.v2'

const getUser = vi.fn()
const desabonner = vi.fn()
let surChangementAuth: (evenement: string, session: { user: { id: string } } | null) => void = () => undefined
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: () => getUser(),
      onAuthStateChange: (rappel: typeof surChangementAuth) => {
        surChangementAuth = rappel
        return { data: { subscription: { unsubscribe: desabonner } } }
      },
    },
  },
}))

const rechargerPage = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/recharger', () => ({ rechargerPage: () => rechargerPage() }))

/**
 * Application factice : relève le nom de la base active au moment où son module est chargé. Simulée par vi.doMock dans
 * beforeEach, pour que ce relevé soit refait à chaque test (après vi.resetModules).
 * Un seul vi.doMock de ce chemin par test : Vitest résout en parallèle les vi.doMock en file au prochain import, et le
 * dernier revenu l'emporte (un second vi.doMock posé dans un test perdait parfois contre celui de beforeEach). Un test
 * qui veut un chargement en échec renseigne `erreurAuChargement`.
 */
let nomAuChargement: string | null = null
let erreurAuChargement: Error | null = null
const simulerApplication = () =>
  vi.doMock('@/components/administrateur-judiciaire/AdministrateurJudiciaireApp', async () => {
    if (erreurAuChargement) throw erreurAuChargement
    const { nomBaseActive } = await import('@/lib/administrateur-judiciaire/db/base-active')
    nomAuChargement = nomBaseActive()
    return { default: () => <div data-testid="application" /> }
  })

const compte = (id: string) => ({ data: { user: { id } }, error: null })
const sessionAbsente = { data: { user: null }, error: { name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 } }

async function monter() {
  const { default: ChargeurApplication } = await import('@/components/administrateur-judiciaire/ChargeurApplication')
  let rendu!: ReturnType<typeof render>
  await act(async () => {
    rendu = render(<ChargeurApplication />)
  })
  return rendu
}

const attendre = (controle: () => void) => waitFor(controle, { timeout: 5000 })

beforeEach(() => {
  vi.resetModules()
  getUser.mockReset()
  rechargerPage.mockReset()
  desabonner.mockReset()
  nomAuChargement = null
  erreurAuChargement = null
  simulerApplication()
  localStorage.clear()
})

afterEach(async () => {
  for (const nom of await Dexie.getDatabaseNames()) await Dexie.delete(nom)
})

describe('compte vérifié', () => {
  it('la base du compte et du mode est fixée AVANT le chargement de l’application', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    const { empreinteCompte, baseActive } = await import('@/lib/administrateur-judiciaire/db/base-active')
    const attendu = `vitfix-aj-demo-${await empreinteCompte(COMPTE_A)}`
    expect(nomAuChargement).toBe(attendu)
    expect(baseActive()?.nom).toBe(attendu)
    expect((await import('@/lib/administrateur-judiciaire/db/schema')).ajDb.name).toBe(attendu)
    expect(rechargerPage).not.toHaveBeenCalled()
  })

  it('mode réel : base « reel » du compte', async () => {
    localStorage.setItem(CLE_MODE, 'reel')
    getUser.mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    expect(nomAuChargement).toMatch(/^vitfix-aj-reel-[0-9a-f]{32}$/)
  })

  it('une erreur passagère est retentée une fois avant de démarrer', async () => {
    getUser.mockRejectedValueOnce(new Error('AbortError')).mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    expect(getUser).toHaveBeenCalledTimes(2)
  })
})

describe('compte non vérifié : message, aucune base ouverte', () => {
  const rienOuvert = async () => {
    expect(screen.queryByTestId('application')).toBeNull()
    expect(nomAuChargement).toBeNull()
    expect((await import('@/lib/administrateur-judiciaire/db/base-active')).baseActive()).toBeNull()
    expect(await Dexie.getDatabaseNames()).toEqual([])
  }

  it('session absente : « reconnectez-vous »', async () => {
    getUser.mockResolvedValue(sessionAbsente)
    await monter()
    await attendre(() => expect(screen.getByRole('alert')).toHaveTextContent(/reconnectez-vous/i))
    expect(screen.getByRole('alert')).toHaveTextContent('Aucune base locale n’a été ouverte')
    expect(getUser).toHaveBeenCalledTimes(1)
    await rienOuvert()
  })

  it('erreur répétée (réseau, verrou d’authentification) : « rechargez la page », après un second essai', async () => {
    getUser.mockRejectedValue(new Error('réseau'))
    await monter()
    await attendre(() => expect(screen.getByRole('alert')).toHaveTextContent(/rechargez la page/i))
    expect(screen.getByRole('alert')).not.toHaveTextContent(/reconnectez-vous/i)
    expect(getUser).toHaveBeenCalledTimes(2)
    await rienOuvert()
  })

  it('schéma déjà chargé sous un autre nom : refus de démarrer, l’application n’est pas affichée', async () => {
    await import('@/lib/administrateur-judiciaire/db/schema')
    getUser.mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByRole('alert')).toHaveTextContent(/rattachée à votre compte/i))
    expect(screen.queryByTestId('application')).toBeNull()
    expect(await Dexie.getDatabaseNames()).toEqual([])
  })
})

describe('échec qui ne vient pas de la vérification du compte', () => {
  it('erreur après la vérification (empreinte impossible) : « rechargez la page », sans parler du compte ni du réseau ; seul le nom de l’erreur est journalisé', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const condense = vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(Object.assign(new Error('détail interne'), { name: 'ErreurFictive' }))
    await monter()
    await attendre(() => expect(screen.getByRole('alert')).toHaveTextContent('L’application n’a pas pu être chargée'))
    expect(screen.getByRole('alert')).toHaveTextContent(/rechargez la page/i)
    expect(screen.getByRole('alert')).not.toHaveTextContent(/compte|réseau|détail interne/i)
    expect(journal).toHaveBeenCalledTimes(1)
    expect(journal.mock.calls[0]).toEqual(['VitFix · chargement du module impossible :', 'ErreurFictive'])
    expect(screen.queryByTestId('application')).toBeNull()
    expect(await Dexie.getDatabaseNames()).toEqual([])
    condense.mockRestore()
    journal.mockRestore()
  })

  it('application impossible à charger (morceau de code absent après une mise en ligne) : même message, rien d’autre qu’un nom dans le journal', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    erreurAuChargement = Object.assign(new Error('Loading chunk 12 failed'), { name: 'ChunkLoadError' })
    await monter()
    await attendre(() => expect(screen.getByRole('alert')).toHaveTextContent('L’application n’a pas pu être chargée'))
    expect(screen.getByRole('alert')).not.toHaveTextContent(/compte|réseau/i)
    expect(journal).toHaveBeenCalledTimes(1)
    expect(journal.mock.calls[0]).toHaveLength(2)
    expect(typeof journal.mock.calls[0][1]).toBe('string')
    expect(screen.queryByTestId('application')).toBeNull()
    journal.mockRestore()
  })
})

describe('compte ou mode changé sans rechargement complet', () => {
  it('mode changé par un autre onglet pendant la vérification du compte : rechargement, aucune base fixée, application non chargée', async () => {
    localStorage.setItem(CLE_MODE, 'reel')
    getUser.mockImplementation(async () => {
      localStorage.setItem(CLE_MODE, 'demo')
      return compte(COMPTE_A)
    })
    await monter()
    await attendre(() => expect(rechargerPage).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('application')).toBeNull()
    expect(nomAuChargement).toBeNull()
    expect((await import('@/lib/administrateur-judiciaire/db/base-active')).baseActive()).toBeNull()
    expect(await Dexie.getDatabaseNames()).toEqual([])
  })

  it('nouveau montage (navigation interne) sous un autre compte : la page est rechargée, l’application n’est pas affichée', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    const premier = await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    premier.unmount()
    expect(desabonner).toHaveBeenCalledTimes(1)
    getUser.mockResolvedValue(compte(COMPTE_B))
    await monter()
    await attendre(() => expect(rechargerPage).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('application')).toBeNull()
    const { empreinteCompte, baseActive } = await import('@/lib/administrateur-judiciaire/db/base-active')
    expect(baseActive()?.empreinte).toBe(await empreinteCompte(COMPTE_A))
  })

  it('nouveau montage sous le même compte : pas de rechargement, le compte est revérifié', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    const premier = await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    premier.unmount()
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    expect(getUser).toHaveBeenCalledTimes(2)
    expect(rechargerPage).not.toHaveBeenCalled()
  })

  it('autre onglet : déconnexion ou connexion sous un autre compte → rechargement ; jeton renouvelé du même compte → rien', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    surChangementAuth('TOKEN_REFRESHED', { user: { id: COMPTE_A } })
    surChangementAuth('INITIAL_SESSION', { user: { id: COMPTE_A } })
    expect(rechargerPage).not.toHaveBeenCalled()
    surChangementAuth('SIGNED_IN', { user: { id: COMPTE_B } })
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    surChangementAuth('SIGNED_OUT', null)
    expect(rechargerPage).toHaveBeenCalledTimes(2)
  })

  it('déconnexion (ici ou dans un autre onglet) : le contenu du module est retiré de la page avant le rechargement', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    await act(async () => surChangementAuth('SIGNED_OUT', null))
    expect(screen.queryByTestId('application')).toBeNull()
    expect(rechargerPage).toHaveBeenCalledTimes(1)
  })

  it('bouton retour vers une page gardée entière par le navigateur : contenu retiré et page rechargée ; affichage ordinaire → rien', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    const { unmount } = await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    const afficher = (persisted: boolean) => act(async () => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })))
    await afficher(false)
    expect(screen.getByTestId('application')).toBeInTheDocument()
    expect(rechargerPage).not.toHaveBeenCalled()
    await afficher(true)
    expect(screen.queryByTestId('application')).toBeNull()
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    unmount()
    await afficher(true)
    expect(rechargerPage).toHaveBeenCalledTimes(1)
  })

  it('autre onglet : mode changé (événement storage) → rechargement ; autre clé → rien', async () => {
    getUser.mockResolvedValue(compte(COMPTE_A))
    await monter()
    await attendre(() => expect(screen.getByTestId('application')).toBeInTheDocument())
    window.dispatchEvent(new StorageEvent('storage', { key: 'vitfix.aj.favorites', newValue: '[]' }))
    expect(rechargerPage).not.toHaveBeenCalled()
    localStorage.setItem(CLE_MODE, 'reel')
    window.dispatchEvent(new StorageEvent('storage', { key: CLE_MODE, newValue: 'reel' }))
    expect(rechargerPage).toHaveBeenCalledTimes(1)
  })
})

import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

/**
 * Point ct-09 de la page de validation de la PR 834 (accord du 26/11/2026) : les cartes « Droits sur les lots » de
 * l'avis d'appel écrivaient « Lot Lot 4 » quand le numéro du lot contient déjà « Lot » (numéros saisis ou importés
 * « Lot 4 »). Le numéro est affiché tel quel dans ce cas ; un numéro simple (« 6 ») reste précédé de « Lot ». Données
 * fictives. Les modules sont rechargés en données réelles (le mode est lu au chargement, comme appels-de-fonds-ecran-reel).
 */

const CLE_STOCKAGE_MODE = 'vitfix.aj.mode.v2'
const SUIVI = { createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z', createdBy: null, updatedBy: null }

type Push = (options: { kind?: string; title?: ReactNode; desc?: ReactNode }) => number | undefined

/** Modules rechargés après la pose du mode « réel » (le mode est lu au chargement des modules). */
async function chargerModules() {
  vi.resetModules()
  const [ecran, toast, donnees, selection, schema, reset, mode] = await Promise.all([
    import('@/components/administrateur-judiciaire/modules/finances/AppelsDeFondsModule'),
    import('@/components/administrateur-judiciaire/ui/toast'),
    import('@/lib/administrateur-judiciaire/db/donnees-store'),
    import('@/lib/administrateur-judiciaire/selection'),
    import('@/lib/administrateur-judiciaire/db/schema'),
    import('@/lib/administrateur-judiciaire/db/reset'),
    import('@/lib/administrateur-judiciaire/mode'),
  ])
  expect(mode.MODE_ACTIF).toBe('reel')
  return {
    AppelsDeFondsModule: ecran.AppelsDeFondsModule as ComponentType,
    ToastContext: toast.ToastContext,
    useDonneesStore: donnees.useDonneesStore,
    useSelectionDossier: selection.useSelectionDossier,
    ajDb: schema.ajDb,
    viderBaseLocale: reset.viderBaseLocale as () => Promise<void>,
  }
}

let modules: Awaited<ReturnType<typeof chargerModules>>

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 10, 0, 0))
  localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
  modules = await chargerModules()
}, 60_000)

afterAll(() => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  vi.useRealTimers()
})

afterEach(() => cleanup())

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

async function rendreAvecLots(numeros: readonly string[]) {
  const { AppelsDeFondsModule, ToastContext, useDonneesStore, useSelectionDossier, ajDb, viderBaseLocale } = modules
  await viderBaseLocale()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], lots: [], coproprietaires: [] })
  await useDonneesStore.getState().loadAll()
  const copro = await useDonneesStore.getState().createCopropriete({ nom: 'Résidence Exemple', adresse: '1 rue de l’Exemple, 75000 Paris', nbLots: numeros.length, rg: '26/00001', fondement: 'L. 1965 art. 29-1' })
  await ajDb.lots.bulkAdd(numeros.map((numero, i) => ({ id: `L${i + 1}`, coproprieteId: copro.id, numero, tantiemes: { numerateur: 100, denominateur: 1000 }, ...SUIVI })))
  useSelectionDossier.setState({ code: copro.code, coproprietaireId: null })
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn<Push>(() => undefined), dismiss: vi.fn() }}>
        <AppelsDeFondsModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
  const panneau = screen.getByRole('heading', { level: 3, name: 'Avis d’appel par copropriétaire' }).closest('.panel') as HTMLElement
  return within(panneau)
}

/** Libellés en gras des cartes, dans l'ordre d'affichage. */
const libellesDesCartes = (avis: ReturnType<typeof within>) => {
  const titre = avis.getByRole('heading', { level: 4, name: /^Droits sur les lots au/ })
  const grille = titre.nextElementSibling as HTMLElement
  return Array.from(grille.children).map((carte) => carte.querySelector('b')?.textContent)
}

describe('cartes « Droits sur les lots » : libellé du lot (ct-09)', () => {
  it('numéro simple : « Lot 6 » ; numéro qui contient déjà « Lot » : écrit une seule fois', async () => {
    const avis = await rendreAvecLots(['6', 'Lot 4', 'lot 5'])
    expect(libellesDesCartes(avis)).toEqual(['Lot 6', 'Lot 4', 'lot 5'])
  })

  it('un numéro qui contient « lot » plus loin (« Parking lot 2 ») garde le préfixe', async () => {
    const avis = await rendreAvecLots(['Parking lot 2', 'Lotissement A'])
    expect(libellesDesCartes(avis)).toEqual(['Lot Lotissement A', 'Lot Parking lot 2'])
  })
})

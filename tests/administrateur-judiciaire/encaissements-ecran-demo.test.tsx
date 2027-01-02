import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EncaissementsModule } from '@/components/administrateur-judiciaire/modules/finances/EncaissementsModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { CLE_STOCKAGE_MODE, MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'

/**
 * Écran « Encaissements » EN DÉMONSTRATION (décision du 17/12/2026 du responsable du projet, point 3) : comme l'écran
 * « Appels de fonds », un écran expliqué où rien ne s'écrit. Ici il ne lit pas non plus la base locale.
 */

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
})

afterEach(() => cleanup())

describe('Encaissements — démonstration', () => {
  it('écran expliqué : en-tête, alerte « rien n’est enregistré », aucune saisie, rien n’est écrit', async () => {
    expect(MODE_ACTIF).toBe('demo')
    const push = vi.fn<ToastApi['push']>(() => undefined)
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
          <EncaissementsModule />
        </ToastContext.Provider>,
      )
    })
    await patienter()
    expect(screen.getByText('Comptabilité & finances').className).toBe('eyebrow')
    expect(screen.getByRole('heading', { level: 1, name: 'Encaissements' })).toBeTruthy()
    const alerte = screen.getByText('Démonstration : rien n’est enregistré').closest('.alert') as HTMLElement
    expect(alerte.className.trim()).toBe('alert')
    expect(alerte.querySelector('p')?.textContent).toBe(
      'En démonstration, cet écran ne lit ni n’écrit la base locale. En mode « Données réelles », il saisit les paiements des copropriétaires, les rejets de la banque et les annulations pour erreur de saisie, avec un aperçu avant chaque écriture.',
    )
    expect(screen.queryByRole('button', { name: /Saisir un encaissement/ })).toBeNull()
    expect(screen.queryAllByRole('button')).toEqual([])
    expect(push).not.toHaveBeenCalled()
    for (const table of [ajDb.encaissements, ajDb.traitements, ajDb.exercices, ajDb.activityLog]) expect(await table.count(), table.name).toBe(0)
  })
})

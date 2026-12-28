import { act, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'

/**
 * Aides communes aux tests du mandat non reconnu (réponses du référent métier du 14/12/2026, #918 · d4, et du 18/12/2026,
 * #1021 · c3) : montage d'un écran avec ses messages espionnés, et fondement donné au mandat de démonstration de Villa
 * Montaigne. Données fictives de la démonstration.
 */

/** Messages poussés par l'écran monté (un espion par fichier de test). */
export const push = vi.fn()

export async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(<ToastContext.Provider value={{ push, dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
}

/** Le mandat de démonstration de Villa Montaigne (C4) reçoit le fondement donné ; le store relit la base. */
export async function fonderVillaMontaigne(fondement: string): Promise<void> {
  const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === 'C4')
  if (!mandat) throw new Error('Mandat de démonstration de Villa Montaigne introuvable.')
  await repoMandats.update(mandat.id, { fondement })
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

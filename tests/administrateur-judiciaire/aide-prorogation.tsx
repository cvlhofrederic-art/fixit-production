import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/** Aides communes aux tests de la prorogation (saisie de la demande, requête au greffe) : base de démonstration neuve et montage des écrans. */

export const etat = () => useDonneesStore.getState()

const selectionVide = () => useSelectionDossier.setState({ code: null, coproprietaireId: null })

async function reinitialiser(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  selectionVide()
}

/** Enregistre, pour le fichier de test appelant, la base de démonstration neuve avant chaque test et le nettoyage après. */
export function utiliserBaseDemoNeuve(): void {
  beforeEach(reinitialiser)
  afterEach(() => {
    cleanup()
    selectionVide()
  })
}

export const mandatDe = async (coproprieteId: string): Promise<Mandat> => {
  const mandat = (await ajDb.mandats.toArray()).find((m) => m.coproprieteId === coproprieteId)
  if (!mandat) throw new Error(`mandat de ${coproprieteId} introuvable`)
  return mandat
}

/** Monte l'écran dans un contexte de notifications neutre et attend l'affichage de la première copropriété. */
export async function monterEcranMissions(element: ReactElement): Promise<void> {
  await act(async () => {
    render(<ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
  await waitFor(() => expect(screen.getAllByText('Villa Montaigne').length).toBeGreaterThan(0))
}

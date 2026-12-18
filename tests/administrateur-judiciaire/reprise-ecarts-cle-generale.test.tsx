import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RepriseJudiciaireModule } from '@/components/administrateur-judiciaire/modules/pilotage/RepriseJudiciaireModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import * as lotsDb from '@/lib/administrateur-judiciaire/db/lots'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { phraseEcartsApresImport } from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Reprise judiciaire, import de la liste des copropriétaires (décision du 18/12/2026) : l'import corrige la quote-part des
 * lots, jamais une clé de répartition. Après un import réussi, les écarts entre la quote-part des lots et la clé 001 sont
 * signalés par un second message ; sans clé 001 ou sans écart, rien de plus ; une lecture impossible est signalée.
 */

const SUIVI = { createdAt: '2026-12-02T09:00:00.000Z', updatedAt: '2026-12-02T09:00:00.000Z', createdBy: null, updatedBy: null }
const COPRO = 'C4'

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function rendre() {
  const push = vi.fn<ToastApi['push']>(() => undefined)
  render(
    <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
      <RepriseJudiciaireModule />
    </ToastContext.Provider>,
  )
  return push
}
const toasts = (push: ReturnType<typeof rendre>) => push.mock.calls.map(([options]) => options)

async function importerLExemple(push: ReturnType<typeof rendre>, attendus: number): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Exemple' }))
  fireEvent.click(screen.getByRole('button', { name: /Analyser/ }))
  fireEvent.click(screen.getByRole('button', { name: /Importer 3 copropriétaires/ }))
  await waitFor(() => expect(push).toHaveBeenCalledTimes(attendus))
}

/** Clé 001 du syndicat : les quotes-parts de ses lots, sauf le premier lot (un tantième de plus). */
async function poserCleGenerale(decalage: number): Promise<void> {
  const lots = await ajDb.lots.where('coproprieteId').equals(COPRO).toArray()
  const lignes = lots.map((lot, index) => ({ lotId: lot.id, tantiemes: lot.tantiemes.numerateur + (index === 0 ? decalage : 0) }))
  await ajDb.clesRepartition.add({
    id: 'K-001',
    coproprieteId: COPRO,
    code: '001',
    libelle: 'Charges communes générales',
    lots: lignes,
    totalTantiemes: lignes.reduce((somme, l) => somme + l.tantiemes, 0),
    ...SUIVI,
  })
}

describe('phraseEcartsApresImport', () => {
  it('singulier et pluriel', () => {
    expect(phraseEcartsApresImport(1)).toBe('1 lot dont la quote-part diffère de la clé 001 : la clé n’a pas été modifiée. À voir dans « Lots & copropriétaires ».')
    expect(phraseEcartsApresImport(3)).toBe('3 lots dont la quote-part diffère de la clé 001 : la clé n’a pas été modifiée. À voir dans « Lots & copropriétaires ».')
  })
})

describe('Reprise judiciaire — écarts avec la clé 001 après l’import de la liste', () => {
  it('sans clé 001 : le seul message de l’import', async () => {
    const push = rendre()
    await importerLExemple(push, 1)
    await new Promise((resoudre) => setTimeout(resoudre, 200))
    expect(toasts(push)).toEqual([{ kind: 'success', title: 'Liste importée', desc: '3 copropriétaires créés, 0 mis à jour.' }])
  })

  it('clé 001 en écart avec un lot : second message, la clé n’est pas modifiée', async () => {
    const push = rendre()
    await importerLExemple(push, 1)
    await poserCleGenerale(1)
    const avant = await ajDb.clesRepartition.get('K-001')
    await importerLExemple(push, 3)
    expect(toasts(push)[1]).toMatchObject({ kind: 'success', title: 'Liste importée' })
    expect(toasts(push)[2]).toEqual({ kind: 'warn', title: 'Écart avec la clé 001', desc: phraseEcartsApresImport(1) })
    expect(await ajDb.clesRepartition.get('K-001')).toEqual(avant)
  })

  it('clé 001 sans écart : rien de plus', async () => {
    const push = rendre()
    await importerLExemple(push, 1)
    await poserCleGenerale(0)
    await importerLExemple(push, 2)
    await new Promise((resoudre) => setTimeout(resoudre, 200))
    expect(toasts(push)).toHaveLength(2)
  })

  it('lecture des écarts impossible : signalée, l’import reste confirmé', async () => {
    vi.spyOn(lotsDb, 'lireEcartsCleGenerale').mockRejectedValue(new Error('Base locale indisponible.'))
    const push = rendre()
    await importerLExemple(push, 2)
    expect(toasts(push)[0]).toMatchObject({ kind: 'success', title: 'Liste importée' })
    expect(toasts(push)[1]).toEqual({ kind: 'warn', title: 'Écarts avec la clé 001 non vérifiés', desc: 'Base locale indisponible.' })
  })
})

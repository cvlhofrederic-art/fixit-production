import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type ChampsSuivi, type Copropriete } from '@/lib/administrateur-judiciaire/db/schema'
import { useEncaissements } from '@/lib/administrateur-judiciaire/db/use-encaissements'

/**
 * Hook de lecture de l'écran des encaissements, à brancher (db/use-encaissements.ts, sur le modèle de
 * use-appels-de-fonds.ts) : lecture au montage, relecture sur demande, rien de l'ancien syndicat pendant un changement,
 * échec remonté par `erreur` et signalé une fois. Données fictives.
 */

const SUIVI: ChampsSuivi = { createdAt: '2026-11-20T09:00:00.000Z', updatedAt: '2026-11-20T09:00:00.000Z', createdBy: null, updatedBy: null }

const COPRO: Copropriete = { id: 'C1', code: 'ACAC', nom: 'Résidence ACAC (fictive)', adresse: '1 rue de l’Exemple, 75000 Paris', nbLots: 0, budget: 0, depense: 0, impayes: 0, fondsTravaux: 0, ...SUIVI }

beforeEach(async () => {
  await viderBaseLocale()
  await ajDb.coproprietes.add(COPRO)
})

describe('useEncaissements', () => {
  it('lit le syndicat, relit sur demande, et ne garde rien sans syndicat', async () => {
    const signaler = vi.fn<(message: string) => void>()
    const { result, rerender } = renderHook(({ copro }: { copro: string | null }) => useEncaissements(copro, null, signaler), { initialProps: { copro: 'C1' as string | null } })
    expect(result.current.chargement).toBe(true)
    await waitFor(() => expect(result.current.chargement).toBe(false))
    expect(result.current.erreur).toBeNull()
    expect(result.current.donnees?.banques).toEqual([])
    await ajDb.banques.add({ id: 'b1', coproprieteId: 'C1', nature: 'courant', libelle: 'Compte courant (fictif)', ...SUIVI })
    act(() => result.current.relire())
    await waitFor(() => expect(result.current.donnees?.banques.map((b) => b.id)).toEqual(['b1']))
    rerender({ copro: null })
    await waitFor(() => expect(result.current.chargement).toBe(false))
    expect(result.current.donnees).toBeNull()
    expect(signaler).not.toHaveBeenCalled()
  })

  it('syndicat introuvable : l’erreur est rendue et signalée une fois', async () => {
    const signaler = vi.fn<(message: string) => void>()
    const { result } = renderHook(() => useEncaissements('C-inconnue', null, signaler))
    await waitFor(() => expect(result.current.erreur).toMatch(/Copropriété introuvable/))
    expect(result.current.donnees).toBeNull()
    expect(signaler).toHaveBeenCalledTimes(1)
  })
})

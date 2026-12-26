/** Envois de l'outillage, communs à l'écran actuel et au design final : jamais deux à la fois, et la liste relue quand il le faut. */
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useActionsOutillage, type ResultatOutillage } from '@/hooks/dashboard/useOutillage'
import { DEPOT } from '@/lib/btp/outillage-emplacements'

const monter = (resultat: ResultatOutillage) => {
  const envoyer = vi.fn(async () => resultat)
  const recharger = vi.fn(async () => {})
  return { envoyer, recharger, actions: renderHook(() => useActionsOutillage({ envoyer, recharger })).result }
}
const refus = (code: string): ResultatOutillage => ({ ok: false, code, status: 409 })

describe('envois de l’outillage', () => {
  it('deux demandes au même instant : une seule part, puis les suivantes passent', async () => {
    const { envoyer, actions } = monter({ ok: true, reponse: {} })
    const rendus = await act(() => Promise.all([actions.current.retirer('a'), actions.current.deplacer(['b'], DEPOT)]))
    expect(rendus).toEqual([{ ok: true, reponse: {} }, null])
    expect(envoyer).toHaveBeenCalledTimes(1)
    await act(async () => { await actions.current.retirer('b') })
    expect(envoyer).toHaveBeenCalledTimes(2)
    expect(actions.current.envoi).toBe(false)
  })

  it.each([
    ['une réussite', { ok: true, reponse: {} } as ResultatOutillage, 1], ['une liste périmée', refus('liste_changee'), 1],
    ['un chantier retiré', refus('chantier_non_affecte'), 1], ['un autre refus', refus('reseau'), 0],
  ])('la liste est relue ou non après %s', async (_, resultat, relectures) => {
    const { recharger, actions } = monter(resultat)
    await act(async () => { await actions.current.valider('chantier', [], 'x') })
    expect(recharger).toHaveBeenCalledTimes(relectures)
  })
})

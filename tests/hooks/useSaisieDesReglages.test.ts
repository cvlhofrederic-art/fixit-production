import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reglageSaisi, useSaisieDesReglages } from '@/hooks/dashboard/useSaisieDesReglages'

beforeEach(() => { vi.useFakeTimers() })
/** Un envoi laissé sans réponse retiendrait ceux de l'essai suivant, comme il retient l'écran rouvert. */
const reponses: ((ok: boolean) => void)[] = []
afterEach(async () => {
  while (reponses.length > 0) { reponses.shift()?.(true); await vi.advanceTimersByTimeAsync(5) }
  vi.useRealTimers()
})

/** Un serveur qui répond quand l'essai le décide. */
function monter() {
  const enregistrer = vi.fn((_changements: object) => new Promise<boolean>((suite) => { reponses.push(suite) }))
  const vue = renderHook(() => useSaisieDesReglages({ reglages: { objectif_marge_pct: 25 }, enregistrer }))
  const repondre = async (ok = true) => { await act(async () => { reponses.shift()?.(ok); await vi.advanceTimersByTimeAsync(5) }) }
  return { ...vue, enregistrer, repondre, saisie: () => vue.result.current }
}

describe('saisie des réglages', () => {
  it('nombre accepté, vidé, refusé', () => {
    expect([reglageSaisi('taux_is', '15.5'), reglageSaisi('taux_is', ' '), reglageSaisi('taux_is', '101'), reglageSaisi('salaire_patron_mensuel', '-1'), reglageSaisi('salaire_patron_mensuel', '2500')])
      .toEqual([15.5, null, undefined, undefined, 2500])
  })

  it('une écriture après la pause, pas une par touche', async () => {
    const { saisie, enregistrer, repondre } = monter()
    for (const texte of ['3', '30']) act(() => saisie().saisir('objectif_marge_pct', texte))
    await act(async () => { await vi.advanceTimersByTimeAsync(800) })
    expect(enregistrer).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(enregistrer.mock.calls).toEqual([[{ objectif_marge_pct: 30 }]])
    expect(saisie().texteDe('objectif_marge_pct')).toBe('30')
    await repondre()
    expect(saisie().texteDe('objectif_marge_pct')).toBe('25')
  })

  it('un seul envoi à la fois : la suite attend la réponse', async () => {
    const { saisie, enregistrer, repondre } = monter()
    act(() => saisie().choisir({ regime_tva: 'franchise' }))
    act(() => saisie().choisir({ salaire_patron_type: 'brut' }))
    expect(enregistrer).toHaveBeenCalledTimes(1)
    await repondre()
    expect(enregistrer.mock.calls.map(([changements]) => changements)).toEqual([{ regime_tva: 'franchise' }, { salaire_patron_type: 'brut' }])
  })

  it('un nombre à moitié tapé pendant un envoi attend sa pause', async () => {
    const { saisie, enregistrer, repondre } = monter()
    act(() => saisie().choisir({ regime_tva: 'franchise' }))
    act(() => saisie().saisir('objectif_marge_pct', '3'))
    await repondre()
    expect(enregistrer).toHaveBeenCalledTimes(1)
    act(() => saisie().saisir('objectif_marge_pct', '30'))
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(enregistrer.mock.calls.map(([changements]) => changements)).toEqual([{ regime_tva: 'franchise' }, { objectif_marge_pct: 30 }])
  })

  it('un refus garde la saisie, et elle repart à la prochaine sortie du champ', async () => {
    const { saisie, enregistrer, repondre } = monter()
    act(() => saisie().saisir('taux_is', '15'))
    act(() => saisie().quitter('taux_is'))
    await repondre(false)
    expect([saisie().refuse('taux_is'), saisie().texteDe('taux_is')]).toEqual([true, '15'])
    act(() => saisie().quitter('taux_is'))
    expect(enregistrer).toHaveBeenCalledTimes(2)
    await repondre()
    expect(saisie().refuse('taux_is')).toBe(false)
  })

  it('une saisie refusée ici ne part jamais', async () => {
    const { saisie, enregistrer } = monter()
    act(() => saisie().saisir('taux_is', '140'))
    act(() => saisie().quitter('taux_is'))
    act(() => saisie().saisir('salaire_patron_mensuel', '', true))
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect([saisie().refuse('taux_is'), saisie().refuse('salaire_patron_mensuel')]).toEqual([true, true])
    expect(enregistrer).not.toHaveBeenCalled()
  })

  it('une saisie refusée ne retient pas celle d’un autre champ', async () => {
    const { saisie, enregistrer } = monter()
    act(() => saisie().saisir('amortissements_mensuels', '80'))
    act(() => saisie().saisir('taux_is', '140'))
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(enregistrer.mock.calls).toEqual([[{ amortissements_mensuels: 80 }]])
  })

  it('l’écran se ferme avant la pause : la saisie part quand même', () => {
    const { saisie, enregistrer, unmount } = monter()
    act(() => saisie().saisir('amortissements_mensuels', '80'))
    unmount()
    expect(enregistrer.mock.calls).toEqual([[{ amortissements_mensuels: 80 }]])
  })

  it('une saisie refusée pendant l’envoi de la précédente le reste une fois la réponse arrivée', async () => {
    const { saisie, enregistrer, repondre } = monter()
    act(() => saisie().saisir('amortissements_mensuels', '80'))
    act(() => saisie().quitter('amortissements_mensuels'))
    act(() => saisie().saisir('amortissements_mensuels', '-5'))
    await repondre()
    expect([saisie().refuse('amortissements_mensuels'), saisie().texteDe('amortissements_mensuels')]).toEqual([true, '-5'])
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(enregistrer.mock.calls).toEqual([[{ amortissements_mensuels: 80 }]])
  })

  it('zéro est un réglage, pas un champ vide', async () => {
    const { saisie, enregistrer, repondre } = monter()
    act(() => saisie().saisir('objectif_marge_pct', '0'))
    act(() => saisie().quitter('objectif_marge_pct'))
    await repondre()
    act(() => saisie().saisir('objectif_marge_pct', ''))
    act(() => saisie().quitter('objectif_marge_pct'))
    expect(enregistrer.mock.calls).toEqual([[{ objectif_marge_pct: 0 }], [{ objectif_marge_pct: null }]])
  })
})

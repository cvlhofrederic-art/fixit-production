/** Demandes de prix, partagées par l'écran actuel et le design final : verrous d'envoi, lectures qui se croisent, échecs. */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) } } }))

import { useDemandesDePrix } from '@/hooks/dashboard/useDemandesDePrix'
import { simulerLaRoute, uneDemande, uneOffre } from '../helpers/demandes-de-prix'

let route: ReturnType<typeof simulerLaRoute>
const DEMANDE = uneDemande(1, { status: 'answered', offers: [uneOffre(1, { total_price: 10 }), uneOffre(2, { total_price: 20 })] })
const monter = async () => {
  const vue = renderHook(() => useDemandesDePrix({ pays: 'FR' }))
  await act(async () => {})
  return vue.result
}
const titres = (demandes: { title: string }[]) => demandes.map(({ title }) => title)

beforeEach(() => {
  route = simulerLaRoute()
  route.repondre = () => ({ corps: { rfqs: [DEMANDE] } })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('verrous', () => {
  it('deux envois demandés au même instant : un seul part, le second le sait', async () => {
    const hook = await monter()
    const reussi = vi.fn()
    let retours: unknown[] = []
    await act(async () => { retours = await Promise.all([hook.current.envoyer(reussi), hook.current.envoyer(reussi)]) })
    expect(retours).toEqual([null, 'en cours'])
    expect(route.de('POST')).toHaveLength(1)
    expect(reussi).toHaveBeenCalledTimes(1)
  })

  it('deux décisions au même instant : une seule part ; ensuite, le verrou est levé', async () => {
    const hook = await monter()
    let retours: unknown[] = []
    await act(async () => { retours = await Promise.all([hook.current.decider('offre-1', 'accepted', vi.fn()), hook.current.decider('offre-2', 'accepted', vi.fn())]) })
    expect(retours).toEqual([null, 'en cours'])
    await act(async () => { await hook.current.decider('offre-2', 'rejected', vi.fn()) })
    expect(route.de('PATCH').map(({ corps }) => corps)).toEqual([{ offer_id: 'offre-1', status: 'accepted' }, { offer_id: 'offre-2', status: 'rejected' }])
  })
})

describe('lectures', () => {
  it('deux lectures qui se croisent : la réponse en retard de la première est ignorée', async () => {
    const hook = await monter()
    const reponses: ((titre: string) => void)[] = []
    route.repondre = () => new Promise((fini) => { reponses.push((titre) => fini({ corps: { rfqs: [uneDemande(1, { title: titre })] } })) })
    await act(async () => { void hook.current.relire(); void hook.current.relire() })
    await act(async () => { reponses[1]('récente') })
    await act(async () => { reponses[0]('ancienne') })
    expect(titres(hook.current.demandes)).toEqual(['récente'])
    expect(hook.current.enLecture).toBe(false)
  })

  it('la première des deux répond d\'abord : la lecture continue jusqu\'à la seconde', async () => {
    const hook = await monter()
    const reponses: (() => void)[] = []
    route.repondre = () => new Promise((fini) => { reponses.push(() => fini({ corps: { rfqs: [] } })) })
    await act(async () => { void hook.current.relire(); void hook.current.relire() })
    await act(async () => { reponses[0]() })
    expect(hook.current.enLecture).toBe(true)
    await act(async () => { reponses[1]() })
    expect(hook.current.enLecture).toBe(false)
  })

  it('relecture en échec : les demandes déjà lues restent, l\'échec se dit, et la suivante l\'efface', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const hook = await monter()
    route.repondre = () => { throw new TypeError('coupé') }
    await act(async () => { await hook.current.relire() })
    expect([titres(hook.current.demandes), hook.current.lue, hook.current.echecDeLecture]).toEqual([['Demande 1'], true, { statut: 0 }])
    route.repondre = () => ({ corps: { rfqs: [] } })
    await act(async () => { await hook.current.relire() })
    expect([hook.current.demandes, hook.current.echecDeLecture]).toEqual([[], null])
  })
})

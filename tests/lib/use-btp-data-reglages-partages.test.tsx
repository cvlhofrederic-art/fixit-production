// tests/lib/use-btp-data-reglages-partages.test.tsx — relecture du 26/12/2026 : les réglages lus par plusieurs écrans.
// Un enregistrement fini après la fermeture de son écran arrive aux écrans ouverts, refus compris ; un envoi qui attendait
// part des derniers réglages connus, et non de ceux du dernier rendu de l'écran fermé.

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })) } },
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() } }))

const LIGNE = { depot_rayon_m: 100, cout_horaire_ouvrier: 22, objectif_marge_pct: 30, regime_tva: 'reel_normal', statut_juridique: 'sarl' }
let repondre: ((statut: number) => void)[]

beforeEach(() => {
  vi.resetModules()
  repondre = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation((_url, options) => (options?.method === 'POST'
    ? new Promise((suite) => { repondre.push((status) => suite(new Response(JSON.stringify(status === 200 ? { success: true } : { error: 'refus' }), { status }))) })
    : Promise.resolve(new Response(JSON.stringify({ settings: LIGNE }), { status: 200 }))))
})
afterEach(() => { vi.restoreAllMocks() })

/** Un écran ouvert sur les réglages, une fois lus. */
async function ouvrir() {
  const { useBTPSettings } = await import('@/lib/hooks/use-btp-data')
  const ecran = renderHook(() => useBTPSettings())
  await waitFor(() => expect(ecran.result.current.loading).toBe(false))
  return ecran
}
const reponse = async (statut: number) => {
  await waitFor(() => expect(repondre.length).toBeGreaterThan(0))
  await act(async () => { repondre.shift()?.(statut); await new Promise((suite) => { setTimeout(suite, 10) }) })
}

describe('réglages lus par plusieurs écrans', () => {
  it('un enregistrement arrive à l’autre écran ouvert ; refusé, il lui rend la valeur d’avant', async () => {
    const [profil, equipes] = [await ouvrir(), await ouvrir()]
    act(() => { void profil.result.current.save({ objectif_marge_pct: 25 }) })
    expect(equipes.result.current.settings.objectif_marge_pct).toBe(25)
    profil.unmount()
    await reponse(403)
    expect(equipes.result.current.settings.objectif_marge_pct).toBe(30)
  })

  it('deux envois de suite d’un écran fermé : le refus du second garde le premier', async () => {
    const profil = await ouvrir()
    const { save } = profil.result.current
    act(() => { void save({ objectif_marge_pct: 25 }) })
    profil.unmount()
    await reponse(200)
    void save({ cout_horaire_ouvrier: 28 })
    await reponse(403)
    const { settings } = (await ouvrir()).result.current
    expect([settings.objectif_marge_pct, settings.cout_horaire_ouvrier]).toEqual([25, 22])
  })
})

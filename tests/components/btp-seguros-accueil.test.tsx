// tests/components/btp-seguros-accueil.test.tsx — lecture des assurances pour l'alerte du Painel BTP (05/12/2026,
// components/dashboard/btp/seguros/useSegurosAccueil.ts) : rien sans le compte BTP (règle n° 1), 403 sans bruit, autre
// échec signalé en console, table absente ou réponse mal formée ignorées, réponse d'une lecture abandonnée ignorée.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))

import { useSegurosAccueil } from '@/components/dashboard/btp/seguros/useSegurosAccueil'

const CONTEXTE = {
  disponible: true, gestion: true, aujourdhui: '2026-12-05', viaturas: [],
  seguros: [{ id: 's1', categorie: 'societe', echeance: '2026-12-10', assureur: 'Allianz' }],
}

let reponse: () => Promise<Response>
const lectures: Array<{ url: string; init?: RequestInit }> = []
const avertissement = vi.spyOn(console, 'warn').mockImplementation(() => {})

const attendre = () => act(async () => { await new Promise(resoudre => setTimeout(resoudre, 10)) })

beforeEach(() => {
  lectures.length = 0
  avertissement.mockClear()
  reponse = async () => Response.json(CONTEXTE)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    lectures.push({ url, init })
    return reponse()
  }))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('useSegurosAccueil', () => {
  it('compte qui n’est pas BTP : aucune lecture', async () => {
    const { result } = renderHook(() => useSegurosAccueil(false))
    await attendre()
    expect(lectures).toHaveLength(0)
    expect(result.current).toBeNull()
  })

  it('compte BTP : une lecture authentifiée de /api/btp/seguros, avec le fuseau du téléphone', async () => {
    const { result } = renderHook(() => useSegurosAccueil(true))
    await attendre()
    expect(lectures).toHaveLength(1)
    expect(lectures[0].url).toMatch(/^\/api\/btp\/seguros\?fuseau=/)
    expect(lectures[0].init?.headers).toEqual({ Authorization: 'Bearer tok' })
    expect(result.current).toEqual(CONTEXTE)
  })

  it('403 (pas de module) : rien, et rien en console', async () => {
    reponse = async () => Response.json({ error: 'acces_refuse' }, { status: 403 })
    const { result } = renderHook(() => useSegurosAccueil(true))
    await attendre()
    expect(result.current).toBeNull()
    expect(avertissement).not.toHaveBeenCalled()
  })

  it('autre échec, ou réseau absent : rien, signalé en console', async () => {
    reponse = async () => new Response('', { status: 500 })
    const premier = renderHook(() => useSegurosAccueil(true))
    await attendre()
    expect(premier.result.current).toBeNull()
    expect(avertissement).toHaveBeenCalledTimes(1)

    reponse = async () => { throw new TypeError('Failed to fetch') }
    const second = renderHook(() => useSegurosAccueil(true))
    await attendre()
    expect(second.result.current).toBeNull()
    expect(avertissement).toHaveBeenCalledTimes(2)
  })

  it('table absente (disponible: false) ou réponse mal formée : rien', async () => {
    reponse = async () => Response.json({ ...CONTEXTE, disponible: false })
    const absente = renderHook(() => useSegurosAccueil(true))
    await attendre()
    expect(absente.result.current).toBeNull()

    reponse = async () => Response.json({ ...CONTEXTE, seguros: 'x' })
    const malFormee = renderHook(() => useSegurosAccueil(true))
    await attendre()
    expect(malFormee.result.current).toBeNull()
  })

  it('réponse arrivée après l’abandon de la lecture : ignorée', async () => {
    let livrer: (r: Response) => void = () => {}
    reponse = () => new Promise<Response>(resoudre => { livrer = resoudre })
    const { result, rerender } = renderHook(({ actif }) => useSegurosAccueil(actif), { initialProps: { actif: true } })
    await attendre()
    rerender({ actif: false })
    livrer(Response.json(CONTEXTE))
    await attendre()
    expect(result.current).toBeNull()
  })
})

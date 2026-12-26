// tests/hooks/useRetenues.test.ts
//
// Retenues de garantie (hooks/dashboard/useRetenues.ts) : ce que le design final lui demande en plus de l'écran actuel.
// L'écran actuel a ses essais (tests/components/retenues-garantie-ecran.test.tsx) : envois exacts, totaux, formulaire.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: vi.fn() } } }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))

import { useRetenues, type SaisieRetenue } from '@/hooks/dashboard/useRetenues'

const LIGNE = {
  id: 'r-1', chantier_id: null, chantier: 'Obra Exemple', client: 'Cliente A', montant_marche: 20000, taux_retenue: 5, montant_retenu: 1000,
  date_fin_travaux: '2026-06-30', date_liberation: null, statut: 'active', caution: false,
}
const SAISIE: SaisieRetenue = {
  chantier_id: '', chantier: 'Obra Nova', client: 'Cliente B', montantMarche: 12000, tauxRetenue: 25, dateFinTravaux: '2026-12-01', caution: false,
}
const repondre = (corps: unknown, status = 200) => () => new Response(JSON.stringify(corps), { status })
const panne = repondre({ error: 'Indisponible.' }, 503)

/** Réponses du serveur simulé ; `ecriture` reçoit ce que l'écran envoie. */
let lecture: () => Response
let ecriture: ReturnType<typeof vi.fn<(envoi: { data: Record<string, unknown> }) => Response>>

beforeEach(() => {
  lecture = repondre({ retenues: [] })
  ecriture = vi.fn(repondre({ row: LIGNE }, 201))
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => (init?.method === 'POST' ? ecriture(JSON.parse(String(init.body))) : lecture()))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// Un compte par essai : les lectures sont gardées en cache par compte.
let rang = 0
async function ouvrir() {
  rang += 1
  const { result } = renderHook(() => useRetenues({ userId: `fiche-${rang}`, authUserId: `compte-${rang}` }))
  expect([result.current.enLecture, result.current.lue]).toEqual([true, false])
  await waitFor(() => expect(result.current.enLecture).toBe(false))
  return result
}

describe('liste lue ou non', () => {
  it('liste vide bien lue : une création refusée ne la fait pas passer pour illisible', async () => {
    const retenues = await ouvrir()
    expect(retenues.current.lue).toBe(true)
    ecriture.mockImplementation(panne)
    expect(await act(() => retenues.current.creer(SAISIE))).toBeNull()
    expect(retenues.current.lue).toBe(true)
  })

  it('lecture ratée : liste inconnue, même après une création refusée ; lue dès que le serveur répond', async () => {
    lecture = panne
    ecriture.mockImplementationOnce(panne)
    const retenues = await ouvrir()
    expect(retenues.current.lue).toBe(false)
    await act(() => retenues.current.creer(SAISIE))
    expect(retenues.current.lue).toBe(false)
    lecture = repondre({ retenues: [LIGNE] })
    await act(() => retenues.current.creer(SAISIE))
    expect([retenues.current.lue, retenues.current.retenues.length]).toEqual([true, 1])
  })

  it('retenue enregistrée mais relecture ratée : la liste vide affichée n’est plus la bonne, même après un refus', async () => {
    const retenues = await ouvrir()
    lecture = panne
    expect(await act(() => retenues.current.creer(SAISIE))).not.toBeNull()
    expect([retenues.current.lue, retenues.current.retenues]).toEqual([false, []])
    ecriture.mockImplementation(panne)
    await act(() => retenues.current.creer(SAISIE))
    expect(retenues.current.lue).toBe(false)
  })

  it('relecture ratée quand des retenues sont déjà affichées : elles restent, la liste n’est pas donnée comme inconnue', async () => {
    lecture = repondre({ retenues: [LIGNE] })
    const retenues = await ouvrir()
    lecture = panne
    await act(() => retenues.current.demanderLiberation('r-1'))
    expect([retenues.current.lue, retenues.current.retenues.length]).toEqual([true, 1])
  })
})

describe('actions', () => {
  it('création avec des valeurs corrigées par l’écran (taux) : elles partent à la place de la saisie, et la retenue créée est rendue', async () => {
    const retenues = await ouvrir()
    act(() => retenues.current.setSaisie(SAISIE))
    const creee = await act(() => retenues.current.creer({ ...SAISIE, tauxRetenue: 10 }))
    expect(ecriture.mock.lastCall?.[0].data).toMatchObject({ chantier: 'Obra Nova', chantier_id: null, taux_retenue: 10, montant_retenu: 1200 })
    expect(creee).toMatchObject({ id: 'r-1', chantier: 'Obra Exemple', dateFinTravaux: '2026-06-30' })
    expect(retenues.current.saisie).toMatchObject({ chantier: '', montantMarche: 0, tauxRetenue: 5 })
  })

  it('création refusée : null, et la saisie reste', async () => {
    const retenues = await ouvrir()
    act(() => retenues.current.setSaisie(SAISIE))
    ecriture.mockImplementation(panne)
    expect(await act(() => retenues.current.creer())).toBeNull()
    expect(retenues.current.saisie).toEqual(SAISIE)
  })

  it.each(['demanderLiberation', 'liberer'] as const)('%s : vrai une fois enregistré, faux en cas de refus', async (action) => {
    lecture = repondre({ retenues: [LIGNE] })
    const retenues = await ouvrir()
    expect(await act(() => retenues.current[action]('r-1'))).toBe(true)
    ecriture.mockImplementation(panne)
    expect(await act(() => retenues.current[action]('r-1'))).toBe(false)
  })
})

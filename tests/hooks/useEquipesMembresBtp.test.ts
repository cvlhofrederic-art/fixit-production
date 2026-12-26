// tests/hooks/useEquipesMembresBtp.test.ts
//
// Personnes et équipes d'une société BTP (hooks/dashboard/useMembresBtp.ts, useEquipesBtp.ts) : ce que le design final
// leur demande en plus de l'écran actuel. L'écran actuel a ses essais (tests/components/equipes-ecran.test.tsx) : envois
// exacts, calculs, formulaires.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: vi.fn() } } }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))

import { useEquipesBtp } from '@/hooks/dashboard/useEquipesBtp'
import { useMembresBtp } from '@/hooks/dashboard/useMembresBtp'

const MEMBRE = { id: 'm-1', prenom: 'Ana', nom: 'Costa', type_compte: 'ouvrier', type_contrat: 'cdi', salaire_net_mensuel: 1068, charges_salariales_pct: 11, charges_patronales_pct: 24, heures_hebdo: 40, actif: true }
const EQUIPE = { id: 'e-1', nom: 'Equipa Norte', metier: '', chantier_id: 'c-1', membreIds: ['m-1'] }

const repondre = (corps: unknown, status = 200) => () => new Response(JSON.stringify(corps), { status })
const panne = repondre({ error: 'Indisponible.' }, 503)

let lecture: () => Response
let ecriture: ReturnType<typeof vi.fn<(envoi: { action: string; id?: string; data?: Record<string, unknown> }) => Response>>

beforeEach(() => {
  lecture = repondre({ membres: [MEMBRE], equipes: [EQUIPE] })
  ecriture = vi.fn(repondre({ row: { id: 'neuf' } }, 201))
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => (init?.method === 'POST' ? ecriture(JSON.parse(String(init.body))) : lecture()))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// Un compte par essai : les lectures sont gardées en cache par compte.
let rang = 0
const REGLAGES = { country: 'PT', company_type: 'lda' } as const
async function ouvrir() {
  rang += 1
  const artisan = { id: `fiche-${rang}`, user_id: `compte-${rang}` } as unknown as Artisan
  const { result } = renderHook(() => ({ m: useMembresBtp({ artisan, reglages: REGLAGES, paysDesHeures: 'PT' }), e: useEquipesBtp({ artisan }) }))
  const { m, e } = result.current
  expect([m.enLecture, m.lue, e.enLecture, e.lue]).toEqual([true, false, true, false])
  await waitFor(() => expect([result.current.m.enLecture, result.current.e.enLecture]).toEqual([false, false]))
  return result
}

describe('listes lues ou non', () => {
  it('lecture ratée : listes inconnues, pas vides ; une écriture refusée ne change rien à une liste bien lue', async () => {
    lecture = panne
    const rate = await ouvrir()
    expect([rate.current.m.lue, rate.current.m.membres, rate.current.e.lue, rate.current.e.equipes]).toEqual([false, [], false, []])

    lecture = repondre({ membres: [], equipes: [] })
    ecriture.mockImplementation(panne)
    const vide = await ouvrir()
    expect(await act(() => vide.current.m.supprimer('m-1'))).toBe(false)
    expect(await act(() => vide.current.e.supprimer('e-1'))).toBe(false)
    expect([vide.current.m.lue, vide.current.e.lue]).toEqual([true, true])
  })

  it('liste coupée par le serveur : dite', async () => {
    lecture = repondre({ membres: [MEMBRE], equipes: [EQUIPE], plafondsAtteints: { membres: 1 } })
    const r = await ouvrir()
    expect([r.current.m.coupee, r.current.e.coupee]).toEqual([true, false])
  })
})

describe('fiches', () => {
  it('champ obligatoire vide : rien ne part, et la raison nomme le champ', async () => {
    const r = await ouvrir()
    expect(await act(() => r.current.m.enregistrer())).toEqual({ ok: false, raison: 'prenom' })
    act(() => r.current.m.setSaisie(s => ({ ...s, prenom: 'Rui' })))
    expect(await act(() => r.current.m.enregistrer())).toEqual({ ok: false, raison: 'nom' })
    expect(await act(() => r.current.e.enregistrer())).toEqual({ ok: false, raison: 'nom' })
    expect(ecriture).not.toHaveBeenCalled()
  })

  it('refus : la saisie et la personne ouverte restent ; réussite : fiche vierge, prête pour une création', async () => {
    const r = await ouvrir()
    act(() => { r.current.m.ouvrirFiche(r.current.m.membres[0]); r.current.e.ouvrirEquipe(r.current.e.equipes[0]) })
    act(() => { r.current.m.setSaisie(s => ({ ...s, prenom: 'Anabela' })); r.current.e.cocherMembre('m-1', false) })
    ecriture.mockImplementation(panne)
    expect(await act(() => r.current.m.enregistrer())).toEqual({ ok: false, raison: 'refus' })
    expect(await act(() => r.current.e.enregistrer())).toEqual({ ok: false, raison: 'refus' })
    expect([r.current.m.membreOuvert?.id, r.current.m.saisie.prenom, r.current.e.equipeOuverte?.id, r.current.e.saisie.membreIds])
      .toEqual(['m-1', 'Anabela', 'e-1', []])
    ecriture.mockImplementation(repondre({ row: MEMBRE }))
    expect(await act(() => r.current.m.enregistrer())).toEqual({ ok: true })
    expect(await act(() => r.current.e.enregistrer())).toEqual({ ok: true })
    expect([r.current.m.membreOuvert, r.current.m.saisie.prenom, r.current.e.equipeOuverte, r.current.e.saisie.nom]).toEqual([null, '', null, ''])
    expect(ecriture.mock.calls.slice(-2).map(([{ action, id }]) => [action, id])).toEqual([['update', 'm-1'], ['update', 'e-1']])
  })

  it('saisie rendue à la réouverture : elle remplace la fiche enregistrée, et l’envoi vise la bonne personne', async () => {
    const r = await ouvrir()
    act(() => r.current.m.ouvrirFiche(r.current.m.membres[0]))
    act(() => r.current.m.setSaisie(s => ({ ...s, nom: 'Costa Reis' })))
    const gardee = r.current.m.saisie
    act(() => r.current.m.fermerFiche())
    act(() => r.current.m.ouvrirFiche(null))
    expect(r.current.m.saisie).toMatchObject({ nom: '', heures_hebdo: 40, charges_salariales_pct: 11, charges_patronales_pct: 24 })
    act(() => r.current.m.ouvrirFiche(r.current.m.membres[0], gardee))
    expect(await act(() => r.current.m.enregistrer())).toEqual({ ok: true })
    expect(ecriture.mock.calls[0][0]).toMatchObject({ action: 'update', id: 'm-1', data: { prenom: 'Ana', nom: 'Costa Reis' } })
  })
})

// tests/hooks/useChantiers.test.ts — ce que hooks/dashboard/{useChantiers,useFicheChantier}.ts rendent en plus de ce que
// l'écran actuel montre, pour celui du design final : état de la lecture, résultat des actions, saisie gardée, reprise. Ce que
// chaque action envoie au serveur est couvert par tests/components/btp-chantiers-serveur.test.tsx.

import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const ecriture = () => vi.fn(async (..._recu: unknown[]): Promise<unknown> => true)
  return {
    chantiers: { items: [] as unknown[], loading: false, error: null as string | null, coupee: false, refresh: ecriture(), add: ecriture(), update: ecriture(), remove: ecriture() },
    depenses: { items: [] as unknown[], loading: false, error: null as string | null, add: ecriture(), update: ecriture(), remove: ecriture() },
    reglages: { country: 'PT' },
    // Même référence à chaque rendu, comme le vrai hook : sinon les lectures repartent sans fin.
    supabase: { data: [] as unknown[] | null, error: null as unknown },
  }
})
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table }: { table: string }) => (table === 'chantiers' ? h.chantiers : h.depenses),
  useBTPSettings: () => ({ settings: h.reglages }),
}))
vi.mock('@/lib/supabase', () => {
  const chaine: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(h.supabase).then(ok) }
  for (const methode of ['select', 'update', 'eq', 'is', 'not', 'order', 'limit']) chaine[methode] = () => chaine
  return { supabase: { from: () => chaine, auth: { getSession: async () => ({ data: { session: null } }) } } }
})
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { useChantiers } from '@/hooks/dashboard/useChantiers'
import { useFicheChantier } from '@/hooks/dashboard/useFicheChantier'
import { SAISIE_VIERGE } from '@/lib/btp/saisie-chantier'
import type { Artisan } from '@/lib/types'

const VILLA = { ...SAISIE_VIERGE, id: 'c-1', titre: 'Moradia', client: 'Rosa', statut: 'En cours' }
const TOIT = { ...VILLA, id: 'c-2', titre: 'Telhado' }
const COMPTE = { id: 'a', user_id: 'u' } as unknown as Artisan

async function monter(garderSaisies = true) {
  const monte = renderHook(() => {
    const chantiers = useChantiers({ artisan: COMPTE, orgRole: 'pro_societe', isPt: true, pays: 'PT' })
    return { chantiers, fiche: useFicheChantier({ isPt: true, chantiers, garderSaisies }) }
  })
  await waitFor(() => expect(monte.result.current.chantiers.documents.enChargement).toBe(false))
  return { ...monte, ecran: () => monte.result.current, fiche: () => monte.result.current.fiche }
}

beforeEach(() => {
  Object.assign(h.chantiers, { items: [VILLA, TOIT], loading: false, error: null, coupee: false })
  Object.assign(h.depenses, { items: [], error: null })
  h.supabase = { data: [], error: null }
  for (const f of [h.chantiers.add, h.chantiers.update, h.chantiers.remove, h.depenses.add]) f.mockReset().mockResolvedValue(true)
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ membres: [] }))
})

describe('useChantiers : état de la lecture', () => {
  it('lue après la première réponse, liste vide comprise ; coupée par le serveur : dit', async () => {
    Object.assign(h.chantiers, { items: [], loading: true })
    const { ecran, rerender } = await monter()
    expect(ecran().chantiers).toMatchObject({ enLecture: true, lue: false, coupee: false })
    Object.assign(h.chantiers, { loading: false, coupee: true })
    rerender()
    expect(ecran().chantiers).toMatchObject({ enLecture: false, lue: true, coupee: true })
  })
  it('lecture en échec : liste inconnue ; une écriture refusée ne la rend pas inconnue', async () => {
    Object.assign(h.chantiers, { items: [], error: 'Erreur de chargement' })
    const { ecran, rerender } = await monter()
    expect(ecran().chantiers.lue).toBe(false)
    h.chantiers.refresh.mockResolvedValueOnce(null).mockResolvedValueOnce([])
    await expect(ecran().chantiers.relire()).resolves.toBe(false)
    await expect(ecran().chantiers.relire()).resolves.toBe(true)
    h.chantiers.error = null
    rerender()
    h.chantiers.error = 'Refus'
    rerender()
    expect(ecran().chantiers.lue).toBe(true)
  })
  it('documents : lus ou non, au lieu d’une liste vide', async () => {
    h.supabase = { data: null, error: { message: 'panne' } }
    const { ecran } = await monter()
    expect(ecran().chantiers.documents.lus).toEqual({ devis: false, employes: true, documents: false })
    await expect(ecran().chantiers.documents.lireDevisALier()).resolves.toEqual({ devis: [], lus: false })
  })
})

describe('useChantiers : résultat des actions', () => {
  it('prolonger envoie la fin annoncée et rend le résultat', async () => {
    const { ecran } = await monter()
    const obra = { ...VILLA, dateDebut: '2027-02-01', dateFin: '2090-02-03' } // un vendredi
    const fin = ecran().chantiers.finProlongee(obra, 1)
    expect(fin).toBe('2090-02-06')
    h.chantiers.update.mockResolvedValueOnce(false)
    await expect(ecran().chantiers.prolonger(obra, 1)).resolves.toBe(false)
    expect(h.chantiers.update).toHaveBeenCalledWith('c-1', { dateFin: fin })
  })
  it('dépense : rattachée au chantier ; un refus rend faux', async () => {
    const { ecran } = await monter()
    const depense = { label: 'Cimento', amount: 10, category: 'materiaux', date: '2026-12-01', notes: null }
    await expect(ecran().chantiers.depenses.ajouter('c-1', depense)).resolves.toBe(true)
    expect(h.depenses.add).toHaveBeenCalledWith({ ...depense, chantierId: 'c-1' })
    h.depenses.add.mockResolvedValueOnce(null)
    await expect(ecran().chantiers.depenses.ajouter('c-1', depense)).resolves.toBe(false)
  })
})

describe('useFicheChantier : saisie gardée', () => {
  it('création fermée sans enregistrer : rendue à la réouverture, jusqu’à « recommencer »', async () => {
    const { fiche } = await monter()
    act(() => fiche().ouvrirCreation())
    act(() => fiche().changer({ titre: 'Muro' }))
    act(() => fiche().fermer())
    act(() => fiche().ouvrirCreation())
    expect(fiche()).toMatchObject({ reprise: true, saisie: { titre: 'Muro' } })
    act(() => fiche().recommencer())
    expect(fiche()).toMatchObject({ reprise: false, saisie: SAISIE_VIERGE })
  })
  it('modification : chaque chantier garde la sienne, posée sur sa fiche du moment', async () => {
    const { fiche } = await monter()
    act(() => fiche().ouvrirModification(VILLA))
    act(() => fiche().changer({ client: 'Eva' }))
    act(() => fiche().fermer())
    act(() => fiche().ouvrirModification(TOIT))
    expect(fiche()).toMatchObject({ reprise: false, saisie: { titre: 'Telhado', client: 'Rosa' } })
    act(() => fiche().fermer())
    act(() => fiche().ouvrirModification({ ...VILLA, titre: 'Moradia nova' }))
    expect(fiche()).toMatchObject({ reprise: true, saisie: { titre: 'Moradia nova', client: 'Eva' } })
    await act(async () => { await expect(fiche().enregistrer()).resolves.toBe(true) })
    expect(h.chantiers.update).toHaveBeenCalledWith('c-1', { client: 'Eva' })
    act(() => fiche().ouvrirModification(VILLA))
    expect(fiche().reprise).toBe(false)
  })
  it('sans l’option, comme l’écran actuel : la saisie est perdue', async () => {
    const { fiche } = await monter(false)
    act(() => fiche().ouvrirCreation())
    act(() => fiche().changer({ titre: 'Muro' }))
    act(() => fiche().fermer())
    act(() => fiche().ouvrirCreation())
    expect(fiche()).toMatchObject({ reprise: false, saisie: SAISIE_VIERGE })
  })
  it('refus du serveur ou titre vide : faux, et la fiche reste ouverte avec sa saisie', async () => {
    const { fiche } = await monter()
    h.chantiers.add.mockResolvedValue(null)
    act(() => fiche().ouvrirCreation())
    await act(async () => { await expect(fiche().enregistrer()).resolves.toBe(false) })
    expect(h.chantiers.add).not.toHaveBeenCalled()
    act(() => fiche().changer({ titre: 'Muro' }))
    await act(async () => { await expect(fiche().enregistrer()).resolves.toBe(false) })
    expect(fiche()).toMatchObject({ ouverte: true, enregistrement: false, saisie: { titre: 'Muro' } })
  })
  it('une autre fiche ouverte pendant l’enregistrement garde sa saisie', async () => {
    const { fiche } = await monter()
    let repondre = (_ok: unknown) => { /* remplacé ci-dessous */ }
    h.chantiers.update.mockReturnValueOnce(new Promise(r => { repondre = r }))
    act(() => fiche().ouvrirModification(VILLA))
    act(() => fiche().changer({ client: 'Eva' }))
    let envoi: Promise<boolean> | undefined
    act(() => { envoi = fiche().enregistrer() })
    act(() => fiche().fermer())
    act(() => fiche().ouvrirModification(TOIT))
    act(() => fiche().changer({ client: 'Rui' }))
    await act(async () => { repondre(true); await envoi })
    expect(fiche()).toMatchObject({ ouverte: true, chantierId: 'c-2', saisie: { client: 'Rui' } })
  })
})

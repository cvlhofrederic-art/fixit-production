// tests/lib/document-sync-echec-de-lecture.test.ts
//
// lib/document-sync.ts · fetchDocumentsFromSupabase : une lecture en échec rend la même liste vide qu'une société sans
// document. Elle prévient donc l'appelant (surEchec), pour que l'écran n'affiche pas un zéro qui n'en est pas un.

import { describe, expect, it, vi } from 'vitest'

const etat = vi.hoisted(() => ({
  utilisateur: null as { id: string } | null,
  reponses: {} as Record<string, { data: unknown; error: { message: string } | null }>,
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: etat.utilisateur } }) },
    from: (table: string) => ({ select: () => ({ eq: () => ({ is: async () => etat.reponses[table] }) }) }),
  },
}))

import { fetchDocumentsFromSupabase } from '@/lib/document-sync'

const LUE = { data: [], error: null }
const REFUSEE = { data: null, error: { message: 'permission denied' } }

describe('fetchDocumentsFromSupabase : lecture en échec', () => {
  it.each([
    ['tout est lu', { id: 'u' }, { devis: LUE, factures: LUE }, 0],
    ['session perdue', null, { devis: LUE, factures: LUE }, 1],
    ['factures refusées', { id: 'u' }, { devis: LUE, factures: REFUSEE }, 1],
    ['devis refusés', { id: 'u' }, { devis: REFUSEE, factures: LUE }, 1],
  ])('%s', async (_cas, utilisateur, reponses, appels) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.assign(etat, { utilisateur, reponses })
    const surEchec = vi.fn()
    expect(await fetchDocumentsFromSupabase(undefined, surEchec)).toEqual([])
    expect(surEchec).toHaveBeenCalledTimes(appels)
    // Les écrans qui ne s'en servent pas continuent sans lui.
    expect(await fetchDocumentsFromSupabase()).toEqual([])
  })
})

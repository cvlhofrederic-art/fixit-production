/**
 * « Bloquer l'agenda » depuis un devis signé, dans la messagerie du tableau de bord pro
 * (hooks/useDashboardMessaging.ts, handleBlockAgendaFromDevis), 28/11/2026.
 *
 * Pour un compte invité dans une société BTP, l'absence partait sur `artisan.id`, son propre compte, qui n'est la ligne
 * d'aucune fiche : la route refusait et l'écran affichait une erreur. Contrat vérifié ici : l'absence vise la fiche de
 * SA société (idFicheDocuments) ; pour l'artisan et le gérant, leur fiche, comme avant.
 * Aucune donnée réelle : fiches et devis d'exemple.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ChatMessage } from '@/lib/types'

vi.mock('@/lib/auth/jeton-acces', () => ({
  jetonAcces: async () => 'jeton-de-test',
  lireJetonAcces: async () => ({ jeton: 'jeton-de-test', indisponible: false }),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { useDashboardMessaging } from '@/hooks/useDashboardMessaging'

const DEVIS_SIGNE = {
  id: 'message-1',
  metadata: { prestationDate: '2026-12-07', executionDelayDays: 2, signer_name: 'Client Exemple', docTitle: 'Rénovation' },
} as unknown as ChatMessage

let corpsEnvoyes: Array<Record<string, unknown>> = []

beforeEach(() => {
  corpsEnvoyes = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (typeof init?.body === 'string') corpsEnvoyes.push(JSON.parse(init.body))
    return Response.json({ data: { id: 'absence-nouvelle' } })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const bloquer = async (artisan: { id: string; fiche_societe_id?: string }) => {
  const { result } = renderHook(() => useDashboardMessaging({ artisan, isPt: false, dateFmtLocale: 'fr-FR' }))
  await act(async () => { await result.current.handleBlockAgendaFromDevis(DEVIS_SIGNE) })
}

describe('« Bloquer l’agenda » depuis un devis signé', () => {
  it('compte invité : l’absence vise la fiche de sa société', async () => {
    await bloquer({ id: 'compte-du-salarie', fiche_societe_id: 'fiche-de-la-societe' })
    expect(corpsEnvoyes).toHaveLength(1)
    expect(corpsEnvoyes[0]).toMatchObject({ artisan_id: 'fiche-de-la-societe', start_date: '2026-12-07' })
  })

  it('artisan ou gérant : sa fiche, comme avant', async () => {
    await bloquer({ id: 'fiche-de-l-artisan' })
    expect(corpsEnvoyes[0]).toMatchObject({ artisan_id: 'fiche-de-l-artisan' })
  })
})

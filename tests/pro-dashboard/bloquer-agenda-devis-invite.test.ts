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
import { dansLeFuseau } from '../helpers/fuseau'

vi.mock('@/lib/auth/jeton-acces', () => ({
  jetonAcces: async () => 'jeton-de-test',
  lireJetonAcces: async () => ({ jeton: 'jeton-de-test', indisponible: false }),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { useDashboardMessaging } from '@/hooks/useDashboardMessaging'

const DEVIS_SIGNE = {
  id: 'message-1',
  metadata: { prestationDate: '2026-12-07', executionDelayDays: 2, signer_name: 'Client Exemple', docTitle: 'Rénovation' },
} as unknown as ChatMessage

let corpsEnvoyes: Array<Record<string, unknown>> = []

beforeEach(() => {
  corpsEnvoyes = []
  vi.clearAllMocks()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (typeof init?.body === 'string') corpsEnvoyes.push(JSON.parse(init.body))
    return Response.json({ data: { id: 'absence-nouvelle' } })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const bloquer = async (artisan: { id: string; fiche_societe_id?: string }, devis = DEVIS_SIGNE) => {
  const { result } = renderHook(() => useDashboardMessaging({ artisan, isPt: false, dateFmtLocale: 'fr-FR' }))
  await act(async () => { await result.current.handleBlockAgendaFromDevis(devis) })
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

/**
 * Dernier jour bloqué (23/12/2026). Il était écrit en heure UTC : un chantier qui enjambait le passage à l'heure d'été (la
 * nuit du 27 au 28 mars 2027) s'arrêtait un jour trop tôt, et ce jour restait proposé aux clients.
 */
describe('dernier jour bloqué, à travers le passage à l’heure d’été', () => {
  dansLeFuseau('Europe/Paris')

  it.each([
    ['10 jours calendaires', '2027-03-22', 10, 'calendaires', '2027-03-31'],
    ['6 jours ouvrés', '2027-03-22', 6, 'ouvres', '2027-03-29'],
    ['un seul jour', '2027-03-28', 1, 'calendaires', '2027-03-28'],
    ['10 jours calendaires, retour à l’heure d’hiver', '2026-10-20', 10, 'calendaires', '2026-10-29'],
  ])('%s à partir du %s', async (_cas, debut, jours, type, fin) => {
    await bloquer({ id: 'fiche-de-l-artisan' }, {
      ...DEVIS_SIGNE, metadata: { prestationDate: debut, executionDelayDays: jours, executionDelayType: type },
    } as unknown as ChatMessage)
    expect(corpsEnvoyes[0]).toMatchObject({ start_date: debut, end_date: fin })
  })
})

describe('dernier jour bloqué, aux Açores (une heure de retard sur l’heure UTC l’hiver)', () => {
  dansLeFuseau('Atlantic/Azores')

  it('deux jours ouvrés à partir du vendredi 4 décembre 2026 : jusqu’au lundi 7', async () => {
    await bloquer({ id: 'fiche-de-l-artisan' }, { ...DEVIS_SIGNE, metadata: { prestationDate: '2026-12-04', executionDelayDays: 2, executionDelayType: 'ouvres' } } as unknown as ChatMessage)
    expect(corpsEnvoyes[0]).toMatchObject({ start_date: '2026-12-04', end_date: '2026-12-07' })
    expect(toast.success).toHaveBeenLastCalledWith('✅ Agenda bloqué du 04/12/2026 au 07/12/2026')
  })
})

/** Le message est écrit côté client. Une date illisible ferait tourner le décompte des jours ouvrés sans fin. */
describe('date de début du devis lue avant le décompte', () => {
  const devisAu = (prestationDate: unknown) => ({ ...DEVIS_SIGNE, metadata: { prestationDate, executionDelayDays: 3, executionDelayType: 'calendaires' } }) as unknown as ChatMessage

  it('date suivie d’une heure : le jour compte', async () => {
    await bloquer({ id: 'fiche-de-l-artisan' }, devisAu('2026-12-07T10:00:00Z'))
    expect(corpsEnvoyes[0]).toMatchObject({ start_date: '2026-12-07', end_date: '2026-12-09' })
  })

  it.each([['texte', 'bientôt'], ['jour qui n’existe pas', '2027-02-31'], ['absente', undefined]])('%s : rien n’est bloqué, l’écran le dit', async (_cas, date) => {
    await bloquer({ id: 'fiche-de-l-artisan' }, devisAu(date))
    expect(corpsEnvoyes).toHaveLength(0)
    expect(toast.error).toHaveBeenLastCalledWith('⚠️ Pas de date de prestation renseignée sur ce devis')
  })
})

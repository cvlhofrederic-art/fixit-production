// tests/lib/use-btp-data-plafond.test.tsx — liste BTP incomplète annoncée à l'écran (constat donnees-btp-10, 15/11/2026).
//
// GET /api/btp signale dans `plafondsAtteints` une liste coupée à son nombre maximal de lignes (500 pointages,
// 200 chantiers…). Le hook prévient alors l'utilisateur, une seule fois par liste et par session, quand une section
// qui l'affiche est à l'écran — y compris si la liste a été chargée d'avance par le tableau de bord.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })) } },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { messagePlafondAtteint, PLAFONDS_LECTURE_BTP } from '@/lib/btp/plafonds-lecture'
import { prefetchBTPTables, signalerPlafondsAtteints, useBTPData } from '@/lib/hooks/use-btp-data'

/** Réponses du faux serveur par table : lignes et plafond signalé (absent : liste complète). */
let reponses: Record<string, { lignes: Array<{ id: string }>; plafond?: number }>

beforeEach(() => {
  reponses = {}
  vi.mocked(toast.warning).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? ''
    const r = reponses[table] ?? { lignes: [] }
    const corps: Record<string, unknown> = { [table]: r.lignes }
    if (r.plafond) corps.plafondsAtteints = { [table]: r.plafond }
    return new Response(JSON.stringify(corps), { status: 200 })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const avertissements = () => vi.mocked(toast.warning).mock.calls.map(([message]) => String(message))

describe('useBTPData — liste incomplète', () => {
  it('pointages coupés à 500 : un avertissement clair, une seule fois même si une autre section les affiche', async () => {
    reponses.pointages = { lignes: [{ id: 'p-1' }], plafond: 500 }
    const userId = 'u-plafond-pointages'

    const a = renderHook(() => useBTPData({ table: 'pointages', artisanId: 'a1', userId, autoImport: false }))
    await waitFor(() => expect(a.result.current.loading).toBe(false))
    await waitFor(() => expect(avertissements()).toHaveLength(1))
    expect(avertissements()[0]).toMatch(/seuls les 500 pointages les plus récents sont affichés/)
    expect(avertissements()[0]).toMatch(/totaux/)
    // L'écran le sait aussi : il n'affiche pas un total faux.
    expect(a.result.current.coupee).toBe(true)

    const b = renderHook(() => useBTPData({ table: 'pointages', artisanId: 'a1', userId, autoImport: false }))
    await waitFor(() => expect(b.result.current.items).toHaveLength(1))
    expect(avertissements()).toHaveLength(1)
  })

  it('liste chargée d’avance par le tableau de bord : prévenu à l’affichage de la section, pas avant', async () => {
    reponses.situations = { lignes: [{ id: 's-1' }], plafond: 200 }
    const userId = 'u-plafond-situations'

    await prefetchBTPTables(['situations'], userId)
    expect(avertissements()).toHaveLength(0)

    renderHook(() => useBTPData({ table: 'situations', artisanId: 'a1', userId, autoImport: false }))
    await waitFor(() => expect(avertissements()).toHaveLength(1))
    expect(avertissements()[0]).toMatch(/seules les 200 situations de travaux les plus récentes sont affichées/)
  })

  it('liste complète : aucun avertissement', async () => {
    reponses.chantiers = { lignes: [{ id: 'c-1' }] }
    const userId = 'u-plafond-complet'

    const { result } = renderHook(() => useBTPData({ table: 'chantiers', artisanId: 'a1', userId, autoImport: false }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.items).toHaveLength(1)
    expect(result.current.coupee).toBe(false)
    expect(avertissements()).toHaveLength(0)
  })
})

describe('signalerPlafondsAtteints — écrans qui lisent /api/btp sans le hook', () => {
  it('prévient pour chaque liste coupée de la réponse, une seule fois par liste', () => {
    signalerPlafondsAtteints({ depenses: [], plafondsAtteints: { depenses: 500, rentabilite: 100 } })
    signalerPlafondsAtteints({ depenses: [], plafondsAtteints: { depenses: 500 } })

    expect(avertissements()).toHaveLength(2)
    expect(avertissements()[0]).toMatch(/seules les 500 dépenses les plus récentes sont affichées/)
    expect(avertissements()[1]).toMatch(/Rentabilité incomplète.*100 chantiers/)
  })

  it('réponse sans plafond, vide ou en erreur : rien', () => {
    signalerPlafondsAtteints({ membres: [] })
    signalerPlafondsAtteints(null)
    signalerPlafondsAtteints({ plafondsAtteints: 'n’importe quoi' })
    expect(avertissements()).toHaveLength(0)
  })
})

// Constat du 27/12/2026 : une société portugaise de plus de 500 pointages lisait cet avertissement en français sur /pt,
// au Tableau de bord, dans Chantiers et dans Pointage.
describe('langue de l’avertissement', () => {
  afterEach(() => { window.history.replaceState(null, '', '/') })

  it('suit celle de l’écran', () => {
    window.history.replaceState(null, '', '/pt/pro/dashboard/')
    signalerPlafondsAtteints({ plafondsAtteints: { chantiers: 200, rapports: 500 } })
    window.history.replaceState(null, '', '/fr/pro/dashboard/')
    signalerPlafondsAtteints({ plafondsAtteints: { retenues: 200 } })

    expect(avertissements()).toEqual([
      'Lista incompleta: só são apresentadas as 200 obras mais recentes. As restantes não aparecem aqui nem contam para os totais.',
      'Lista incompleta: só são apresentados os 500 relatórios mais recentes. Os restantes não aparecem aqui nem contam para os totais.',
      'Liste incomplète : seules les 200 retenues de garantie les plus récentes sont affichées. Les autres n\'apparaissent pas ici et ne sont pas comptées dans les totaux.',
    ])
  })

  it('une société lit l’avertissement dans la langue de l’écran, un artisan garde le sien, en français', async () => {
    window.history.replaceState(null, '', '/pt/pro/dashboard/')
    const lire = (table: 'membres' | 'dc4', orgRole?: 'artisan') => renderHook(() => useBTPData({ table, artisanId: 'a1', userId: `u-langue-${table}`, autoImport: false, orgRole }))
    reponses.dc4 = { lignes: [{ id: 'd-1' }], plafond: 200 }
    reponses.membres = { lignes: [{ id: 'm-1' }], plafond: 500 }

    lire('dc4')
    await waitFor(() => expect(avertissements()).toHaveLength(1))
    lire('membres', 'artisan')
    await waitFor(() => expect(avertissements()).toHaveLength(2))
    expect(avertissements()).toEqual([
      expect.stringMatching(/^Lista incompleta: só são apresentados os 200 subempreiteiros mais recentes\./),
      expect.stringMatching(/^Liste incomplète : seuls les 500 premiers membres \(ordre alphabétique\) sont affichés\./),
    ])
  })

  it('en portugais, chaque liste porte le nom de son écran, avec son accord', () => {
    const debut = (liste: string) => messagePlafondAtteint(liste, 200, 'pt').split('. ')
    const [as, os] = ['As restantes não aparecem aqui nem contam para os totais.', 'Os restantes não aparecem aqui nem contam para os totais.']
    expect(Object.keys(PLAFONDS_LECTURE_BTP).map((liste) => [liste, ...debut(liste)])).toEqual([
      ['chantiers', 'Lista incompleta: só são apresentadas as 200 obras mais recentes', as],
      ['membres', 'Lista incompleta: só são apresentados os 200 primeiros membros (ordem alfabética)', os],
      ['pointages', 'Lista incompleta: só são apresentados os 200 registos de horas mais recentes', os],
      ['depenses', 'Lista incompleta: só são apresentadas as 200 despesas mais recentes', as],
      ['situations', 'Lista incompleta: só são apresentados os 200 autos de medição mais recentes', os],
      ['retenues', 'Lista incompleta: só são apresentadas as 200 retenções para garantia mais recentes', as],
      ['dc4', 'Lista incompleta: só são apresentados os 200 subempreiteiros mais recentes', os],
      ['dce_analyses', 'Lista incompleta: só são apresentadas as 200 análises de processos de concurso mais recentes', as],
      ['dpgf', 'Lista incompleta: só são apresentados os 200 concursos mais recentes', os],
      ['rapports', 'Lista incompleta: só são apresentados os 200 relatórios mais recentes', os],
      ['rentabilite', 'Rentabilidade incompleta: só são consideradas 200 obras', as],
    ])
  })

  it('chaque liste a son message dans les deux langues', () => {
    for (const [liste, plafond] of [...Object.entries(PLAFONDS_LECTURE_BTP), ['liste_a_venir', 50] as const]) {
      const [fr, pt] = [messagePlafondAtteint(liste, plafond, 'fr'), messagePlafondAtteint(liste, plafond, 'pt')]
      expect(fr).toMatch(new RegExp(`^(Liste|Rentabilité) incomplète : .*\\b${plafond}\\b.* totaux\\.$`))
      expect(pt).toMatch(new RegExp(`^(Lista|Rentabilidade) incompleta: .*\\b${plafond}\\b.* totais\\.$`))
      expect(pt).not.toMatch(/\b(?:les|des|sont|dans|seuls?|seules)\b/)
    }
  })
})

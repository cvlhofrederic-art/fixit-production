/** Lecture des devis et factures suivie par la page du tableau de bord (hooks/dashboard/useLectureDocuments). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useLectureDeLEcran, useLectureDocuments, type EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

type Doc = { id: string; totalHT: number; payee?: boolean }

const ranger = (...documents: Doc[]) => localStorage.setItem('fixit_documents_compte-1', JSON.stringify(documents))
const arriver = (evenement: string) => act(() => { globalThis.dispatchEvent(new Event(evenement)) })
const echecPuis = (...lus: Doc[]) =>
  vi.fn<(echec: () => void) => Promise<Doc[]>>().mockImplementationOnce(async (echec) => { echec(); return [] }).mockResolvedValue(lus)

const suivre = () => {
  const { result, rerender, unmount } = renderHook(({ liste }) => useLectureDocuments<Doc>(liste), { initialProps: { liste: [] as Doc[] } })
  const fusionner = vi.fn<(lus: Doc[]) => void>()
  return {
    fusionner,
    unmount,
    /** Ce que la dernière fusion laisse dans la liste : à identité égale, le dernier document l'emporte. */
    fusionnes: () => [...new Map(fusionner.mock.lastCall?.[0].map((document) => [document.id, document])).values()],
    etat: () => result.current.lectureDocuments,
    liste: (liste: Doc[]) => rerender({ liste }),
    lire: (lecture: (echec: () => void) => Promise<Doc[]>) => act(async () => { result.current.lireDocuments('compte-1', lecture, fusionner) }),
    relire: () => act(async () => { result.current.relireDocuments() }),
  }
}

afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

describe('lecture des devis et factures', () => {
  it('en cours, puis faite ; déjà lus, ils ne sont pas redemandés', async () => {
    const lecture = suivre()
    expect(lecture.etat()).toBe('en cours')
    let repondre: (lus: Doc[]) => void = () => {}
    const base = vi.fn(() => new Promise<Doc[]>((resoudre) => { repondre = resoudre }))
    await lecture.lire(base)
    await lecture.relire()
    expect([lecture.etat(), base.mock.calls.length]).toEqual(['en cours', 1])
    await act(async () => { repondre([{ id: 'a', totalHT: 1 }]) })
    await lecture.relire()
    expect([lecture.etat(), base.mock.calls.length]).toEqual(['faite', 1])
    expect(lecture.fusionner.mock.calls).toEqual([[[{ id: 'a', totalHT: 1 }]]])
  })

  it('nouvelle lecture par la page : les documents déjà lus le restent', async () => {
    const lecture = suivre()
    await lecture.lire(async () => [])
    let repondre: (lus: Doc[]) => void = () => {}
    await lecture.lire(() => new Promise((resoudre) => { repondre = resoudre }))
    expect(lecture.etat()).toBe('faite')
    await act(async () => { repondre([]) })
    expect(lecture.etat()).toBe('faite')
    await lecture.lire(async (echec) => { echec(); return [] })
    expect(lecture.etat()).toBe('en échec')
    // Rien n'a été lu : rien à mettre dans la liste.
    expect(lecture.fusionner).not.toHaveBeenCalled()
  })

  it.each([
    ['refus de la base', async (echec: () => void) => { echec(); return [] }],
    ['erreur', () => Promise.reject(new Error('réseau coupé'))],
  ])('%s : en échec, puis relus à la demande', async (_cas, echouer) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const lecture = suivre()
    const base = vi.fn<(echec: () => void) => Promise<Doc[]>>().mockImplementationOnce(echouer).mockResolvedValue([])
    await lecture.lire(base)
    expect(lecture.etat()).toBe('en échec')
    await lecture.relire()
    expect([lecture.etat(), base.mock.calls.length]).toEqual(['faite', 2])
  })

  it('relecture lente : « en cours », et une seule demande à la fois', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const lecture = suivre()
    let repondre: (lus: Doc[]) => void = () => {}
    const base = vi.fn<() => Promise<Doc[]>>().mockRejectedValueOnce(new Error('réseau coupé'))
      .mockImplementation(() => new Promise((resoudre) => { repondre = resoudre }))
    await lecture.lire(base)
    await lecture.relire()
    await lecture.relire()
    expect([lecture.etat(), base.mock.calls.length]).toEqual(['en cours', 2])
    await act(async () => { repondre([]) })
    expect(lecture.etat()).toBe('faite')
  })

  it('relecture : un document changé dans la page depuis son ouverture l’emporte sur la base', async () => {
    const [ancien, nouveau, autre] = [{ id: 'a', totalHT: 1000 }, { id: 'a', totalHT: 1500 }, { id: 'b', totalHT: 80 }]
    ranger(ancien)
    const lecture = suivre()
    // La première lecture n'a rendu que les devis ; elle se fait refaire après un changement dans la page.
    await lecture.lire(vi.fn<(echec: () => void) => Promise<Doc[]>>().mockImplementationOnce(async (echec) => { echec(); return [autre] }).mockResolvedValue([ancien, autre]))
    lecture.liste([nouveau, autre])
    await lecture.relire()
    // Le dernier l'emporte à identité égale : la copie du navigateur, la base, puis ce qui a changé ici.
    expect(lecture.fusionner.mock.calls).toEqual([[[autre]], [[ancien, ancien, autre, nouveau]]])
  })

  describe.each([['', false], [', puis passée dans la liste par un formulaire refermé', true]])('copie du navigateur remise%s', (_suite, formulaire) => {
    it.each([
      ['par le miroir avant l’échec', 0, EVENEMENT_STOCKAGE_RESTAURE],
      ['par le miroir après l’échec', 1, EVENEMENT_STOCKAGE_RESTAURE],
      ['par le miroir pendant la relecture', 2, EVENEMENT_STOCKAGE_RESTAURE],
      ['par un autre onglet', 1, 'storage'],
    ])('%s : reçue, pas changée ici, la base prime', async (_cas, moment, evenement) => {
      const remise = { totalHT: 900, id: 'a' }
      ranger({ id: 'a', totalHT: 1000 })
      const lecture = suivre()
      const remettre = (quand: number) => {
        if (quand !== moment) return
        ranger(remise)
        arriver(evenement)
        if (formulaire) lecture.liste([remise])
      }
      lecture.liste([{ id: 'a', totalHT: 1000 }])
      const reponses: Array<() => void> = []
      const base = (lus: Doc[]) => (echec: () => void) =>
        new Promise<Doc[]>((resoudre) => { reponses.push(() => { if (lus.length === 0) echec(); resoudre(lus) }) })
      const payee = { id: 'a', totalHT: 1000, payee: true }
      await lecture.lire(vi.fn(base([payee])).mockImplementationOnce(base([])))
      remettre(0)
      await act(async () => { reponses[0]() })
      remettre(1)
      await lecture.relire()
      remettre(2)
      await act(async () => { reponses[1]() })
      expect([lecture.etat(), lecture.fusionnes()]).toEqual(['faite', [payee]])
    })
  })

  it('document changé ici, puis copie remise par le miroir : le changement reste', async () => {
    const [ancien, nouveau] = [{ id: 'a', totalHT: 1000 }, { id: 'a', totalHT: 1500 }]
    ranger(ancien)
    const lecture = suivre()
    lecture.liste([ancien])
    await lecture.lire(echecPuis(ancien))
    ranger(nouveau)
    lecture.liste([nouveau])
    arriver(EVENEMENT_STOCKAGE_RESTAURE)
    await lecture.relire()
    expect(lecture.fusionnes()).toEqual([nouveau])
  })

  it('documents lus, ou page quittée : une copie remise n’est plus relue', async () => {
    const lues = vi.spyOn(Storage.prototype, 'getItem')
    const relues = () => { lues.mockClear(); arriver(EVENEMENT_STOCKAGE_RESTAURE); return lues.mock.calls.length > 0 }
    const lecture = suivre()
    await lecture.lire(echecPuis())
    const vues = [relues()]
    await lecture.relire()
    vues.push(relues())
    await lecture.lire(echecPuis())
    vues.push(relues())
    lecture.unmount()
    expect([...vues, relues()]).toEqual([true, false, true, false])
  })

  it('écran qui s’ouvre après un échec : relecture demandée une fois, attendue comme une première', () => {
    const relire = vi.fn()
    const { result, rerender } = renderHook(({ lecture }) => useLectureDeLEcran(lecture, relire), { initialProps: { lecture: 'en échec' as EtatLecture } })
    const vues = [result.current]
    for (const lecture of ['en cours', 'en échec', 'en cours', 'faite'] as const) {
      rerender({ lecture })
      vues.push(result.current)
    }
    expect(vues).toEqual(['en cours', 'en cours', 'en échec', 'en cours', 'faite'])
    expect(relire).toHaveBeenCalledTimes(1)
  })

  it('rien à relire avant la première lecture', async () => {
    const lecture = suivre()
    await lecture.relire()
    expect(lecture.etat()).toBe('en cours')
  })
})

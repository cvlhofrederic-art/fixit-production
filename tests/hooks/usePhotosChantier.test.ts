// Photos de chantier : ce que l'écran final demande de plus aux hooks partagés avec l'ancien écran.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } } }))

import { usePhotosChantier } from '@/hooks/dashboard/usePhotosChantier'
import { useRapportsDesPhotos } from '@/hooks/dashboard/useRapportsDesPhotos'
import { issueDeLaReponse, PLAFOND_PHOTOS, TAILLE_MAXIMALE } from '@/lib/photos-chantier'

const artisan = { id: 'fiche-1' } as unknown as Artisan
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
let repondre: (adresse: string, options?: RequestInit) => Response | Promise<Response>
const appels = (methode: string) => vi.mocked(fetch).mock.calls.filter(([, options]) => (options?.method ?? 'GET') === methode)

beforeEach(() => {
  localStorage.clear()
  repondre = () => json({ data: [] })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adresse, options) => repondre(String(adresse), options))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

describe('limites de la route', () => {
  const route = readFileSync(join(process.cwd(), 'app/api/artisan-photos/route.ts'), 'utf8')

  it('la liste et la taille d’un fichier ont le plafond que l’écran annonce', () => {
    expect(route).toContain(`.limit(${PLAFOND_PHOTOS})`)
    expect(route.replaceAll(/\s+/g, ' ')).toContain('15 * 1024 * 1024')
    expect(TAILLE_MAXIMALE).toBe(15 * 1024 * 1024)
  })

  it.each([
    [200, 1, 'ajoutée'], [201, 1, 'ajoutée'], [429, 1, 'cadence'], [401, 1, 'session'], [403, 1, 'refus'], [413, 1, 'taille'],
    [400, TAILLE_MAXIMALE + 1, 'taille'], [400, 1, 'format'], [500, 1, 'serveur'], [503, 1, 'serveur'],
  ] as const)('réponse %i à un fichier de %i octets : %s', (statut, taille, issue) => {
    expect(issueDeLaReponse(statut, taille)).toBe(issue)
  })
})

describe('usePhotosChantier, pour l’écran final', () => {
  const monter = async (surEchecDeLecture = vi.fn()) => {
    const vue = renderHook(() => usePhotosChantier({ artisan, societe: true, toujoursAJour: true, fichierParFichier: true, surEchecDeLecture }))
    await waitFor(() => expect(vue.result.current.chargement).toBe(false))
    return vue.result
  }
  const fichier = (nom: string, taille = 1) => Object.defineProperty(new File(['x'], nom, { type: 'image/jpeg' }), 'size', { value: taille })

  it('demande toujours la liste au serveur, jamais à la copie du navigateur', async () => {
    await monter()
    expect(appels('GET')[0][1]).toMatchObject({ cache: 'no-store' })
  })

  it('une réponse en retard ne remplace pas la liste relue depuis', async () => {
    const photos = await monter()
    let ancienne: (reponse: Response) => void = () => {}
    repondre = () => new Promise((resoudre) => { ancienne = resoudre })
    let premiere: Promise<void> = Promise.resolve()
    act(() => { premiere = photos.current.recharger() })
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
    repondre = () => json({ data: [{ id: 'nouvelle' }] })
    await act(() => photos.current.recharger())
    await act(async () => { ancienne(json({ data: [{ id: 'supprimee' }] })); await premiere })
    expect(photos.current.photos).toEqual([{ id: 'nouvelle' }])
    expect(photos.current.chargement).toBe(false)
  })

  it.each([[403, 'refusée'], [500, 'en échec']])('lecture refusée par un %i : %s, et aucune photo n’est annoncée', async (statut, lecture) => {
    repondre = () => json({ error: 'non' }, statut)
    const surEchec = vi.fn()
    const photos = await monter(surEchec)
    expect(photos.current.lecture).toBe(lecture)
    expect(surEchec).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('relecture en échec : les photos restent, et l’écran sait qu’elles sont affichées', async () => {
    repondre = () => json({ data: [{ id: 'p1' }] })
    const surEchec = vi.fn()
    const photos = await monter(surEchec)
    repondre = () => Promise.reject(new Error('réseau'))
    await act(() => photos.current.recharger())
    expect(photos.current).toMatchObject({ lecture: 'faite', photos: [{ id: 'p1' }] })
    expect(surEchec).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('un fichier en échec n’arrête pas les suivants ; trop lourd, il n’est pas envoyé', async () => {
    const photos = await monter()
    repondre = vi.fn().mockRejectedValueOnce(new Error('réseau')).mockImplementation(() => json({ success: true }))
    let issues: string[] = []
    await act(async () => {
      issues = (await photos.current.envoyer([fichier('a'), fichier('b', TAILLE_MAXIMALE + 1), fichier('c')])).issues.map(({ issue }) => issue)
    })
    expect(issues).toEqual(['réseau', 'taille', 'ajoutée'])
    expect(appels('POST')).toHaveLength(2)
    expect(photos.current.envoi).toBeNull()
  })

  it.each([[401, 'session'], [403, 'interdit'], [404, 'introuvable'], [500, 'refusé']])('geste refusé par un %i : %s', async (statut, issue) => {
    const photos = await monter()
    repondre = () => json({ error: 'non' }, statut)
    expect(await photos.current.supprimer('p1')).toBe(issue)
    expect(await photos.current.rattacher('p1', null)).toBe(issue)
  })
})

describe('useRapportsDesPhotos : relier une photo depuis l’écran final', () => {
  const [A, B] = ['11111111-2222-4333-8444-55555555555a', '11111111-2222-4333-8444-55555555555b']
  const CLE = 'fixit_rapports_fiche-1'
  const enBase = [{ id: A, titre: 'RAP-A', photos: ['p1', 'ailleurs'] }, { id: B, titre: 'RAP-B', photos: [] }]
  const monter = async (surLAppareil: unknown) => {
    localStorage.setItem(CLE, JSON.stringify(surLAppareil))
    repondre = (_adresse, options) => (options?.method === 'POST' ? json({ success: true }) : json({ rapports: enBase }))
    const { result } = renderHook(() => useRapportsDesPhotos({ artisan, societe: true }))
    await waitFor(() => expect(result.current.lecture).toBe('faite'))
    return result
  }
  const photosDe = (liste: ReadonlyArray<{ id: string; linkedPhotoIds?: string[] } | null>) => liste.map((r) => r && [r.id, r.linkedPhotoIds])
  const surLAppareil = () => JSON.parse(localStorage.getItem(CLE) ?? '[]')

  it('garde les photos reliées ailleurs, que la copie de l’appareil ne connaît pas', async () => {
    const lien = await monter([{ id: A, clientName: 'Client', linkedPhotoIds: ['p1'] }, null, { id: B, linkedPhotoIds: [] }])
    let issue = ''
    await act(async () => { issue = await lien.current.relier('p1', B) })
    expect(issue).toBe('fait')
    expect(photosDe(lien.current.rapports)).toEqual([[A, ['ailleurs']], [B, ['p1']]])
    expect(photosDe(surLAppareil())).toEqual([[A, ['ailleurs']], null, [B, ['p1']]])
    expect(surLAppareil()[0]).toMatchObject({ clientName: 'Client' })
    expect(appels('POST').map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
      { table: 'rapports_btp', action: 'update', id: A, data: { photos: ['ailleurs'] } }, { table: 'rapports_btp', action: 'update', id: B, data: { photos: ['p1'] } },
    ])
  })

  it.each([['choisi', [{ id: A }]], ['quitté', [{ id: B }]]])('rapport %s absent de l’appareil : rien n’est écrit, ni ici ni en ligne', async (_nom, locaux) => {
    const lien = await monter(locaux)
    expect(await lien.current.relier('p1', B)).toBe('absent')
    expect(surLAppareil()).toEqual(locaux)
    expect(appels('POST')).toHaveLength(0)
    expect(photosDe(lien.current.rapports)[0]).toEqual([A, ['p1', 'ailleurs']])
  })

  it('copie en ligne refusée : gardé ici ; stockage bloqué : impossible', async () => {
    const lien = await monter([{ id: A }, { id: B }])
    repondre = () => json({ error: 'non' }, 500)
    await act(async () => { expect(await lien.current.relier('p1', null)).toBe('gardé ici') })
    expect(photosDe(surLAppareil())).toEqual([[A, ['ailleurs']], [B, undefined]])
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein') })
    expect(await lien.current.relier('p1', B)).toBe('impossible')
  })

  it('relit la base avant d’écrire : une photo rangée par un collègue depuis l’ouverture reste dans le rapport', async () => {
    const lien = await monter([{ id: A }, { id: B }])
    const depuis = [enBase[0], { ...enBase[1], photos: ['collegue'] }]
    repondre = (_adresse, options) => json(options?.method === 'POST' ? { success: true } : { rapports: depuis })
    await act(async () => { expect(await lien.current.relier('p1', B)).toBe('fait') })
    expect(photosDe(surLAppareil())).toEqual([[A, ['ailleurs']], [B, ['collegue', 'p1']]])
    expect(JSON.parse(String(appels('POST')[1][1]?.body))).toMatchObject({ id: B, data: { photos: ['collegue', 'p1'] } })
  })

  it('base illisible : le lien reste ici sans rien envoyer, et part avec le geste suivant', async () => {
    const lien = await monter([{ id: A }, { id: B }, { id: 'rap_1' }])
    const enMarche = repondre
    repondre = () => json({ error: 'panne' }, 503)
    await act(async () => { expect(await lien.current.relier('p1', B)).toBe('gardé ici') })
    expect(appels('POST')).toHaveLength(0)
    expect(photosDe(surLAppareil())).toEqual([[A, ['ailleurs']], [B, ['p1']], ['rap_1', undefined]])
    repondre = enMarche
    await act(async () => { expect(await lien.current.relier('p2', B)).toBe('fait') })
    expect(appels('POST').map(([, options]) => JSON.parse(String(options?.body)).data.photos)).toEqual([['ailleurs'], ['p1', 'p2']])
    repondre = () => json({ error: 'panne' }, 503)
    // Un rapport qui n'est que sur l'appareil n'a rien à envoyer.
    await act(async () => { expect(await lien.current.relier('p3', 'rap_1')).toBe('fait') })
    expect(appels('POST')).toHaveLength(2)
    expect(surLAppareil()[2]).toEqual({ id: 'rap_1', linkedPhotoIds: ['p3'] })
  })

  it('rapport supprimé depuis l’ouverture : la photo ne quitte pas le sien', async () => {
    const lien = await monter([{ id: A }, { id: B }])
    localStorage.setItem(CLE, JSON.stringify([{ id: A }]))
    repondre = () => json({ rapports: [enBase[0]] })
    expect(await lien.current.relier('p1', B)).toBe('absent')
    expect(surLAppareil()).toEqual([{ id: A }])
  })

  it('sait si le serveur a coupé sa liste, ou ne répond pas', async () => {
    repondre = () => json({ rapports: enBase, plafondsAtteints: { rapports: 500 } })
    const coupee = renderHook(() => useRapportsDesPhotos({ artisan, societe: true }))
    await waitFor(() => expect(coupee.result.current.lecture).toBe('incomplète'))
    repondre = () => json({ error: 'non' }, 503)
    const refusee = renderHook(() => useRapportsDesPhotos({ artisan, societe: true }))
    await waitFor(() => expect(refusee.result.current.lecture).toBe('en échec'))
  })
})

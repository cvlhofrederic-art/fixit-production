// Tests unitaires pour la sync localStorage <-> user_storage.
// Ces tests verifient le contrat critique : aucune cle fixit_* ne doit
// etre perdue lors d'un changement d'appareil ou d'un nettoyage du
// navigateur. C'est la garantie "SaaS pro" reclamee par l'utilisateur.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// storage-sync DOIT s'authentifier via le client applicatif partagé
// (@/lib/supabase, basé sur les cookies SSR), PAS via un client
// @supabase/supabase-js ad hoc qui lit le localStorage et ne voit jamais la
// session en prod → cause racine de la disparition de la base clients.
const mockGetSession = vi.fn()
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: mockGetSession } },
}))

// Garde-fou anti-régression : un client @supabase/supabase-js ad hoc NE voit
// PAS la session (cookies SSR) → getSession renvoie null. Ce stub reproduit le
// comportement réel ; si le code y retombe, les tests échouent au lieu de
// masquer le bug avec une fausse session en mémoire.
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
  }),
}))

// Mock fetch global pour intercepter les appels API. On capture le fetch
// d'origine pour le restaurer en afterEach : avec isolate:false (vitest.config)
// ce remplacement global fuiterait sinon vers les autres fichiers du même fork.
const originalFetch = globalThis.fetch
const mockFetch = vi.fn()
;(globalThis as unknown as { fetch: typeof fetch }).fetch = mockFetch as unknown as typeof fetch

// Helpers
const FAKE_TOKEN = 'fake-jwt-token-for-tests'
const COMPTE_DE_TEST = '550e8400-e29b-41d4-a716-446655440000'
const validSession = () => ({ data: { session: { access_token: FAKE_TOKEN } } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules() // reimport propre du module a chaque test (le singleton `installed`)
  mockGetSession.mockResolvedValue(validSession())
  // Par défaut le serveur ne détient rien (GET) et accepte tout (POST, DELETE). Une réponse neuve à chaque appel :
  // le corps d'une Response ne se lit qu'une fois. Une réponse sans `entries` n'est plus tenue pour un serveur vide.
  // Espace vide : comme la route, la réponse donne les identifiants du compte, sans lesquels « tout envoyer » ne
  // recopie rien (relecture du 15/11/2026).
  mockFetch.mockImplementation(async (_url: unknown, init?: RequestInit) =>
    new Response(JSON.stringify(!init?.method || init.method === 'GET' ? { entries: {}, identifiants: [COMPTE_DE_TEST] } : { success: true }), { status: 200 }))
  ;(globalThis as unknown as { fetch: typeof fetch }).fetch = mockFetch as unknown as typeof fetch
  if (typeof window !== 'undefined') {
    window.localStorage.clear()
  }
})

afterEach(async () => {
  // Débranche le miroir du module chargé par le test : minuteurs arrêtés, plus aucune écriture interceptée.
  ;(await import('@/lib/storage-sync')).reinitialiserMiroirPourTests()
  // vitest.config a `isolate: false` (pool forks) : le patch posé par
  // installStorageSync() sur window.localStorage fuite vers les autres fichiers
  // du même fork (module non ré-isolé), et sa closure capture ce mock
  // @/lib/supabase. Pour qu'aucune écriture fixit_* d'un fichier sans rapport
  // (ex. tests syndic-v54) ne déclenche un POST /api/user-storage parasite
  // capturé par leurs spies fetch, on neutralise le token : sans token,
  // flushNow() sort avant tout fetch. Plus fiable que de défaire le patch
  // localStorage (le proxy Storage de jsdom rend delete/réassignation peu sûrs).
  mockGetSession.mockResolvedValue({ data: { session: null } })
  // Restaure le fetch d'origine pour ne pas le laisser fuiter (les tests
  // syndic-v54 inspectent fetchSpy.mock.calls[0] et sont sensibles à tout
  // appel parasite / mock résiduel).
  ;(globalThis as unknown as { fetch: typeof fetch }).fetch = originalFetch
})

describe('storage-sync — hydratation', () => {
  it('hydrate restaure le localStorage depuis la DB', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({
        entries: {
          fixit_absences_abc: [{ date: '2026-01-15', motif: 'CP' }],
          fixit_modules_artisan_abc: ['planning', 'devis'],
        },
      }), { status: 200 })
    )

    const { hydrateStorageFromServer } = await import('@/lib/storage-sync')
    const result = await hydrateStorageFromServer()

    expect(result.count).toBe(2)
    expect(JSON.parse(window.localStorage.getItem('fixit_absences_abc')!))
      .toEqual([{ date: '2026-01-15', motif: 'CP' }])
    expect(JSON.parse(window.localStorage.getItem('fixit_modules_artisan_abc')!))
      .toEqual(['planning', 'devis'])
  })

  it('restauration qui rapporte des valeurs : la page en est prévenue (réglages affichés relus) ; rien rapporté, rien', async () => {
    const { EVENEMENT_STOCKAGE_RESTAURE } = await import('@/lib/storage-sync-evenement')
    const prevenue = vi.fn()
    window.addEventListener(EVENEMENT_STOCKAGE_RESTAURE, prevenue)
    try {
      mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
        entries: { [`fixit_design_pro_${COMPTE_DE_TEST}`]: 'retro' },
      }), { status: 200 }))
      const { hydrateStorageFromServer } = await import('@/lib/storage-sync')
      expect((await hydrateStorageFromServer()).count).toBe(1)
      expect(window.localStorage.getItem(`fixit_design_pro_${COMPTE_DE_TEST}`)).toBe('retro')
      expect(prevenue).toHaveBeenCalledTimes(1)
      // Serveur vide : rien de rapporté, rien à relire.
      expect((await hydrateStorageFromServer()).count).toBe(0)
      expect(prevenue).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener(EVENEMENT_STOCKAGE_RESTAURE, prevenue)
    }
  })

  it('hydrate ne fait rien si pas de session', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null } })
    const { hydrateStorageFromServer } = await import('@/lib/storage-sync')
    const result = await hydrateStorageFromServer()
    expect(result.count).toBe(0)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('hydrate tolere une erreur reseau sans planter', async () => {
    mockFetch.mockRejectedValueOnce(new Error('network error'))
    const { hydrateStorageFromServer } = await import('@/lib/storage-sync')
    const result = await hydrateStorageFromServer()
    expect(result.count).toBe(0)
  })
})

// Relecture du 14/11/2026 : « tout envoyer » porte lui-même ses conditions. Il ne part qu'après une restauration qui a
// trouvé le serveur vide : les tests la font d'abord, comme Providers.
describe('storage-sync — push initial', () => {
  it('pushAllLocalToServer envoie toutes les cles fixit_* en batch', async () => {
    window.localStorage.setItem('fixit_absences_abc', JSON.stringify([{ date: '2026-01-15' }]))
    window.localStorage.setItem('fixit_modules_artisan_abc', JSON.stringify(['planning']))
    window.localStorage.setItem('autre_app_state', 'should not be synced')
    // Flag de migration : ignore par shouldSync
    window.localStorage.setItem('fixit_user_storage_migrated_v1', 'flag')

    const { hydrateStorageFromServer, pushAllLocalToServer } = await import('@/lib/storage-sync')
    await hydrateStorageFromServer()
    await pushAllLocalToServer()

    const postCall = mockFetch.mock.calls.find(c => c[1]?.method === 'POST')
    expect(postCall).toBeDefined()
    const body = JSON.parse(postCall![1].body as string)
    const keys = body.entries.map((e: { key: string }) => e.key)
    expect(keys).toContain('fixit_absences_abc')
    expect(keys).toContain('fixit_modules_artisan_abc')
    expect(keys).not.toContain('autre_app_state')
    expect(keys).not.toContain('fixit_user_storage_migrated_v1')
  })

  it('pushAllLocalToServer ignore les cles depassant la taille max', async () => {
    // jsdom plafonne le localStorage a 5 MB ; on mock localStorage pour
    // simuler une cle trop volumineuse sans heurter le quota du runtime.
    const hugeJson = JSON.stringify({ data: 'x'.repeat(5_500_000) })
    const fakeStore = new Map<string, string>([
      ['fixit_huge_data_abc', hugeJson],
      ['fixit_normal_abc', 'ok'],
    ])
    const proxy: Storage = {
      get length() { return fakeStore.size },
      key: (i: number) => Array.from(fakeStore.keys())[i] ?? null,
      getItem: (k: string) => fakeStore.get(k) ?? null,
      setItem: (k: string, v: string) => { fakeStore.set(k, v) },
      removeItem: (k: string) => { fakeStore.delete(k) },
      clear: () => { fakeStore.clear() },
    }
    Object.defineProperty(window, 'localStorage', { value: proxy, configurable: true })

    const { hydrateStorageFromServer, pushAllLocalToServer } = await import('@/lib/storage-sync')
    await hydrateStorageFromServer()
    await pushAllLocalToServer()

    const postCall = mockFetch.mock.calls.find(c => c[1]?.method === 'POST')
    expect(postCall).toBeDefined()
    const body = JSON.parse(postCall![1].body as string)
    const keys = body.entries.map((e: { key: string }) => e.key)
    expect(keys).toContain('fixit_normal_abc')
    expect(keys).not.toContain('fixit_huge_data_abc')
  })
})

describe('storage-sync — interception localStorage', () => {
  it("installStorageSync mirror chaque setItem fixit_* vers l'API", async () => {
    const { installStorageSync, hydrateStorageFromServer } = await import('@/lib/storage-sync')
    installStorageSync()
    // Comme Providers : la restauration d'abord. Rien ne part tant qu'elle n'a pas réussi (audit du 11/11/2026).
    await hydrateStorageFromServer()

    window.localStorage.setItem('fixit_test_key', JSON.stringify({ foo: 'bar' }))

    // Le debounce est de 1 500 ms (lot 8 Sentry)
    await new Promise(r => setTimeout(r, 1700))

    const postCalls = mockFetch.mock.calls.filter(c => c[1]?.method === 'POST')
    expect(postCalls.length).toBeGreaterThan(0)
    const body = JSON.parse(postCalls[0][1].body as string)
    expect(body.entries[0].key).toBe('fixit_test_key')
    expect(body.entries[0].value).toEqual({ foo: 'bar' })
  })

  it("installStorageSync n'envoie pas les cles non-fixit", async () => {
    const { installStorageSync, hydrateStorageFromServer } = await import('@/lib/storage-sync')
    installStorageSync()
    await hydrateStorageFromServer()

    window.localStorage.setItem('autre_app', 'value')
    window.localStorage.setItem('sb-auth-token', 'token-secret')

    await new Promise(r => setTimeout(r, 1700))

    const postCalls = mockFetch.mock.calls.filter(c => c[1]?.method === 'POST')
    expect(postCalls.length).toBe(0)
  })
})

describe('storage-sync — authentification via cookies SSR (régression base clients)', () => {
  it('flush utilise le token du client applicatif partagé (Bearer)', async () => {
    // Session présente côté client applicatif (cookies) — le seul endroit où
    // elle existe en prod. Le flush doit récupérer CE token, pas null.
    window.localStorage.setItem('fixit_clients_abc', JSON.stringify([{ id: 1, name: 'X' }]))

    const { hydrateStorageFromServer, pushAllLocalToServer } = await import('@/lib/storage-sync')
    await hydrateStorageFromServer()
    await pushAllLocalToServer()

    const postCall = mockFetch.mock.calls.find(c => c[1]?.method === 'POST')
    expect(postCall).toBeDefined()
    expect((postCall![1].headers as Record<string, string>).Authorization).toBe(`Bearer ${FAKE_TOKEN}`)
  })
})

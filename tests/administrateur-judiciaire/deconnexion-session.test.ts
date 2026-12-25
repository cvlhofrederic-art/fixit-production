import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Fermeture de session du module avec le VRAI client Supabase (seul le réseau est simulé) : le message d'échec dit que
 * la session est toujours ouverte ; il faut donc que le client la garde quand le serveur est injoignable, et qu'il
 * l'efface de ce navigateur quand elle est fermée. Session fictive.
 */

const { supabase } = await import('@/lib/supabase')
const { fermerSession } = await import('@/lib/administrateur-judiciaire/deconnexion')

/** Nom du cookie de session : celui de @supabase/ssr, d'après l'adresse du projet (fictive en test). */
const COOKIE = `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co').hostname.split('.')[0]}-auth-token`
const UTILISATEUR = '00000000-0000-4000-8000-00000000000a'
const base64url = (valeur: unknown) => Buffer.from(JSON.stringify(valeur)).toString('base64url')

function poserSession(secondesRestantes = 3600): void {
  const expiration = Math.floor(Date.now() / 1000) + secondesRestantes
  const jeton = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: UTILISATEUR, exp: expiration })}.${base64url('signature fictive')}`
  const session = { access_token: jeton, refresh_token: 'jeton-fictif', token_type: 'bearer', expires_in: 3600, expires_at: expiration, user: { id: UTILISATEUR, app_metadata: { role: 'syndic' }, user_metadata: {}, aud: 'authenticated' } }
  document.cookie = `${COOKIE}=base64-${base64url(session)}; path=/`
}

const sessionLue = async () => (await supabase.auth.getSession()).data.session?.user.id ?? null

let navigations: string[] = []
let descripteurLocation: PropertyDescriptor | undefined
const reseau = vi.fn()

beforeEach(() => {
  navigations = []
  reseau.mockReset()
  vi.stubGlobal('fetch', reseau)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  poserSession()
  descripteurLocation = Object.getOwnPropertyDescriptor(window, 'location')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { pathname: '/fr/administrateur-judiciaire/', hash: '', search: '', replace: (destination: string) => navigations.push(destination) },
  })
})

afterEach(() => {
  if (descripteurLocation) Object.defineProperty(window, 'location', descripteurLocation)
  document.cookie = `${COOKIE}=; path=/; max-age=0`
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fermerSession, avec le vrai client Supabase', () => {
  it('session fermée : le serveur ne ferme que cette session (scope local), le cookie est effacé, puis la page de connexion', async () => {
    reseau.mockResolvedValue(new Response(null, { status: 204 }))
    expect(await sessionLue()).toBe(UTILISATEUR)
    expect(await fermerSession()).toBe(true)
    expect(reseau.mock.calls.map(([adresse]) => String(adresse))).toEqual([expect.stringMatching(/\/auth\/v1\/logout\?scope=local$/)])
    expect(document.cookie).not.toContain(COOKIE)
    expect(await sessionLue()).toBeNull()
    expect(navigations).toEqual(['/fr/syndic/login/'])
  })

  it('session déjà fermée côté serveur (401) : elle est effacée de ce navigateur, puis la page de connexion', async () => {
    reseau.mockResolvedValue(new Response('{"code":"session_not_found","message":"refus fictif"}', { status: 401 }))
    expect(await fermerSession()).toBe(true)
    expect(document.cookie).not.toContain(COOKIE)
    expect(navigations).toEqual(['/fr/syndic/login/'])
  })

  it('jeton expiré que le serveur refuse de renouveler : le client efface la session et l’annonce (ChargeurApplication vide et recharge alors la page)', async () => {
    const annonces: string[] = []
    const { data } = supabase.auth.onAuthStateChange((evenement) => void annonces.push(evenement))
    poserSession(-60)
    reseau.mockResolvedValue(new Response('{"code":"refresh_token_not_found","message":"refus fictif"}', { status: 400 }))
    await fermerSession()
    data.subscription.unsubscribe()
    expect(annonces).toContain('SIGNED_OUT')
    expect(document.cookie).not.toContain(COOKIE)
    expect(await sessionLue()).toBeNull()
  })

  it.each([
    ['réseau coupé', () => reseau.mockRejectedValue(new TypeError('Failed to fetch'))],
    ['serveur en panne', () => reseau.mockResolvedValue(new Response('{}', { status: 503 }))],
  ])('%s : la session reste ouverte et la page ne change pas', async (_nom, simuler) => {
    simuler()
    expect(await fermerSession()).toBe(false)
    expect(document.cookie).toContain(COOKIE)
    expect(await sessionLue()).toBe(UTILISATEUR)
    expect(navigations).toEqual([])
  })

  it('l’échec est journalisé par le seul nom de l’erreur', async () => {
    reseau.mockRejectedValue(new TypeError('Failed to fetch'))
    await fermerSession()
    expect(vi.mocked(console.warn).mock.calls).toEqual([['VitFix · déconnexion impossible :', 'AuthRetryableFetchError']])
  })
})

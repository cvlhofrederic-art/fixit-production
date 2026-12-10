// tests/lib/vitfixsignal-lire-json-borne.test.ts
//
// Vitfix Signal : lireJsonBorneQr (lib/vitfixsignal/serveur.ts), le lecteur borné des corps JSON des routes publiques du
// constat. Vague de correction du lot 1 (10/12/2026) : l'annulation du flux, à la limite franchie, peut être rejetée
// (flux déjà en erreur, connexion coupée) ; le corps est quand même « trop lourd » (413), jamais « invalide » (400).

import { describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { lireJsonBorneQr } = await import('@/lib/vitfixsignal/serveur')

const octets = (texte: string) => new TextEncoder().encode(texte)

/** Requête dont le corps rend ces morceaux un à un, sans Content-Length ; `annuler` : ce que fait cancel(). */
function requete(morceaux: Uint8Array[], annuler: () => Promise<void> = async () => {}) {
  let rang = 0
  const lecteur = {
    read: vi.fn(async () => (rang < morceaux.length ? { done: false as const, value: morceaux[rang++] } : { done: true as const, value: undefined })),
    cancel: vi.fn(annuler),
  }
  const faux = { headers: new Headers(), body: { getReader: () => lecteur } }
  return { requete: faux as unknown as Request, lecteur }
}

describe('lireJsonBorneQr', () => {
  it('corps sous la limite, en plusieurs morceaux → la valeur lue', async () => {
    const { requete: r, lecteur } = requete([octets('{"a":'), octets('"é"}')])
    expect(await lireJsonBorneQr(r, 100)).toEqual({ trop: false, corps: { a: 'é' } })
    expect(lecteur.cancel).not.toHaveBeenCalled()
  })

  it('limite franchie → trop lourd ; flux annulé, lecture arrêtée au morceau qui la franchit', async () => {
    const { requete: r, lecteur } = requete([octets('x'.repeat(60)), octets('x'.repeat(60)), octets('x'.repeat(60))])
    expect(await lireJsonBorneQr(r, 100)).toEqual({ trop: true })
    expect(lecteur.read).toHaveBeenCalledTimes(2)
    expect(lecteur.cancel).toHaveBeenCalledTimes(1)
  })

  it('limite franchie et annulation du flux rejetée → trop lourd quand même (413, jamais 400)', async () => {
    const { requete: r, lecteur } = requete([octets('x'.repeat(200))], async () => { throw new TypeError('flux déjà en erreur') })
    expect(await lireJsonBorneQr(r, 100)).toEqual({ trop: true })
    expect(lecteur.cancel).toHaveBeenCalledTimes(1)
  })

  it('annulation du flux qui lève aussitôt (sans promesse) → trop lourd quand même', async () => {
    const { requete: r } = requete([octets('x'.repeat(200))], (() => { throw new TypeError('flux verrouillé') }) as () => Promise<void>)
    expect(await lireJsonBorneQr(r, 100)).toEqual({ trop: true })
  })

  it('Content-Length annoncé au-delà de la limite → trop lourd sans lecture', async () => {
    const { requete: r, lecteur } = requete([octets('{}')])
    r.headers.set('content-length', '101')
    expect(await lireJsonBorneQr(r, 100)).toEqual({ trop: true })
    expect(lecteur.read).not.toHaveBeenCalled()
  })

  it('flux interrompu pendant la lecture, ou JSON invalide → corps null (400 à la validation), inchangé', async () => {
    const casse = requete([])
    casse.lecteur.read.mockRejectedValueOnce(new TypeError('connexion coupée'))
    expect(await lireJsonBorneQr(casse.requete, 100)).toEqual({ trop: false, corps: null })
    expect(await lireJsonBorneQr(requete([octets('pas du json')]).requete, 100)).toEqual({ trop: false, corps: null })
    expect(await lireJsonBorneQr({ headers: new Headers(), body: null } as unknown as Request, 100)).toEqual({ trop: false, corps: null })
  })
})

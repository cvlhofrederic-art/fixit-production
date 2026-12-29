import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHEMIN_MODELE_CONSTAT_DDE, chargerModeleConstatDde, oublierModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'

// Seule requête de l'outil : le modèle, fichier statique, chargé une fois, sans donnée (relecture du 07/12/2026).

const octets = new Uint8Array([37, 80, 68, 70]).buffer
let appels: Array<{ url: unknown; init: RequestInit | undefined }> = []

beforeEach(() => {
  appels = []
  oublierModeleConstatDde()
})
afterEach(() => vi.unstubAllGlobals())

const simulerFetch = (reponses: Array<() => Promise<Response>>) => {
  vi.stubGlobal('fetch', vi.fn((url: unknown, init?: RequestInit) => {
    appels.push({ url, init })
    const suivante = reponses.shift()
    if (!suivante) throw new Error('appel inattendu')
    return suivante()
  }))
}

describe('constat dégât des eaux : chargement du modèle', () => {
  it('fichier statique du site, sans paramètre, sans cookie, sans adresse d’origine, sans corps', async () => {
    simulerFetch([() => Promise.resolve(new Response(octets))])
    const modele = await chargerModeleConstatDde()
    expect(new Uint8Array(modele)).toEqual(new Uint8Array(octets))
    expect(appels).toHaveLength(1)
    expect(appels[0].url).toBe(CHEMIN_MODELE_CONSTAT_DDE)
    expect(CHEMIN_MODELE_CONSTAT_DDE).toMatch(/^\/modeles\/[a-z-]+\.pdf$/)
    expect(appels[0].init).toEqual({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' })
  })

  it('chargé une seule fois par page', async () => {
    simulerFetch([() => Promise.resolve(new Response(octets))])
    const [a, b] = await Promise.all([chargerModeleConstatDde(), chargerModeleConstatDde()])
    await chargerModeleConstatDde()
    expect(a).toBe(b)
    expect(appels).toHaveLength(1)
  })

  it('échec (réponse 404 ou réseau) : un code sans donnée, et l’appel suivant réessaie', async () => {
    simulerFetch([
      () => Promise.resolve(new Response('absent', { status: 404 })),
      () => Promise.reject(new TypeError('Failed to fetch https://exemple.test/?secret')),
      () => Promise.resolve(new Response(octets)),
    ])
    await expect(chargerModeleConstatDde()).rejects.toThrow(/^modele_indisponible$/)
    await expect(chargerModeleConstatDde()).rejects.toThrow(/^modele_indisponible$/)
    await expect(chargerModeleConstatDde()).resolves.toBeInstanceOf(ArrayBuffer)
    expect(appels).toHaveLength(3)
  })

  it('le fichier du dépôt est le modèle d’origine, inchangé', async () => {
    const { createHash } = await import('node:crypto')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const fichier = readFileSync(join(process.cwd(), 'public', CHEMIN_MODELE_CONSTAT_DDE))
    expect(createHash('sha256').update(fichier).digest('hex')).toBe('5c604a36ab00e26e657f2072a06a443fabc4664c62aa331b2c027948347c8a2f')
  })
})

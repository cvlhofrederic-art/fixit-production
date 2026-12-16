import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Changer de mode n'efface plus rien (décision du 16/12/2026 du responsable du projet ; note de sécurité du 20/11/2026,
 * point 3 A et B, partie 8 n° 19). « Restaurer la démonstration » n'existe qu'en démonstration et ne remet à zéro que la
 * base de démonstration du compte. La base des données réelles ne se vide par aucune fonction. Identifiants fictifs.
 */

const rechargerPage = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/recharger', () => ({ rechargerPage: () => rechargerPage() }))

const COMPTE = '00000000-0000-4000-8000-00000000000a'
const CLE_MODE = 'vitfix.aj.mode.v2'

async function ouvrirPage(mode: 'reel' | 'demo') {
  vi.resetModules()
  localStorage.setItem(CLE_MODE, mode)
  const base = await import('@/lib/administrateur-judiciaire/db/base-active')
  const empreinte = await base.empreinteCompte(COMPTE)
  base.fixerBaseActive({ nom: base.nomBaseLocale(mode, empreinte), empreinte })
  const { ajDb } = await import('@/lib/administrateur-judiciaire/db/schema')
  return { ajDb, ...(await import('@/lib/administrateur-judiciaire/db/reset')) }
}

afterEach(async () => {
  rechargerPage.mockClear()
  localStorage.clear()
  for (const nom of await Dexie.getDatabaseNames()) await Dexie.delete(nom)
})

describe('changement de mode', () => {
  it('passer aux données réelles : mode enregistré, page rechargée, base de démonstration intacte', async () => {
    const demo = await ouvrirPage('demo')
    await demo.ajDb.table('lots').put({ id: 'saisie-en-demonstration' })
    demo.passerEnModeReel()
    expect(localStorage.getItem(CLE_MODE)).toBe('reel')
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    expect(await demo.ajDb.table('lots').count()).toBe(1)
  })

  it('revenir à la démonstration : mode enregistré, page rechargée, base réelle intacte', async () => {
    const reel = await ouvrirPage('reel')
    await reel.ajDb.table('lots').put({ id: 'lot-fictif' })
    reel.revenirALaDemonstration()
    expect(localStorage.getItem(CLE_MODE)).toBe('demo')
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    expect(await reel.ajDb.table('lots').count()).toBe(1)
  })

  it('clé de mode perdue (note de sécurité, partie 8 n° 19) : la base réelle reste intacte, la démonstration s’ouvre à part', async () => {
    const reel = await ouvrirPage('reel')
    await reel.ajDb.table('lots').put({ id: 'lot-fictif' })
    reel.ajDb.close()
    localStorage.removeItem(CLE_MODE)
    vi.resetModules()
    const { lireModeStocke } = await import('@/lib/administrateur-judiciaire/mode')
    const demo = await ouvrirPage(lireModeStocke())
    expect(demo.ajDb.name).toMatch(/^vitfix-aj-demo-/)
    expect(await demo.ajDb.table('lots').count()).toBe(0)
    demo.passerEnModeReel()
    demo.ajDb.close()
    const retour = await ouvrirPage('reel')
    expect(await retour.ajDb.table('lots').count()).toBe(1)
  })
  it('la clé de mode de l’ancien code (« vitfix.aj.mode ») n’est ni lue ni écrite : un retour à l’ancien code retrouve son mode', async () => {
    const CLE_ANCIENNE = 'vitfix.aj.mode'
    localStorage.setItem(CLE_ANCIENNE, 'reel')
    vi.resetModules()
    localStorage.removeItem(CLE_MODE)
    const mode = await import('@/lib/administrateur-judiciaire/mode')
    expect(mode.CLE_STOCKAGE_MODE).not.toBe(CLE_ANCIENNE)
    expect(mode.lireModeStocke()).toBe('demo')
    expect(mode.MODE_ACTIF).toBe('demo')
    const demo = await ouvrirPage('demo')
    demo.passerEnModeReel()
    demo.revenirALaDemonstration()
    expect(localStorage.getItem(CLE_MODE)).toBe('demo')
    expect(localStorage.getItem(CLE_ANCIENNE)).toBe('reel')
  })
})

describe('remise à zéro', () => {
  it('restaurer la démonstration : seule la base de démonstration du compte est vidée, puis la page est rechargée', async () => {
    const reel = await ouvrirPage('reel')
    await reel.ajDb.table('lots').put({ id: 'lot-fictif' })
    reel.ajDb.close()
    const demo = await ouvrirPage('demo')
    await demo.ajDb.table('lots').put({ id: 'saisie-en-demonstration' })
    await demo.restaurerDemonstration()
    expect(await demo.ajDb.table('lots').count()).toBe(0)
    expect(rechargerPage).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(CLE_MODE)).toBe('demo')
    demo.ajDb.close()
    const retour = await ouvrirPage('reel')
    expect(await retour.ajDb.table('lots').count()).toBe(1)
  })

  it('en mode réel : « restaurer la démonstration » et viderBaseLocale sont refusés, rien n’est effacé ni rechargé', async () => {
    const reel = await ouvrirPage('reel')
    await reel.ajDb.table('lots').put({ id: 'lot-fictif' })
    await expect(reel.restaurerDemonstration()).rejects.toThrow(/données réelles/)
    await expect(reel.viderBaseLocale()).rejects.toThrow(/données réelles/)
    expect(await reel.ajDb.table('lots').count()).toBe(1)
    expect(rechargerPage).not.toHaveBeenCalled()
  })

  it('une base de données réelles ouverte alors que le mode enregistré est « démonstration » n’est pas vidée non plus', async () => {
    const reel = await ouvrirPage('reel')
    await reel.ajDb.table('lots').put({ id: 'lot-fictif' })
    localStorage.setItem(CLE_MODE, 'demo')
    await expect(reel.viderBaseLocale()).rejects.toThrow(/données réelles/)
    expect(await reel.ajDb.table('lots').count()).toBe(1)
  })
})

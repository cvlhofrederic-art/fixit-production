import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Une base locale par compte et par mode (décision du 16/12/2026 du responsable du projet ; note de sécurité du
 * 20/11/2026, point 3 A et partie 8 n° 7). Le nom vient d'une empreinte SHA-256 de l'identifiant du compte : l'identifiant
 * lui-même n'y figure jamais. L'ancienne base commune n'est ni ouverte, ni copiée, ni supprimée. Identifiants fictifs.
 */

const COMPTE_A = '00000000-0000-4000-8000-00000000000a'
const COMPTE_B = '00000000-0000-4000-8000-00000000000b'

type BaseActive = typeof import('@/lib/administrateur-judiciaire/db/base-active')
const chargerBaseActive = (): Promise<BaseActive> => import('@/lib/administrateur-judiciaire/db/base-active')

beforeEach(() => {
  vi.resetModules()
})

afterEach(async () => {
  for (const nom of await Dexie.getDatabaseNames()) await Dexie.delete(nom)
})

describe('nom de la base locale', () => {
  it('empreinte : 32 caractères hexadécimaux, stable, différente d’un compte à l’autre, sans l’identifiant', async () => {
    const { empreinteCompte } = await chargerBaseActive()
    const a = await empreinteCompte(COMPTE_A)
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(await empreinteCompte(COMPTE_A)).toBe(a)
    expect(await empreinteCompte(COMPTE_B)).not.toBe(a)
    expect(a).not.toContain(COMPTE_A.replaceAll('-', '').slice(0, 8))
  })

  it('un nom par compte et par mode', async () => {
    const { empreinteCompte, nomBaseLocale } = await chargerBaseActive()
    const a = await empreinteCompte(COMPTE_A)
    const b = await empreinteCompte(COMPTE_B)
    expect(nomBaseLocale('reel', a)).toBe(`vitfix-aj-reel-${a}`)
    expect(nomBaseLocale('demo', a)).toBe(`vitfix-aj-demo-${a}`)
    expect(nomBaseLocale('reel', b)).not.toBe(nomBaseLocale('reel', a))
    expect(nomBaseLocale('reel', a)).not.toContain(COMPTE_A)
  })

  it('sans base fixée (tests seulement) : « vitfix-aj-sans-compte », jamais l’ancienne base commune', async () => {
    const { nomBaseActive, baseActive, NOM_BASE_ANCIENNE } = await chargerBaseActive()
    expect(baseActive()).toBeNull()
    expect(nomBaseActive()).toBe('vitfix-aj-sans-compte')
    const { ajDb } = await import('@/lib/administrateur-judiciaire/db/schema')
    expect(ajDb.name).toBe('vitfix-aj-sans-compte')
    expect(NOM_BASE_ANCIENNE).toBe('vitfix-administrateur-judiciaire')
  })

  it('base fixée avant le chargement du schéma : ajDb porte ce nom ; la fixer deux fois sous un autre nom est refusé', async () => {
    const { empreinteCompte, nomBaseLocale, fixerBaseActive, baseActive } = await chargerBaseActive()
    const empreinte = await empreinteCompte(COMPTE_A)
    const nom = nomBaseLocale('reel', empreinte)
    fixerBaseActive({ nom, empreinte })
    fixerBaseActive({ nom, empreinte })
    expect(baseActive()).toEqual({ nom, empreinte })
    const { ajDb } = await import('@/lib/administrateur-judiciaire/db/schema')
    expect(ajDb.name).toBe(nom)
    expect(() => fixerBaseActive({ nom: nomBaseLocale('demo', empreinte), empreinte })).toThrow(/déjà fixée/)
  })
})

describe('cloisonnement', () => {
  async function ouvrir(compte: string, mode: 'demo' | 'reel') {
    vi.resetModules()
    const base = await chargerBaseActive()
    const empreinte = await base.empreinteCompte(compte)
    base.fixerBaseActive({ nom: base.nomBaseLocale(mode, empreinte), empreinte })
    return (await import('@/lib/administrateur-judiciaire/db/schema')).ajDb
  }

  it('une ligne écrite dans la base d’un compte est absente de celle d’un autre compte et de l’autre mode', async () => {
    const baseA = await ouvrir(COMPTE_A, 'reel')
    await baseA.table('cabinets').put({ id: 'cab-fictif', nom: 'Cabinet fictif' })
    baseA.close()
    const baseB = await ouvrir(COMPTE_B, 'reel')
    expect(await baseB.table('cabinets').count()).toBe(0)
    baseB.close()
    const demoA = await ouvrir(COMPTE_A, 'demo')
    expect(await demoA.table('cabinets').count()).toBe(0)
    demoA.close()
    const encoreA = await ouvrir(COMPTE_A, 'reel')
    expect(await encoreA.table('cabinets').count()).toBe(1)
    encoreA.close()
  })

  it('l’ancienne base commune n’est ni ouverte, ni modifiée, ni supprimée (retour arrière possible)', async () => {
    const { NOM_BASE_ANCIENNE } = await chargerBaseActive()
    const ancienne = new Dexie(NOM_BASE_ANCIENNE)
    ancienne.version(1).stores({ cabinets: 'id' })
    await ancienne.table('cabinets').put({ id: 'ancien', nom: 'Cabinet fictif' })
    ancienne.close()
    const base = await ouvrir(COMPTE_A, 'reel')
    await base.table('cabinets').put({ id: 'nouveau', nom: 'Cabinet fictif' })
    expect(await base.table('cabinets').toArray()).toEqual([{ id: 'nouveau', nom: 'Cabinet fictif' }])
    base.close()
    expect(await Dexie.exists(NOM_BASE_ANCIENNE)).toBe(true)
    const relue = new Dexie(NOM_BASE_ANCIENNE)
    relue.version(1).stores({ cabinets: 'id' })
    expect(await relue.table('cabinets').toArray()).toEqual([{ id: 'ancien', nom: 'Cabinet fictif' }])
    relue.close()
  })
})

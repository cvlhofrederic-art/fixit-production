import { describe, expect, it, vi } from 'vitest'
import { demanderStockagePersistant, lireStockagePersistant } from '@/lib/administrateur-judiciaire/db/stockage-persistant'

/**
 * Stockage persistant demandé au navigateur en mode données réelles (décision du 16/12/2026 du responsable du projet ;
 * note de sécurité du 20/11/2026, point 5 C). Il réduit le risque d'éviction de la base locale, sans le supprimer.
 */

const stockage = (persiste: boolean, accord: boolean) => ({
  persisted: vi.fn(async () => persiste),
  persist: vi.fn(async () => accord),
})

describe('demanderStockagePersistant', () => {
  it('démonstration : rien n’est demandé', async () => {
    const s = stockage(false, true)
    expect(await demanderStockagePersistant('demo', s)).toBeNull()
    expect(s.persisted).not.toHaveBeenCalled()
    expect(s.persist).not.toHaveBeenCalled()
  })

  it('mode réel, déjà persistant : accordé, sans nouvelle demande', async () => {
    const s = stockage(true, false)
    expect(await demanderStockagePersistant('reel', s)).toBe('accorde')
    expect(s.persist).not.toHaveBeenCalled()
  })

  it('mode réel : accordé ou refusé selon la réponse du navigateur', async () => {
    expect(await demanderStockagePersistant('reel', stockage(false, true))).toBe('accorde')
    expect(await demanderStockagePersistant('reel', stockage(false, false))).toBe('refuse')
  })

  it('navigateur sans cette fonction, ou qui lève une erreur : indisponible, sans exception', async () => {
    expect(await demanderStockagePersistant('reel', undefined)).toBe('indisponible')
    const enPanne = { persisted: vi.fn(async () => false), persist: vi.fn(async () => Promise.reject(new Error('refus'))) }
    expect(await demanderStockagePersistant('reel', enPanne)).toBe('indisponible')
  })
})

describe('lireStockagePersistant', () => {
  it('lit l’état sans rien demander', async () => {
    const s = stockage(true, false)
    expect(await lireStockagePersistant(s)).toBe('accorde')
    const refuse = stockage(false, true)
    expect(await lireStockagePersistant(refuse)).toBe('refuse')
    expect(refuse.persist).not.toHaveBeenCalled()
    expect(await lireStockagePersistant(undefined)).toBe('indisponible')
  })
})

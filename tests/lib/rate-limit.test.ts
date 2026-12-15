import { describe, it, expect } from 'vitest'
import { checkRateLimit, rateLimitDisponible } from '@/lib/rate-limit'

describe('Rate Limiting', () => {
  it('should allow requests within limit', async () => {
    const id = `test_${Date.now()}_1`
    expect(await checkRateLimit(id, 5, 60000)).toBe(true)
    expect(await checkRateLimit(id, 5, 60000)).toBe(true)
    expect(await checkRateLimit(id, 5, 60000)).toBe(true)
  })

  it('should block requests exceeding limit', async () => {
    const id = `test_${Date.now()}_2`
    for (let i = 0; i < 3; i++) await checkRateLimit(id, 3, 60000)
    expect(await checkRateLimit(id, 3, 60000)).toBe(false)
  })

  it('should use different windows per identifier', async () => {
    const id1 = `test_${Date.now()}_3a`
    const id2 = `test_${Date.now()}_3b`
    for (let i = 0; i < 3; i++) await checkRateLimit(id1, 3, 60000)
    expect(await checkRateLimit(id1, 3, 60000)).toBe(false)
    expect(await checkRateLimit(id2, 3, 60000)).toBe(true)
  })

  // 07/12/2026 : lecture sans consommation (jeton pris seulement après la réussite d'une tâche).
  it('rateLimitDisponible : lit sans consommer ; faux une fois la limite atteinte', async () => {
    const id = `test_${Date.now()}_4`
    for (let i = 0; i < 5; i++) expect(await rateLimitDisponible(id, 1, 60000)).toBe(true)
    // Aucune des cinq lectures n'a pris le jeton : il est encore là.
    expect(await checkRateLimit(id, 1, 60000)).toBe(true)
    expect(await rateLimitDisponible(id, 1, 60000)).toBe(false)
    expect(await checkRateLimit(id, 1, 60000)).toBe(false)
  })

  it('rateLimitDisponible : de nouveau vrai quand la fenêtre est passée', async () => {
    const id = `test_${Date.now()}_5`
    expect(await checkRateLimit(id, 1, 20)).toBe(true)
    expect(await rateLimitDisponible(id, 1, 20)).toBe(false)
    await new Promise((resoudre) => setTimeout(resoudre, 40))
    expect(await rateLimitDisponible(id, 1, 20)).toBe(true)
  })
})

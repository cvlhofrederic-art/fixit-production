// Numéro affiché d'un chantier (design final, 23/12/2026) : l'ordre de création, quel que soit l'ordre de la liste.
import { describe, expect, it } from 'vitest'
import { numerosDesObras } from '@/lib/btp/numero-obra'

describe('numerosDesObras', () => {
  it('numérote dans l’ordre de création, la liste arrivant de la plus récente à la plus ancienne', () => {
    const numeros = numerosDesObras([
      { id: 'c', created_at: '2026-12-03T08:00:00Z' },
      { id: 'b', created_at: '2026-11-20T10:00:00+01:00' },
      { id: 'a', created_at: '2026-11-20T08:59:00Z' },
    ])
    expect([...numeros]).toEqual([['a', 'CH-001'], ['b', 'CH-002'], ['c', 'CH-003']])
  })

  it('même instant : ordre stable par identifiant ; sans date lisible : après les autres', () => {
    const numeros = numerosDesObras([
      { id: 'sans-date' }, { id: 'z', created_at: '2026-01-01T00:00:00Z' }, { id: 'illisible', created_at: '—' }, { id: 'y', created_at: '2026-01-01T00:00:00Z' },
    ])
    expect([...numeros.keys()]).toEqual(['y', 'z', 'illisible', 'sans-date'])
    expect(numeros.get('sans-date')).toBe('CH-004')
  })

  it('ne change pas la liste reçue', () => {
    const obras = [{ id: 'b', created_at: '2026-02-01' }, { id: 'a', created_at: '2026-01-01' }]
    numerosDesObras(obras)
    expect(obras.map(o => o.id)).toEqual(['b', 'a'])
  })
})

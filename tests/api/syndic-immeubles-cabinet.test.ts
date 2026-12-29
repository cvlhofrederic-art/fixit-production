// tests/api/syndic-immeubles-cabinet.test.ts
//
// GET /api/syndic/immeubles : chaque immeuble porte le cabinet qui le gère. L'écran Extranet le met dans l'adresse donnée
// aux résidents ; pour un employé, c'est le cabinet de son équipe, pas son propre identifiant.

import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

const lecture = vi.hoisted(() => {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order']) q[m] = vi.fn(() => q)
  q.limit = vi.fn(async () => ({ data: [{ id: 'imm-1', nom: 'Résidence Essai' }], error: null }))
  return q
})

vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: () => lecture } }))
vi.mock('@/lib/auth-helpers', () => ({
  getAuthUser: async () => ({ id: 'employe-1' }), isSyndicRole: () => true, resolveCabinetId: async () => 'cabinet-1',
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => true, getClientIP: () => '127.0.0.1', rateLimitResponse: vi.fn() }))

import { GET } from '@/app/api/syndic/immeubles/route'

describe('GET /api/syndic/immeubles', () => {
  it('rend le cabinet de chaque immeuble', async () => {
    const res = await GET(new NextRequest('http://localhost/api/syndic/immeubles'))
    expect((await res.json()).immeubles).toEqual([expect.objectContaining({ id: 'imm-1', nom: 'Résidence Essai', cabinetId: 'cabinet-1' })])
    expect(lecture.eq).toHaveBeenCalledWith('cabinet_id', 'cabinet-1')
  })
})

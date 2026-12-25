import { vi } from 'vitest'

export const mockArtisanUser = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  email: 'artisan@example.com',
  app_metadata: { role: 'artisan' },
  user_metadata: { full_name: 'Jean Artisan' },
}

export const mockClientUser = {
  id: '550e8400-e29b-41d4-a716-446655440002',
  email: 'client@example.com',
  app_metadata: { role: 'client' },
  user_metadata: { full_name: 'Marie Client' },
}

export const mockSyndicUser = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  email: 'syndic@example.com',
  app_metadata: { role: 'syndic' },
  user_metadata: { full_name: 'Pierre Syndic' },
}

export const mockNoUser = null

export function mockGetAuthUser(user: typeof mockArtisanUser | null) {
  vi.mock('@/lib/auth-helpers', async (importOriginal) => {
    const actual = await importOriginal() as Record<string, unknown>
    return {
      ...actual,
      getAuthUser: vi.fn().mockResolvedValue(user),
      resolveCabinetId: vi.fn().mockResolvedValue(user?.id || null),
    }
  })
}

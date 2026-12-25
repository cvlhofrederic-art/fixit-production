// @vitest-environment node
// tests/lib/validation-syndic-mission-marque.test.ts — la marque des ordres du module judiciaire est réservée en
// écriture : le schéma de création d'une mission de l'espace Syndic la refuse (décision du 18/12/2026).

import { describe, it, expect } from 'vitest'
import { syndicMissionSchema } from '@/lib/validation'

describe('syndicMissionSchema — demandeurRole', () => {
  it('refuse la marque du module, aussi avec des espaces ou des majuscules', () => {
    for (const demandeurRole of ['administrateur_judiciaire', ' administrateur_judiciaire ', 'Administrateur_Judiciaire']) {
      const r = syndicMissionSchema.safeParse({ demandeurRole })
      expect(r.success, demandeurRole).toBe(false)
      if (!r.success) {
        expect(r.error.issues[0].path).toEqual(['demandeurRole'])
        expect(r.error.issues[0].message).toBe('Valeur réservée')
      }
    }
  })

  it('accepte les autres rôles, null et l’absence de valeur', () => {
    expect(syndicMissionSchema.safeParse({ demandeurRole: 'coproprio' }).success).toBe(true)
    expect(syndicMissionSchema.safeParse({ demandeurRole: null }).success).toBe(true)
    expect(syndicMissionSchema.safeParse({}).success).toBe(true)
  })
})

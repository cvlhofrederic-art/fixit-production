// @vitest-environment node
// tests/api/documents-refus-ecriture-code.test.ts — refus d'un rôle sans droit d'écriture, avec son code (19/12/2026).
//
// proprietairePourEcriture (lib/btp/titulaire-documents.ts) rendait ce refus (403) sans code : « ✓ Aceite » ou
// « ✗ Recusado » refusés à un salarié d'une société portugaise s'affichaient en français, l'écran n'ayant rien à
// traduire. Le code est posé à la racine, pour toutes les routes qui l'appellent ; l'écran le traduit par
// messageRefusDocuments. Même texte français qu'avant. Données fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; app_metadata?: Record<string, unknown> },
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})
// Le refus part avant toute trace Sentry : le module réel n'est pas chargé.
vi.mock('@sentry/nextjs', () => ({ addBreadcrumb: vi.fn(), captureException: vi.fn() }))

const { nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')
const { messageRefusDocuments } = await import('@/lib/documents/messages-refus')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const OUVRIER = '00000000-0000-4000-9300-000000000007'

const ROUTES = [
  {
    route: '/api/devis-status',
    POST: (await import('@/app/api/devis-status/route')).POST,
    corps: { numero: 'ORC-2026-004', newStatus: 'accepted' },
  },
  {
    route: '/api/document-legal-hold',
    POST: (await import('@/app/api/document-legal-hold/route')).POST,
    corps: { docType: 'devis', numero: 'ORC-2026-004', hold: true, reason: 'Litígio em curso' },
  },
  {
    route: '/api/document-cancel',
    POST: (await import('@/app/api/document-cancel/route')).POST,
    corps: { docType: 'devis', numero: 'ORC-2026-004', reason: 'Erro de digitação' },
  },
] as const

beforeEach(() => {
  h.base = nouvelleBase({
    devis: [{ id: '3d1a7e42-0000-4000-8000-0000000000c1', artisan_user_id: SOCIETE, numero: 'ORC-2026-004', status: 'sent', legal_hold: false }],
    pro_team_members: [{ id: `membre-${OUVRIER}`, user_id: OUVRIER, company_id: SOCIETE, is_active: true }],
  })
  // Ouvrier d'une société BTP : aucun droit sur les devis et les factures.
  h.user = { id: OUVRIER, app_metadata: { role: 'pro_societe', pro_team_role: 'OUVRIER', company_id: SOCIETE } }
})

describe('rôle sans droit d’écriture : 403 aucun_droit_modification', () => {
  for (const { route, POST, corps } of ROUTES) {
    it(`${route} : le code accompagne le texte français, et l’écran /pt l’affiche en portugais`, async () => {
      const res = await POST(new NextRequest(`https://vitfix.io${route}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      }))
      const json = await res.json() as { error: string; code?: string }

      expect(res.status).toBe(403)
      expect(json).toEqual({ error: "Votre rôle dans l'entreprise ne permet pas de modifier ce document.", code: 'aucun_droit_modification' })
      expect(messageRefusDocuments({ message: json.error, code: json.code }, true)).toBe('A sua função na empresa não permite alterar este documento.')
      expect(requetes(h.base, 'devis', 'update')).toHaveLength(0)
    })
  }
})

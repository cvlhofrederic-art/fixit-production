// @vitest-environment node
// tests/api/cron-devis-reminder-relance-unique.test.ts — GET /api/cron/devis-reminder, lancé chaque matin par
// .github/workflows/crons.yml : un devis non signé est relancé une seule fois (25/12/2026).
//
// Défaut corrigé : rien ne notait la relance. Un devis de 3 à 6 jours était relancé à chaque passage, donc trois fois.
// Faux client (tests/helpers/faux-postgrest.ts) réduit aux colonnes que la route lit ou écrit. Horloge figée, passage
// par passage ; données fictives.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { creerFauxPostgrest } from '../helpers/faux-postgrest'

const h = vi.hoisted(() => ({
  base: null as FauxPostgrest | null,
  envoyer: vi.fn(),
  journal: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/logger', () => ({ logger: h.journal }))
vi.mock('@/lib/email', () => ({ sendEmail: h.envoyer, templateDevisReminder: () => ({ subject: 'Relance', html: '<p>Relance</p>' }) }))
vi.mock('@/lib/supabase-server', () => {
  // Réservation lue avec la fiche jointe de l'artisan : forme que le faux client ne rend pas.
  const reservation = { client_id: 'client-1', artisan_id: 'fiche-1', profiles_artisan: { company_name: 'Entreprise Exemple', user_id: null } }
  const bookings = { select: () => ({ eq: () => ({ single: async () => ({ data: reservation, error: null }) }) }) }
  const getUserById = async () => ({ data: { user: { email: 'client@exemple.test', user_metadata: {} } } })
  return { supabaseAdmin: { from: (table: string) => (table === 'bookings' ? bookings : h.base?.from(table)), auth: { admin: { getUserById } } } }
})

vi.stubEnv('CRON_SECRET', 'secret-cron')
const { GET } = await import('@/app/api/cron/devis-reminder/route')

vi.useFakeTimers({ toFake: ['Date'] })
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const DEVIS = { docNumber: 'DEV-2026-042', totalStr: '1 000,00 € HT' }
const message = () => h.base?.tables.booking_messages[0] as { metadata: Record<string, unknown> }

/** Passage du cron (07:30 UTC) le jour donné de décembre 2026. */
async function passage(jour: string) {
  vi.setSystemTime(new Date(`2026-12-${jour}T07:30:00.000Z`))
  const res = await GET(new NextRequest('https://vitfix.test/api/cron/devis-reminder', { headers: { authorization: 'Bearer secret-cron' } }))
  expect(res.status).toBe(200)
  return (await res.json()).results as { sent: number; errors: number; skipped: number }
}

beforeEach(() => {
  h.base = creerFauxPostgrest({ booking_messages: new Set(['id', 'booking_id', 'sender_id', 'type', 'metadata', 'created_at']) })
  h.base.tables.booking_messages.push({
    id: 'message-1', booking_id: 'reservation-1', sender_id: 'compte-artisan', type: 'devis_sent', metadata: { ...DEVIS }, created_at: '2026-12-01T06:00:00.000Z',
  })
  for (const f of [h.envoyer, ...Object.values(h.journal)]) f.mockReset()
  h.envoyer.mockResolvedValue({ success: true })
})

describe('Cron de relance des devis non signés', () => {
  it('trois passages, de J+3 à J+5 : un seul e-mail, la relance notée à côté des informations du devis', async () => {
    expect(await passage('04')).toEqual({ sent: 1, errors: 0, skipped: 0 })
    expect(await passage('05')).toEqual({ sent: 0, errors: 0, skipped: 1 })
    expect(await passage('06')).toEqual({ sent: 0, errors: 0, skipped: 1 })

    expect(h.envoyer).toHaveBeenCalledTimes(1)
    expect(message().metadata).toEqual({ ...DEVIS, relance_le: '2026-12-04T07:30:00.000Z' })
  })

  it('envoi refusé : rien n’est noté, le passage suivant réessaie, puis plus aucun e-mail', async () => {
    h.envoyer.mockResolvedValueOnce({ success: false, error: 'indisponible' })
    expect(await passage('04')).toMatchObject({ sent: 0, errors: 1 })
    expect(message().metadata).toEqual(DEVIS)

    expect(await passage('05')).toMatchObject({ sent: 1 })
    expect(await passage('06')).toMatchObject({ sent: 0, skipped: 1 })
    expect(h.envoyer).toHaveBeenCalledTimes(2)
  })

  it('signature arrivée pendant l’envoi : elle n’est pas effacée', async () => {
    const signe = { ...DEVIS, signed: true, signer_name: 'M. Test' }
    h.envoyer.mockImplementation(async () => {
      message().metadata = signe
      return { success: true }
    })
    await passage('04')
    expect(message().metadata).toEqual(signe)
  })

  it('relance envoyée mais impossible à noter : l’erreur est comptée et journalisée', async () => {
    if (h.base) h.base.pannes.update = { code: '57014', message: 'délai dépassé' }
    expect(await passage('04')).toEqual({ sent: 1, errors: 1, skipped: 0 })
    expect(h.journal.error).toHaveBeenCalledWith(expect.any(String), { msgId: 'message-1', error: 'délai dépassé' })
  })
})

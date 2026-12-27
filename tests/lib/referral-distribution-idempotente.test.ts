// @vitest-environment node
// tests/lib/referral-distribution-idempotente.test.ts — distributeReferralReward (lib/referral.ts), appelée par le
// cron quotidien GET /api/cron/referral (constat F20 du test d'intrusion simulé du 18/12/2026).
//
// Avant : les deux crédits Stripe (customer balance) partaient d'abord, le statut « recompense_distribuee » n'était
// posé qu'à la fin, sans condition. Deux exécutions concurrentes, ou une exécution rejouée après une interruption
// entre les crédits et le statut, créditaient deux fois. Maintenant : le parrainage est réservé AVANT tout crédit par
// une mise à jour conditionnée au statut lu (une seule exécution la gagne), et chaque crédit Stripe porte une clé
// d'idempotence par parrainage et par partie.
// Faux client (tests/helpers/faux-postgrest.ts) : colonnes de production de profiles_artisan ; referrals,
// credits_log et referral_risk_log aux colonnes de supabase/migrations/010_referral_system.sql.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { COLONNES_PROFILES_ARTISAN, creerFauxPostgrest } from '../helpers/faux-postgrest'

const h = vi.hoisted(() => ({
  base: null as FauxPostgrest | null,
  /** Table dont la lecture ou l'écriture lève : coupure de l'exécution à cet endroit. */
  coupureSur: null as string | null,
  /** stripe.customers.createBalanceTransaction */
  credit: vi.fn(),
  stripeSansCle: false,
  abonnements: {} as Record<string, { status: string; stripe_customer_id: string | null }>,
  journal: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/logger', () => ({ logger: h.journal }))
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === h.coupureSur) throw new Error('exécution interrompue')
      return h.base?.from(table)
    },
  },
}))
vi.mock('@/lib/subscription', () => ({ getUserSubscription: async (compte: string) => h.abonnements[compte] ?? null }))
vi.mock('@/lib/stripe', () => ({
  getStripe: () => {
    if (h.stripeSansCle) throw new Error('STRIPE_SECRET_KEY manquante')
    return { customers: { createBalanceTransaction: h.credit } }
  },
}))

const { distributeReferralReward } = await import('@/lib/referral')

const ID = '0c000000-0000-4000-8000-000000000001'
const PARRAIN = { id: '0a000000-0000-4000-8000-0000000000f1', user_id: '0a000000-0000-4000-8000-000000000001' }
const FILLEUL = { id: '0b000000-0000-4000-8000-0000000000f1', user_id: '0b000000-0000-4000-8000-000000000001' }

const COLONNES_REFERRALS = new Set([
  'id', 'parrain_id', 'filleul_id', 'code', 'statut', 'date_clic', 'date_inscription', 'date_premier_paiement',
  'date_fin_periode_verification', 'date_recompense', 'ip_clic', 'ip_inscription', 'risk_score', 'risk_flags',
  'stripe_customer_id_filleul', 'meme_ip_que_parrain', 'meme_moyen_paiement_que_parrain', 'en_revue_manuelle',
  'mois_offerts_parrain', 'mois_offerts_filleul', 'rappel_envoye', 'created_at', 'updated_at',
])
const COLONNES_CREDITS_LOG = new Set(['id', 'artisan_id', 'type', 'mois_credits', 'referral_id', 'description', 'created_at'])
const COLONNES_REFERRAL_RISK_LOG = new Set(['id', 'referral_id', 'artisan_id', 'type_evenement', 'detail', 'ip', 'created_at'])

const base = () => h.base as FauxPostgrest
const parrainage = () => base().tables.referrals.find((r) => r.id === ID) as Record<string, unknown>
const fiche = (id: string) => base().tables.profiles_artisan.find((f) => f.id === id) as Record<string, unknown>

beforeEach(() => {
  h.base = creerFauxPostgrest({
    profiles_artisan: COLONNES_PROFILES_ARTISAN,
    referrals: COLONNES_REFERRALS,
    credits_log: COLONNES_CREDITS_LOG,
    referral_risk_log: COLONNES_REFERRAL_RISK_LOG,
  })
  base().tables.profiles_artisan.push(
    { ...PARRAIN, email: 'parrain@exemple.test', credit_mois_gratuits: 0, total_parrainages_reussis: 0 },
    { ...FILLEUL, email: 'filleul@exemple.test', credit_mois_gratuits: 0, total_parrainages_reussis: 0 },
  )
  // Parrainage sans aucun facteur de risque (score 0), paiement validé il y a plus de 7 jours.
  base().tables.referrals.push({
    id: ID, parrain_id: PARRAIN.id, filleul_id: FILLEUL.id, code: 'PARRAIN1', statut: 'paiement_valide',
    risk_score: 0, risk_flags: [], en_revue_manuelle: false, meme_ip_que_parrain: false,
    meme_moyen_paiement_que_parrain: false, mois_offerts_parrain: 1, mois_offerts_filleul: 1,
    created_at: '2026-11-01T10:00:00.000Z', updated_at: '2026-11-10T10:00:00.000Z',
  })
  h.abonnements = {
    [PARRAIN.user_id]: { status: 'active', stripe_customer_id: 'cus_exemple_parrain' },
    [FILLEUL.user_id]: { status: 'active', stripe_customer_id: 'cus_exemple_filleul' },
  }
  h.coupureSur = null
  h.stripeSansCle = false
  h.credit.mockReset()
  h.credit.mockResolvedValue({ id: 'cbtxn_exemple' })
  for (const f of Object.values(h.journal)) f.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('distributeReferralReward : un seul crédit par parrainage', () => {
  it('distribution : statut posé, deux crédits Stripe avec une clé d’idempotence par parrainage et par partie', async () => {
    expect(await distributeReferralReward(ID)).toBe('distributed')

    expect(h.credit).toHaveBeenCalledTimes(2)
    expect(h.credit).toHaveBeenNthCalledWith(1, 'cus_exemple_parrain', expect.objectContaining({ amount: -4900, currency: 'eur' }),
      { idempotencyKey: `parrainage-${ID}-parrain` })
    expect(h.credit).toHaveBeenNthCalledWith(2, 'cus_exemple_filleul', expect.objectContaining({ amount: -4900, currency: 'eur' }),
      { idempotencyKey: `parrainage-${ID}-filleul` })
    expect(parrainage()).toMatchObject({ statut: 'recompense_distribuee', date_recompense: expect.any(String) })
    expect(base().tables.credits_log.map((l) => l.type)).toEqual(['parrainage_parrain', 'parrainage_filleul'])
    expect(fiche(PARRAIN.id)).toMatchObject({ credit_mois_gratuits: 1, total_parrainages_reussis: 1 })
    expect(fiche(FILLEUL.id)).toMatchObject({ credit_mois_gratuits: 1 })
  })

  it('réservation AVANT le premier crédit : mise à jour conditionnée au statut lu', async () => {
    // Statut du parrainage relevé à chaque crédit (une assertion ici serait avalée par le catch de lib/referral.ts).
    const statutsAuCredit: unknown[] = []
    h.credit.mockImplementation(async () => {
      statutsAuCredit.push(parrainage().statut)
      return { id: 'cbtxn_exemple' }
    })
    expect(await distributeReferralReward(ID)).toBe('distributed')
    expect(statutsAuCredit).toEqual(['recompense_distribuee', 'recompense_distribuee'])
    const reservation = base().requetes.find((r) => r.table === 'referrals' && r.operation === 'update'
      && (r.valeurs as Record<string, unknown>)?.statut === 'recompense_distribuee')
    expect(reservation?.filtres).toEqual(['id', 'statut'])
    expect(reservation?.colonnes).toEqual(['id'])
  })

  it('deux exécutions concurrentes : une seule distribue, deux crédits en tout', async () => {
    const resultats = await Promise.all([distributeReferralReward(ID), distributeReferralReward(ID)])

    expect([...resultats].sort((a, b) => a.localeCompare(b))).toEqual(['distributed', 'error'])
    expect(h.credit).toHaveBeenCalledTimes(2)
    expect(base().tables.credits_log).toHaveLength(2)
    expect(fiche(PARRAIN.id)).toMatchObject({ credit_mois_gratuits: 1, total_parrainages_reussis: 1 })
    expect(h.journal.warn).toHaveBeenCalledWith(
      '[referral] distributeReward — parrainage non réservé (déjà traité ou écriture refusée)',
      { referralId: ID, error: undefined },
    )
  })

  it('exécution interrompue après les crédits Stripe, puis rejouée : aucun second crédit', async () => {
    h.coupureSur = 'credits_log'
    await expect(distributeReferralReward(ID)).rejects.toThrow('exécution interrompue')
    expect(h.credit).toHaveBeenCalledTimes(2)
    expect(parrainage().statut).toBe('recompense_distribuee')

    h.coupureSur = null
    expect(await distributeReferralReward(ID)).toBe('error')
    expect(h.credit).toHaveBeenCalledTimes(2)
  })

  it('réservation refusée par la base : aucun crédit, le parrainage reste à distribuer', async () => {
    base().pannes.update = { code: '57014', message: 'canceling statement due to statement timeout' }

    expect(await distributeReferralReward(ID)).toBe('error')
    expect(h.credit).not.toHaveBeenCalled()
    expect(base().tables.credits_log).toEqual([])
    expect(parrainage().statut).toBe('paiement_valide')
    expect(h.journal.warn).toHaveBeenCalledWith(
      '[referral] distributeReward — parrainage non réservé (déjà traité ou écriture refusée)',
      { referralId: ID, error: 'canceling statement due to statement timeout' },
    )
  })

  it('clé Stripe absente : erreur levée avant la réservation, le parrainage reste à distribuer', async () => {
    h.stripeSansCle = true
    await expect(distributeReferralReward(ID)).rejects.toThrow('STRIPE_SECRET_KEY manquante')
    expect(parrainage().statut).toBe('paiement_valide')
    expect(base().tables.credits_log).toEqual([])
  })

  it('parrainage déjà distribué : refusé dès la lecture du statut, aucun crédit', async () => {
    parrainage().statut = 'recompense_distribuee'
    expect(await distributeReferralReward(ID)).toBe('error')
    expect(h.credit).not.toHaveBeenCalled()
    expect(base().tables.credits_log).toEqual([])
  })
})

/**
 * dateLisible (lib/agenda/dates.ts) : date « AAAA-MM-JJ » de l'agenda écrite pour l'écran. Règle retenue par Frédéric le
 * 18/12/2026 (PR #1035) : l'année seulement hors de l'année en cours, avant comme après ; « 1er » en français pour le
 * premier du mois, et pour lui seul (ni le 11, ni le 21, ni le 31) ; le portugais garde « 1 ». Aujourd'hui = 18/12/2026,
 * fuseau de la Martinique (UTC-4) : l'année en cours est celle de l'appareil, même quand UTC a déjà changé d'année.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateLisible } from '@/lib/agenda/dates'

const TZ_INITIAL = process.env.TZ
process.env.TZ = 'America/Martinique'
afterAll(() => {
  if (TZ_INITIAL === undefined) delete process.env.TZ
  else process.env.TZ = TZ_INITIAL
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))
})
afterEach(() => { vi.useRealTimers() })

const COURT = { day: 'numeric', month: 'short' } as const

describe('dateLisible', () => {
  it('portugais : l’année seulement hors de l’année en cours', () => {
    expect(dateLisible('2026-12-22', 'pt-PT')).toBe('terça-feira, 22 de dezembro')
    expect(dateLisible('2027-01-04', 'pt-PT')).toBe('segunda-feira, 4 de janeiro de 2027')
    expect(dateLisible('2025-12-31', 'pt-PT')).toBe('quarta-feira, 31 de dezembro de 2025')
    expect(dateLisible('2027-01-01', 'pt-PT')).toBe('sexta-feira, 1 de janeiro de 2027')
  })

  it('français : « 1er » pour le premier du mois seulement', () => {
    expect(dateLisible('2027-01-01', 'fr-FR')).toBe('vendredi 1er janvier 2027')
    expect(dateLisible('2026-12-01', 'fr-FR')).toBe('mardi 1er décembre')
    expect(dateLisible('2026-12-11', 'fr-FR')).toBe('vendredi 11 décembre')
    expect(dateLisible('2026-12-21', 'fr-FR')).toBe('lundi 21 décembre')
    expect(dateLisible('2026-12-31', 'fr-FR')).toBe('jeudi 31 décembre')
  })

  it('format court : même règle', () => {
    expect(dateLisible('2026-12-22', 'pt-PT', COURT)).toBe('22/12')
    expect(dateLisible('2027-01-04', 'pt-PT', COURT)).toBe('4/01/2027')
    expect(dateLisible('2026-12-01', 'fr-FR', COURT)).toBe('1er déc.')
    expect(dateLisible('2027-01-04', 'fr-FR', COURT)).toBe('4 janv. 2027')
  })

  it('passage de l’an : l’année en cours est celle de l’appareil', () => {
    // 1er janvier 2027 à 03:30 UTC : encore le 31 décembre 2026 à 23:30 à la Martinique.
    vi.setSystemTime(new Date('2027-01-01T03:30:00Z'))
    expect(dateLisible('2026-12-31', 'pt-PT')).toBe('quinta-feira, 31 de dezembro')
    expect(dateLisible('2027-01-01', 'pt-PT')).toBe('sexta-feira, 1 de janeiro de 2027')
    expect(dateLisible('2027-01-01', 'fr-FR')).toBe('vendredi 1er janvier 2027')
  })
})

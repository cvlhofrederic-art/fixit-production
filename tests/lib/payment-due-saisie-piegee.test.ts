import { describe, expect, it } from 'vitest'
import { parsePaymentDelayDays } from '@/lib/pdf/payment-due'
import { adiantamentoSobreFatura } from '@/lib/invoicexpress/societes'

describe('délai de paiement saisi', () => {
  it('lit les délais usuels comme avant', () => {
    expect(parsePaymentDelayDays('30 jours')).toBe(30)
    expect(parsePaymentDelayDays('45 jours fin de mois')).toBe(45)
    expect(parsePaymentDelayDays('15dias')).toBe(15)
    expect(parsePaymentDelayDays('50/50')).toBeNull()
    expect(parsePaymentDelayDays('10000 jours')).toBeNull()
  })

  it('rend la main vite sur une longue suite de chiffres', () => {
    const debut = performance.now()
    expect(parsePaymentDelayDays('0'.repeat(200_000))).toBeNull()
    expect(performance.now() - debut).toBeLessThan(500)
  })
})

describe('adiantamento pris sur un brouillon', () => {
  it('un numéro provisoire « BR-… » n’est pas une fatura émise', () => {
    expect(adiantamentoSobreFatura({ factureSubType: 'acompte', parentInvoiceNumber: 'BR-1a2b' })).toBe(false)
    expect(adiantamentoSobreFatura({ factureSubType: 'acompte', parentInvoiceNumber: 'FT-2026-004' })).toBe(true)
  })
})

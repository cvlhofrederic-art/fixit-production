import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { formatEuros, formatEurosCentimes, formatNombre } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Un montant nul s'écrit sans signe. Un total de débiteurs nul, changé de signe pour l'affichage (« 0 débiteur pour
 * -0 € » au dossier du juge et au rapport), et un montant négatif arrondi à zéro donnaient « -0 € ».
 */
const lisible = (texte: string) => texte.replaceAll('\u00A0', ' ')

describe('montant nul : pas de signe moins', () => {
  it('zéro changé de signe', () => {
    expect(lisible(formatEuros(-0))).toBe('0 €')
    expect(lisible(formatEurosCentimes(-0))).toBe('0,00 €')
    expect(formatNombre(-0)).toBe('0')
  })

  it('montant négatif arrondi à zéro', () => {
    expect(lisible(formatEuros(-0.3))).toBe('0 €')
    expect(lisible(formatEurosCentimes(-0.004))).toBe('0,00 €')
  })

  it('tout autre montant négatif garde son signe', () => {
    expect(lisible(formatEuros(-1))).toBe('-1 €')
    expect(lisible(formatEuros(-10))).toBe('-10 €')
    expect(lisible(formatEurosCentimes(-0.05))).toBe('-0,05 €')
    expect(lisible(formatEuros(-1840))).toBe('-1 840 €')
    expect(formatNombre(-Infinity)).toBe('-∞')
  })
})

import { describe, expect, it } from 'vitest'
import {
  controlerQuotesPartsLots,
  normaliserNumeroLot,
  validerLot,
  type LotLu,
  type SaisieLot,
} from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Saisie d'un lot à l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : numéro normalisé par
 * une seule fonction, commune à l'écran et à l'import de la liste ; contrôles de la saisie ; contrôles des quotes-parts
 * des parties communes du syndicat, signalés et jamais corrigés d'office. Données fictives.
 */

const lot = (id: string, numero: string, numerateur: number, denominateur = 1000): LotLu => ({
  id,
  coproprieteId: 'C1',
  numero,
  tantiemes: { numerateur, denominateur },
})

const SAISIE: SaisieLot = { numero: '4', tantiemes: { numerateur: 120, denominateur: 1000 } }

describe('normaliserNumeroLot', () => {
  it('ignore la casse et les espaces autour (cas de l’import : « LOT 99 » = « Lot 99 »)', () => {
    expect(normaliserNumeroLot(' LOT 99 ')).toBe('lot 99')
    expect(normaliserNumeroLot('Lot 99')).toBe(normaliserNumeroLot('LOT 99'))
  })

  it('lit une espace insécable, large ou fine, comme une espace', () => {
    expect(normaliserNumeroLot('Lot 12')).toBe('lot 12')
    expect(normaliserNumeroLot('Lot 12')).toBe('lot 12')
  })

  it('réduit une suite d’espaces à une seule', () => {
    expect(normaliserNumeroLot('Lot   12')).toBe('lot 12')
  })

  it('ne devine aucune fusion : « 012 » n’est pas « 12 », « Lot 12 » n’est pas « 12 »', () => {
    expect(normaliserNumeroLot('012')).not.toBe(normaliserNumeroLot('12'))
    expect(normaliserNumeroLot('Lot 12')).not.toBe(normaliserNumeroLot('12'))
  })
})

describe('validerLot', () => {
  it('accepte un lot sans nature ni usage, et rend le numéro sans espaces autour', () => {
    expect(validerLot({ ...SAISIE, numero: ' 4 ' }, ['1', '2'])).toEqual({
      numero: '4',
      tantiemes: { numerateur: 120, denominateur: 1000 },
      type: null,
      usageEtatDescriptif: null,
    })
  })

  it('accepte une nature du référentiel et un usage', () => {
    const valide = validerLot({ ...SAISIE, type: 'Cave', usageEtatDescriptif: 'habitation' }, [])
    expect(valide.type).toBe('Cave')
    expect(valide.usageEtatDescriptif).toBe('habitation')
  })

  it('refuse un numéro vide', () => {
    expect(() => validerLot({ ...SAISIE, numero: '  ' }, [])).toThrow('Numéro de lot attendu.')
  })

  it('refuse un numéro déjà pris, après normalisation', () => {
    expect(() => validerLot({ ...SAISIE, numero: 'a1' }, ['A1'])).toThrow('Le lot «\u00A0a1\u00A0» existe déjà dans ce syndicat')
    expect(() => validerLot({ ...SAISIE, numero: 'Lot 12' }, ['LOT 12'])).toThrow('existe déjà dans ce syndicat')
  })

  it.each([
    ['nul', 0, 1000],
    ['négatif', -5, 1000],
    ['non entier', 12.5, 1000],
    ['supérieur à la base', 1001, 1000],
    ['sur une base nulle', 10, 0],
    ['sur une base non entière', 10, 1000.5],
  ])('refuse un numérateur %s', (_cas, numerateur, denominateur) => {
    expect(() => validerLot({ ...SAISIE, tantiemes: { numerateur, denominateur } }, [])).toThrow('Quote-part des parties communes invalide')
  })

  it('refuse une nature hors du référentiel', () => {
    expect(() => validerLot({ ...SAISIE, type: 'Donjon' as never }, [])).toThrow('Nature de lot inconnue\u00A0: «\u00A0Donjon\u00A0».')
  })

  it('refuse un usage hors de la liste', () => {
    expect(() => validerLot({ ...SAISIE, usageEtatDescriptif: 'agricole' as never }, [])).toThrow('Usage inconnu\u00A0: «\u00A0agricole\u00A0».')
  })
})

describe('controlerQuotesPartsLots', () => {
  it('liste saine : aucune anomalie', () => {
    expect(controlerQuotesPartsLots([lot('L1', '1', 450), lot('L2', '2', 350), lot('L3', '3', 200)])).toEqual([])
  })

  it('aucun lot : aucune anomalie', () => {
    expect(controlerQuotesPartsLots([])).toEqual([])
  })

  it('lot sans quote-part valide, dans l’ordre des numéros', () => {
    const anomalies = controlerQuotesPartsLots([lot('L10', '10', 0), lot('L2', '2', 500), lot('L1', '1', Number.NaN)])
    expect(anomalies.find((a) => a.code === 'sans_quote_part')).toEqual({ code: 'sans_quote_part', lots: ['L1', 'L10'] })
  })

  it('quotes-parts sur des bases différentes', () => {
    const anomalies = controlerQuotesPartsLots([lot('L1', '1', 450), lot('L2', '2', 3500, 10_000)])
    expect(anomalies).toEqual([{ code: 'bases_differentes', lots: ['L1', 'L2'], bases: [1000, 10_000] }])
  })

  it('somme différente de la base', () => {
    expect(controlerQuotesPartsLots([lot('L1', '1', 450), lot('L2', '2', 350)])).toEqual([
      { code: 'somme_differente', lots: ['L1', 'L2'], total: 800, bases: [1000] },
    ])
  })

  it('numéros en double après normalisation', () => {
    const anomalies = controlerQuotesPartsLots([lot('L1', 'A1', 500), lot('L2', 'a1 ', 300), lot('L3', '3', 200)])
    expect(anomalies).toEqual([{ code: 'numero_en_double', lots: ['L1', 'L2'] }])
  })
})

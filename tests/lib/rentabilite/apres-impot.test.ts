/** Après impôt d'un chantier (écran Rentabilité du design final) : le bénéfice unique, sans charge comptée deux fois. */
import { describe, expect, it } from 'vitest'
import { apresImpotDuBenefice, type ProfilFiscal } from '@/lib/rentabilite/apres-impot'
import type { RefTaux } from '@/lib/rentabilite/types'

const taux = (juridiction: 'FR' | 'PT', type_charge: string, regime: string, valeur: number, plus: Partial<RefTaux> = {}): RefTaux => ({
  id: `${juridiction}${type_charge}${regime}${valeur}`, juridiction, type_charge, regime, taux: valeur, seuil_min: null, seuil_max: null,
  date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'essai', description: null, ...plus,
})
const TAUX = [
  taux('PT', 'tsu_patronal', 'lda', 23.75), taux('PT', 'fct', 'lda', 1), taux('PT', 'irc_seuil_pme', 'all', 15, { date_fin_validite: '2026-12-31' }),
  taux('PT', 'irc_seuil_pme', 'all', 14, { date_debut_validite: '2027-01-01' }), taux('PT', 'derrama_municipal', 'all', 1.5),
  taux('PT', 'cotisations_sociales', 'eni', 25), taux('PT', 'cotisations_sociales', 'trabalhador_independente', 20),
  taux('PT', 'base_incidence', 'trabalhador_independente', 70),
  taux('FR', 'charges_patronales', 'sarl', 42), taux('FR', 'is_seuil_pme', 'all', 15, { seuil_min: 0, seuil_max: 40000 }), taux('FR', 'is_seuil_pme', 'all', 25, { seuil_min: 40000.01 }),
  taux('FR', 'cotisations_sociales', 'ei', 45), taux('FR', 'charges_patronales', 'eurl_ir', 42), taux('FR', 'cotisations_sociales', 'eurl_ir', 45),
  taux('FR', 'cotisations_sociales', 'micro_bic', 22),
]
const profil = (juridiction: 'FR' | 'PT', forme: string) => ({ juridiction, formeJuridique: forme, regimeTva: 'reel_normal' }) as ProfilFiscal
const apres = (juridiction: 'FR' | 'PT', forme: string, benefice: number, { jour = '2026-06-01', refTaux = TAUX } = {}) =>
  apresImpotDuBenefice({ ca: 10000, benefice }, { profil: profil(juridiction, forme), refTaux, jour })

describe('apresImpotDuBenefice', () => {
  it.each([
    // 1 234,56 × (15 % + 1,5 % de derrama)
    ['Lda', 'PT', 'lda', 1234.56, { cotisations: null, impot: 203.7, net: 1030.86 }],
    ['SARL', 'FR', 'sarl', 1234.56, { cotisations: null, impot: 185.18, net: 1049.38 }],
    ['SARL au-delà du premier seuil', 'FR', 'sarl', 50000, { cotisations: null, impot: 8500, net: 41500 }],
  ] as const)('%s : aucune charge de salarié, bénéfice − impôt = net au centime', (_nom, pays, forme, benefice, attendu) => {
    expect(apres(pays, forme, benefice)).toEqual(attendu)
  })

  it.each([
    // 70 % des recettes
    ['ENI', 'PT', 'eni', { cotisations: 1750, impot: null, net: 1250 }],
    ['trabalhador independente', 'PT', 'trabalhador_independente', { cotisations: 1400, impot: null, net: 1600 }],
    // Toutes les recettes
    ['micro-entreprise', 'FR', 'micro_bic', { cotisations: 2200, impot: null, net: 800 }],
    // Le bénéfice
    ['EI', 'FR', 'ei', { cotisations: 1350, impot: null, net: 1650 }],
    ['EURL à l’IR', 'FR', 'eurl_ir', { cotisations: 1350, impot: null, net: 1650 }],
  ] as const)('%s : ses propres cotisations, son impôt sur le revenu ne se calcule pas', (_nom, pays, forme, attendu) => {
    expect(apres(pays, forme, 3000)).toEqual(attendu)
  })

  it.each([['FR', 'ei', 0], ['FR', 'eurl_ir', 0], ['FR', 'sarl', null], ['PT', 'lda', null]] as const)('une perte (%s, %s) reste entière : ni cotisation rendue, ni impôt', (pays, forme, cotisations) => {
    expect(apres(pays, forme, -1000)).toMatchObject({ cotisations, net: -1000 })
  })

  it('Lda à 60 000 € de bénéfice, avec les tranches de 2026 : 7 500 + 1 900 + 900 de derrama', () => {
    const refTaux = [taux('PT', 'irc_seuil_pme', 'all', 15, { seuil_min: 0, seuil_max: 50000 }), taux('PT', 'irc_seuil_pme', 'all', 19, { seuil_min: 50000.01 }), taux('PT', 'derrama_municipal', 'all', 1.5)]
    expect(apres('PT', 'lda', 60000, { refTaux })).toEqual({ cotisations: null, impot: 10300, net: 49700 })
  })

  it('les taux du jour même : ceux de l’année nouvelle dès le 1er janvier', () => {
    expect(apres('PT', 'lda', 1000, { jour: '2026-12-31' })?.impot).toBe(165)
    expect(apres('PT', 'lda', 1000, { jour: '2027-01-01' })?.impot).toBe(155)
  })

  it('sans taux d’impôt ou de cotisations en vigueur, rien ne se dit, même si d’autres taux sont là', () => {
    const autres = TAUX.filter(({ type_charge }) => !/^(irc|is|cotisations)_/.test(type_charge))
    expect([['PT', 'lda'], ['FR', 'sarl'], ['PT', 'eni'], ['FR', 'eurl_ir']].map(([pays, forme]) => apres(pays as 'FR' | 'PT', forme, 1000, { refTaux: autres }))).toEqual([null, null, null, null])
  })
})

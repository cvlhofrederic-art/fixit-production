import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import type { DtgPptCoproprieteDemo } from '@/components/administrateur-judiciaire/data/dtg-ppt'
import { eurosArrete } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { budgetPluriannuel } from '@/components/administrateur-judiciaire/modules/technique/DtgPlanPluriannuelModule'
import { formatEurosActeJuge } from '@/lib/administrateur-judiciaire/domain/actes/actes-juge'
import {
  formatEuros,
  formatEurosCentimes,
  formatEurosCourrielFixy,
  formatEurosIndexRecherche,
  formatEurosReponseFixy,
  formatNombre,
} from '@/lib/administrateur-judiciaire/domain/format'
import { controlerSoldes, formaterMontantMineur } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { controlerFacture, lireFacture } from '@/lib/administrateur-judiciaire/domain/imputation-facture'
import { cloturerArrete, type ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'

/**
 * Espace des milliers visible dans tous les montants du module (décision du 02/12/2026, #909 · 5, choix A). L'espace fine
 * insécable d'Intl (U+202F) ne se voyait presque plus dans la police du module (Manrope 13 px : 1,3 px, contre 0,2 à
 * 1,1 px entre deux chiffres) : « -1 840,00 € » se lisait « -1840,00 € ». Le séparateur des milliers devient l'espace
 * insécable U+00A0 (2,6 px), comme les montants des arrêtés (décision du 26/11/2026, rb-c02 A) ; elle reste insécable :
 * un montant ne se coupe jamais en fin de ligne. Montants attendus écrits en toutes lettres (pas recalculés par les
 * fonctions testées).
 */

const NBSP = '\u00a0'
const FINE = '\u202f'
/** Rend visibles les espaces d'un texte : « ⍽ » pour U+00A0, « ⎵ » pour U+202F, « · » pour l'espace ordinaire. */
const espaces = (texte: string) => texte.replaceAll(NBSP, '⍽').replaceAll(FINE, '⎵').replaceAll(' ', '·')

const MONTANTS = [0, 0.5, -0.05, 999, 999.99, 1000, -1840, 12_345.6, -98_765.43, 1_234_567.89, -1e9, 1e12 + 0.01]

describe('montants en euros (format.ts) : séparateur des milliers U+00A0', () => {
  it('formatEuros : « -1 840 € », « 1 234 568 € » ; rien ne change sous 1 000 €', () => {
    expect(espaces(formatEuros(-1840))).toBe('-1⍽840⍽€')
    expect(espaces(formatEuros(1_234_567.89))).toBe('1⍽234⍽568⍽€')
    expect(espaces(formatEuros(999))).toBe('999⍽€')
    expect(espaces(formatEuros(-1e9))).toBe('-1⍽000⍽000⍽000⍽€')
  })

  it('formatEurosCentimes : « -1 840,00 € », « 1 234 567,89 € » ; rien ne change sous 1 000 €', () => {
    expect(espaces(formatEurosCentimes(-1840))).toBe('-1⍽840,00⍽€')
    expect(espaces(formatEurosCentimes(1_234_567.89))).toBe('1⍽234⍽567,89⍽€')
    expect(espaces(formatEurosCentimes(25.5))).toBe('25,50⍽€')
    expect(espaces(formatEurosCentimes(0))).toBe('0,00⍽€')
  })

  it('aucune espace fine (U+202F) ni espace ordinaire (sécable), quel que soit le montant', () => {
    for (const montant of MONTANTS)
      for (const format of [formatEuros, formatEurosCentimes]) {
        expect(format(montant)).not.toContain(FINE)
        expect(format(montant)).not.toContain(' ')
      }
  })

  it('les doublons de la maquette (recherche, Fixy, actes pour le juge) suivent la même règle', () => {
    for (const montant of MONTANTS)
      for (const doublon of [formatEurosIndexRecherche, formatEurosReponseFixy, formatEurosCourrielFixy, formatEurosActeJuge])
        expect(doublon(montant)).toBe(formatEuros(montant))
  })

  it('montants des arrêtés (rb-c02 A, déjà en U+00A0) : inchangés', () => {
    expect(espaces(eurosArrete(-184_000))).toBe('-1⍽840,00⍽€')
    expect(espaces(eurosArrete(195_810))).toBe('1⍽958,10⍽€')
  })

  it('écart d’un arrêté non équilibré refusé à la clôture : inchangé (U+00A0)', () => {
    const arrete = {
      statut: 'En cours',
      soldeBanqueCentimes: 300_000,
      soldeComptaCentimes: 115_000,
      elements: [],
    } as unknown as ArreteRapprochement
    expect(() => cloturerArrete(arrete)).toThrow(/écart -?1\u00a0850,00\u00a0€\)/)
  })
})

describe('nombre fr-FR au séparateur des milliers du module (formatNombre), pour les montants à unité propre', () => {
  it('options d’Intl conservées, séparateur U+00A0, jamais U+202F', () => {
    expect(espaces(formatNombre(1250))).toBe('1⍽250')
    expect(espaces(formatNombre(-1_234_567.891, { minimumFractionDigits: 2 }))).toBe('-1⍽234⍽567,891')
    expect(espaces(formatNombre(1840, { minimumFractionDigits: 2 }))).toBe('1⍽840,00')
    expect(espaces(formatNombre(999.5, { maximumFractionDigits: 0 }))).toBe('1⍽000')
    expect(espaces(formatNombre(520))).toBe('520')
    for (const montant of MONTANTS) expect(formatNombre(montant)).not.toContain(FINE)
  })

  // Espace avant « k€ » insécable depuis les réponses du référent métier du 09/12/2026 (#990 · c3, choix B).
  it('budget pluriannuel du DTG (« k€ ») : séparateur U+00A0 dès 1 000 k€ ; « 520 k€ » de la démonstration inchangé', () => {
    const ligne = (budget: string): DtgPptCoproprieteDemo => ['Copro', 'Réalisé (2024)', '10 ans', budget, 'approuvé']
    expect(espaces(budgetPluriannuel([ligne('185 000 €'), ligne('240 000 €'), ligne('—'), ligne('95 000 €')]))).toBe('520⍽k€')
    expect(espaces(budgetPluriannuel([ligne('900 000 €'), ligne('349 600 €')]))).toBe('1⍽250⍽k€')
    expect(budgetPluriannuel([ligne('—')])).toBe('—')
  })
})

describe('montants des relevés lus (formaterMontantMineur) : même règle', () => {
  // Espace avant la devise insécable depuis les réponses du référent métier du 09/12/2026 (#990 · c3, choix B).
  it('groupes de trois chiffres séparés par U+00A0 ; espace insécable avant la devise', () => {
    expect(espaces(formaterMontantMineur(123_456_789, 2, 'EUR'))).toBe('1⍽234⍽567,89⍽EUR')
    expect(espaces(formaterMontantMineur(-184_000, 2, 'EUR'))).toBe('-1⍽840,00⍽EUR')
    expect(espaces(formaterMontantMineur(175_000, 0, 'XPF'))).toBe('175⍽000⍽XPF')
    expect(espaces(formaterMontantMineur(750_375, 3, 'TND'))).toBe('750,375⍽TND')
    expect(espaces(formaterMontantMineur(-5, 2, 'EUR'))).toBe('-0,05⍽EUR')
  })

  it('motif d’un relevé refusé (soldes incohérents) : séparateur des milliers U+00A0', () => {
    const motif = controlerSoldes({
      soldeOuvertureMineur: 150_000,
      soldeClotureMineur: 400_000,
      devise: 'EUR',
      decimales: 2,
      mouvements: [{ montantMineur: 184_000 }],
    })
    expect(espaces(motif ?? '')).toBe(
      'ancien·solde·1⍽500,00⍽EUR·+·mouvements·1⍽840,00⍽EUR·=·3⍽340,00⍽EUR,·mais·nouveau·solde·annoncé·4⍽000,00⍽EUR·(écart·660,00⍽EUR).',
    )
  })
})

describe('anomalies d’une facture lue (saisie des factures) : même règle', () => {
  // Espace avant « € » insécable depuis les réponses du référent métier du 09/12/2026 (#990 · c3, choix B).
  it('« HT 1 840,00 € + TVA 184,00 € ≠ TTC 2 100,00 €. » et « TVA … ≠ 20 % de … » : séparateur U+00A0 ; espace insécable avant €', () => {
    const lue = {
      ...lireFacture('Facture n° F-1 du 14/09/2026\nSIRET 123 456 789 00012'),
      htCentimes: 184_000,
      tauxTva: 20,
      tvaCentimes: 18_400,
      ttcCentimes: 210_000,
    }
    const messages = controlerFacture(lue).map((anomalie) => espaces(anomalie.message))
    expect(messages).toContain('HT·1⍽840,00⍽€·+·TVA·184,00⍽€·≠·TTC·2⍽100,00⍽€.')
    expect(messages).toContain('TVA·184,00⍽€·≠·20·%·de·1⍽840,00⍽€.')
  })
})

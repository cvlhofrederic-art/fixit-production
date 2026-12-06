import { describe, expect, it } from 'vitest'
import {
  NATURES_COMPTE_BANCAIRE,
  consigneClotureCompteRepris,
  type NatureCompteBancaire,
} from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'

/**
 * Confirmation « Clôturer le compte » d'un compte repris de l'ancien syndic ou administrateur (décision du 02/12/2026,
 * page « Suites du 01/12 », #912 · 6, réponse A du référent métier) : clôturé, le compte sort des contrôles et son rappel
 * « à solder ou à clôturer » (#912) disparaît, même s'il garde un solde. La confirmation rappelle donc de virer le solde
 * avant de clôturer, sans bloquer la clôture, dans les mots des rappels de #912 (domain/comptes-bancaires.ts) : compte
 * qui tenait le fonds de travaux, vérification d'abord (#912 point 3) ; découvert, à régulariser (#912 point 9 et b1).
 * Les autres comptes gardent l'avertissement de #857 · 5 (aucune consigne propre ici).
 */

const repris = (soldeCentimes: number | null, tenaitFondsTravaux = false) =>
  consigneClotureCompteRepris({ nature: 'repris_ancien_gestionnaire', soldeCentimes, tenaitFondsTravaux })

describe('Confirmation « Clôturer le compte » : consigne d’un compte repris (#912 · 6, choix A)', () => {
  it('solde positif : virer le solde sur le compte du mandat avant de clôturer', () => {
    expect(repris(150_000)).toBe('Virer le solde sur le compte du mandat avant de clôturer.')
    expect(repris(1)).toBe('Virer le solde sur le compte du mandat avant de clôturer.')
  })

  it('compte qui tenait le fonds de travaux : vérifier d’abord s’il reste le compte séparé du fonds (#912 point 3)', () => {
    expect(repris(800_000, true)).toBe(
      "Vérifier s'il reste le compte séparé du fonds de travaux ; sinon, virer son solde sur le nouveau compte séparé du fonds avant de clôturer.",
    )
  })

  it('découvert : rien à virer, le régulariser avant de clôturer ; pour un compte qui tenait le fonds, le texte de #912 b1', () => {
    expect(repris(-12_050)).toBe('Régulariser le découvert avant de clôturer.')
    expect(repris(-12_050, true)).toBe(
      "Régulariser le découvert, puis vérifier s'il reste le compte séparé du fonds de travaux ; sinon, le clôturer.",
    )
  })

  it('solde nul ou inconnu : aucune consigne (la confirmation n’affiche alors aucun avertissement de solde)', () => {
    for (const tenait of [false, true]) {
      expect(repris(0, tenait)).toBeNull()
      expect(repris(null, tenait)).toBeNull()
    }
  })

  it('tout autre compte : aucune consigne propre, quel que soit son solde', () => {
    const autres = (Object.keys(NATURES_COMPTE_BANCAIRE) as NatureCompteBancaire[]).filter((nature) => nature !== 'repris_ancien_gestionnaire')
    expect(autres.length).toBeGreaterThan(0)
    for (const nature of autres)
      for (const soldeCentimes of [150_000, -12_050, 0, null])
        expect(consigneClotureCompteRepris({ nature, soldeCentimes, tenaitFondsTravaux: false })).toBeNull()
  })
})

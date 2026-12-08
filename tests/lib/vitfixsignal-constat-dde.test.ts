// tests/lib/vitfixsignal-constat-dde.test.ts
//
// Proposition du constat amiable dégât des eaux après un signalement (brouillon du 08/12/2026, à valider par Frédéric) :
//   - type « Plomberie … » → proposé ;
//   - mots « fuite », « dégât des eaux », « infiltration », « inondation » dans la description → proposé,
//     casse et accents ignorés ;
//   - type « Sinistre (dégât des eaux, incendie) » : proposé seulement si la description parle d'eau (un incendie se
//     déclare à part, le constat amiable ne vaut que pour un dégât des eaux) ;
//   - autres signalements (ascenseur, éclairage…) → non proposé.
import { describe, expect, it } from 'vitest'
import { proposerConstatDdeQr, ADRESSE_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde'

describe('proposerConstatDdeQr', () => {
  it('propose le constat pour un signalement de plomberie', () => {
    expect(proposerConstatDdeQr({ type: 'Plomberie (fuite, colonne, robinetterie)', description: 'Robinet cassé' })).toBe(true)
  })

  it.each([
    'Il y a une FUITE au plafond de la salle de bain',
    'Dégât des eaux chez le voisin du dessous',
    'DEGATS DES EAUX dans la cave',
    "Infiltration par la toiture",
    'Le local poubelles est inondé',
    "Dégât d’eau dans l'escalier",
  ])('propose le constat quand la description dit : %s', (description) => {
    expect(proposerConstatDdeQr({ type: 'Autre', description })).toBe(true)
  })

  it("ne propose rien pour un incendie, même avec le type « Sinistre (dégât des eaux, incendie) »", () => {
    expect(proposerConstatDdeQr({ type: 'Sinistre (dégât des eaux, incendie)', description: 'Incendie dans le local poubelles' })).toBe(false)
    expect(proposerConstatDdeQr({ type: 'Autre', description: 'Sinistre dans le hall, départ de feu' })).toBe(false)
  })

  it("propose le constat pour le type « Sinistre » quand la description parle d'eau", () => {
    expect(proposerConstatDdeQr({ type: 'Sinistre (dégât des eaux, incendie)', description: "Dégât des eaux venant de l'appartement du dessus" })).toBe(true)
  })

  it("ne propose rien pour une fissure signalée en « Gros œuvre (fissure, infiltration) »", () => {
    expect(proposerConstatDdeQr({ type: 'Gros œuvre (fissure, infiltration)', description: 'Fissure sur la façade' })).toBe(false)
  })

  it('ne propose rien pour un autre problème', () => {
    expect(proposerConstatDdeQr({ type: 'Ascenseur', description: "L'ascenseur est bloqué au 3e étage" })).toBe(false)
    expect(proposerConstatDdeQr({ type: 'Éclairage', description: 'Ampoule grillée dans le couloir' })).toBe(false)
  })

  it('accepte des valeurs absentes', () => {
    expect(proposerConstatDdeQr({ type: null, description: undefined })).toBe(false)
  })

  it("pointe vers l'application web du constat", () => {
    expect(ADRESSE_CONSTAT_DDE).toBe('https://vitfix.fr/app/')
  })
})

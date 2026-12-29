import { describe, expect, it } from 'vitest'
import { comparerNombreLots, phraseEcartNombreLots } from '@/lib/administrateur-judiciaire/domain/alerte-mandataire-ad-hoc'

/**
 * Nombre de lots saisi sur la fiche de la copropriété comparé à la liste des lots du syndicat (J67, R32) : un seul
 * comptage et une seule phrase, pour l'alerte du mandataire ad hoc et pour l'écran « Lots & copropriétaires »
 * (décision du 18/12/2026). Le texte de l'alerte ne change pas (alerte-mandataire-ad-hoc.test.ts, non modifié).
 */

const lots = (...ids: string[]) => ids.map((id) => ({ id }))

describe('comparerNombreLots', () => {
  it('liste vide : non fournie, aucun écart (une liste pas encore chargée ne donne pas un faux écart)', () => {
    expect(comparerNombreLots(12, [])).toEqual({ lotsDeLaListe: null, ecart: false })
  })

  it('même nombre : aucun écart', () => {
    expect(comparerNombreLots(3, lots('L1', 'L2', 'L3'))).toEqual({ lotsDeLaListe: 3, ecart: false })
  })

  it('un lot cité deux fois compte une fois', () => {
    expect(comparerNombreLots(2, lots('L1', 'L2', 'L2'))).toEqual({ lotsDeLaListe: 2, ecart: false })
  })

  it('nombre différent : écart', () => {
    expect(comparerNombreLots(5, lots('L1', 'L2', 'L3'))).toEqual({ lotsDeLaListe: 3, ecart: true })
  })
})

describe('phraseEcartNombreLots', () => {
  it('la phrase de l’alerte, mot pour mot, avec ses espaces insécables (décision du 28/12/2026, point 1109-7)', () => {
    expect(phraseEcartNombreLots(5, 3)).toBe(
      'Nombre de lots saisi\u00A0: 5\u00A0; liste des lots du syndicat\u00A0: 3. Tous les lots comptent, caves et parkings compris (L. 1965 art. 1, I, et art. 29-1 A, al. 1\u00A0; J67, R32)\u00A0: vérifier le nombre saisi.',
    )
  })
})

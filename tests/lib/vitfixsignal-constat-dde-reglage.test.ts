import { describe, expect, it } from 'vitest'
import { constatDdeCabinetQrSchema } from '@/lib/validation'
import { adresseConstatDdeValideQr, adresseSaisieConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/reglage'

// Adresse du cabinet inscrite dans la rubrique « syndic ou gérant » du constat : une ligne, 10 à 200 caractères. La
// base refuse tout caractère de contrôle ; le navigateur et la route refusent les mêmes, séparateurs de ligne et de
// paragraphe Unicode compris (U+2028, U+2029 : correction du 08/12/2026), pour ne pas renvoyer un refus de la base.

const ADRESSE = '1 place Fictive, 75000 Paris'
const SEPARATEURS: ReadonlyArray<[string, string]> = [
  ['saut de ligne', '\n'], ['retour chariot', '\r'], ['tabulation', '\t'], ['ligne suivante (U+0085)', '\u0085'],
  ['séparateur de ligne (U+2028)', '\u2028'], ['séparateur de paragraphe (U+2029)', '\u2029'],
]

describe('réglage du constat dégât des eaux : adresse du cabinet', () => {
  it('vide (aucune adresse) ou une ligne de 10 à 200 caractères : acceptée', () => {
    expect(adresseConstatDdeValideQr('')).toBe(true)
    expect(adresseConstatDdeValideQr(ADRESSE)).toBe(true)
    expect(adresseConstatDdeValideQr('x'.repeat(9))).toBe(false)
    expect(adresseConstatDdeValideQr('x'.repeat(201))).toBe(false)
    expect(adresseSaisieConstatDdeQr(`  ${ADRESSE} `)).toBe(ADRESSE)
  })

  it.each(SEPARATEURS)('%s au milieu de l’adresse : refusée par le navigateur et par la route', (_nom, separateur) => {
    const adresse = `1 place Fictive${separateur}75000 Paris`
    expect(adresseConstatDdeValideQr(adresse)).toBe(false)
    expect(constatDdeCabinetQrSchema.safeParse({ active: false, logo: false, adresse }).success).toBe(false)
    expect(constatDdeCabinetQrSchema.safeParse({ active: true, logo: false, adresse, accordEcrit: true }).success).toBe(false)
  })

  it('la même adresse sur une ligne : acceptée par la route', () => {
    expect(constatDdeCabinetQrSchema.safeParse({ active: true, logo: false, adresse: ADRESSE, accordEcrit: true }).success).toBe(true)
  })
})

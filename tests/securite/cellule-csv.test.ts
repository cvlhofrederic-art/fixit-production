// tests/securite/cellule-csv.test.ts — neutraliserCelluleCsv (test d'intrusion du 18/12/2026, constats F5 et F18).
// Une cellule texte qui commence par =, +, -, @, une tabulation ou un retour chariot sort préfixée d'une apostrophe
// (règle de neutraliserCelluleCsvQr, Vitfix Signal) ; un nombre, ou un texte qui n'est qu'un nombre, reste intact pour
// que le tableur additionne encore un solde négatif. Données fictives seulement.

import { describe, expect, it } from 'vitest'
import { neutraliserCelluleCsv } from '@/lib/securite/cellule-csv'

describe('neutraliserCelluleCsv — texte qui deviendrait une formule', () => {
  it.each([
    ['=HYPERLINK("http://exemple.invalid";"Cliquez")', '\'=HYPERLINK("http://exemple.invalid";"Cliquez")'],
    ['=1+1', "'=1+1"],
    ['+33 6 00 00 00 00', "'+33 6 00 00 00 00"],
    ['-1+1', "'-1+1"],
    ['@SOMME(A1:A2)', "'@SOMME(A1:A2)"],
    ['\tcachée', "'\tcachée"],
    ['\rretour', "'\rretour"],
  ])('« %s » → « %s »', (brut, attendu) => {
    expect(neutraliserCelluleCsv(brut)).toBe(attendu)
  })
})

describe('neutraliserCelluleCsv — nombres intacts', () => {
  it.each([
    [-12.5, '-12.5'],
    [-5e-17, '-5e-17'],
    [0, '0'],
    [42, '42'],
    ['-12.50', '-12.50'],
    ['-12,50', '-12,50'],
    ['+3', '+3'],
  ])('%s → « %s »', (valeur, attendu) => {
    expect(neutraliserCelluleCsv(valeur)).toBe(attendu)
  })
})

describe('neutraliserCelluleCsv — le reste inchangé', () => {
  it('texte ordinaire, signe au milieu, cellule vide, null et undefined', () => {
    expect(neutraliserCelluleCsv('Résidence Exemple')).toBe('Résidence Exemple')
    expect(neutraliserCelluleCsv('Bât. A-B')).toBe('Bât. A-B')
    expect(neutraliserCelluleCsv('')).toBe('')
    expect(neutraliserCelluleCsv(null)).toBe('')
    expect(neutraliserCelluleCsv(undefined)).toBe('')
  })
})

// tests/securite/cellule-csv.test.ts — neutraliserCelluleCsv (test d'intrusion du 18/12/2026, constats F5 et F18).
// Une cellule texte qui commence par =, +, -, @, une tabulation ou un retour chariot sort préfixée d'une apostrophe
// (règle de neutraliserCelluleCsvQr, Vitfix Signal), derrière d'éventuels espaces ou guillemets de tête, de même que
// chaque morceau de la valeur qui suit un séparateur possible ou un retour à la ligne ; un nombre, ou un texte qui n'est qu'un nombre, reste intact pour que le tableur
// additionne encore un solde négatif. Données fictives seulement.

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

describe('neutraliserCelluleCsv — formule après un séparateur ou un retour à la ligne de la valeur', () => {
  it.each([
    ['x;=HYPERLINK(CHAR(104)&A2);y', "x;'=HYPERLINK(CHAR(104)&A2);y"],
    ['Exemple,=1+1', "Exemple,'=1+1"],
    ['ligne\n@SOMME(A1:A2)', "ligne\n'@SOMME(A1:A2)"],
    ['ligne\r-1+1', "ligne\r'-1+1"],
    ['a\t+33', "a\t'+33"],
    ['=1;=2', "'=1;'=2"],
    ['x;"=1+1&"', 'x;"\'=1+1&"'],
    ['x,""@SOMME(A1)', 'x,""\'@SOMME(A1)'],
  ])('%j → %j', (brut, attendu) => {
    expect(neutraliserCelluleCsv(brut)).toBe(attendu)
  })

  it('séparateur suivi d’autre chose : inchangé', () => {
    expect(neutraliserCelluleCsv('Dupont; Durand')).toBe('Dupont; Durand')
    expect(neutraliserCelluleCsv('12,50 €')).toBe('12,50 €')
    expect(neutraliserCelluleCsv('Bât. A-B, 2e étage')).toBe('Bât. A-B, 2e étage')
  })
})

describe('neutraliserCelluleCsv — formule derrière des espaces ou des guillemets de tête', () => {
  it.each([
    ['"=1+1"', '"\'=1+1"'],
    [' =1+1', " '=1+1"],
    ['  "@SOMME(A1:A2)"', '  "\'@SOMME(A1:A2)"'],
    ['"-1+1', '"\'-1+1'],
  ])('%j → %j', (brut, attendu) => {
    expect(neutraliserCelluleCsv(brut)).toBe(attendu)
  })

  it('espaces ou guillemets suivis d’autre chose : inchangé', () => {
    expect(neutraliserCelluleCsv('"Le Clos" Dupont')).toBe('"Le Clos" Dupont')
    expect(neutraliserCelluleCsv(' Dupont')).toBe(' Dupont')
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

// tests/lib/syndic-export-csv-formule.test.ts — toCsv du syndic v54 (test d'intrusion du 18/12/2026, constat F18).
// Noms, téléphones et libellés sont saisis ou importés : une cellule texte qui commence par =, +, -, @ sort préfixée
// d'une apostrophe, les guillemets restent doublés, et un solde débiteur ou un étage en sous-sol reste un nombre.
// Données fictives seulement.

import { describe, expect, it } from 'vitest'
import { toCsv } from '@/lib/syndic/v54/export-csv'
import { cellulesFormules, cellulesLues } from '../helpers/lecteur-csv'

describe('toCsv (syndic v54) — injection de formule (F18)', () => {
  it('texte qui commence par =, +, -, @ : apostrophe, puis guillemets doublés si besoin', () => {
    expect(toCsv(['Proprietário', 'Telefone'], [
      ['=HYPERLINK("http://exemple.invalid";"Clique")', '+351 900 000 000'],
      ['@SOMA(A1:A2)', '-1+1'],
    ])).toBe([
      'Proprietário;Telefone',
      '"\'=HYPERLINK(""http://exemple.invalid"";""Clique"")";\'+351 900 000 000',
      "'@SOMA(A1:A2);'-1+1",
    ].join('\r\n'))
  })

  it.each([',', ';'])('relu au séparateur « %s » : aucune cellule ne commence par une formule', (separateur) => {
    const texte = toCsv(['Nome', 'Notas', 'Morada'], [['Exemplo,=1+1', 'linha\n@SOMA(A1:A2)', 'Rua X,"=1+1&"']])
    expect(cellulesFormules(texte, separateur)).toEqual([])
  })

  it('tableur réglé sur la « , » (tout en colonne A), puis converti au « ; » : aucune formule', () => {
    const texte = toCsv(['Nome', 'Notas'], [['"=1+1"', ' "@SOMA(A1:A2)"'], ['x', '"-1+1"']])
    expect(cellulesLues(texte, ',').flatMap((cellule) => cellulesFormules(cellule, ';'))).toEqual([])
  })

  it('nombres intacts : étage en sous-sol, solde débiteur, montant écrit en texte', () => {
    expect(toCsv(['Andar', 'Saldo (€)', 'Montante'], [[-1, -120.5, '-12,50']])).toBe('Andar;Saldo (€);Montante\r\n-1;-120.5;-12,50')
  })
})

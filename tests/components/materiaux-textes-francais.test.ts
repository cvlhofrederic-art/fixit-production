// tests/components/materiaux-textes-francais.test.ts
//
// Matériaux (components/dashboard/MateriauxSection.tsx, artisan et société BTP) : deux textes français relevés le
// 18/12/2026, « adaptés à votre região » (mot portugais dans la phrase française) et « Offres reconstitionnées »
// (pour « reconditionnées », déjà juste dans l'autre présentation de la même liste). La liste des offres n'apparaît
// qu'après une recherche par l'IA : on lit la source plutôt que de simuler la recherche.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const source = readFileSync(resolve(__dirname, '../../components/dashboard/MateriauxSection.tsx'), 'utf8')

it('Matériaux : textes français sans mot portugais ni coquille', () => {
  expect(source).toContain('des résultats adaptés à votre région')
  expect(source).not.toContain('votre região')
  expect(source).not.toContain('reconstitionn')
  // Titre des offres reconditionnées : le même dans les deux présentations de la liste.
  expect(source.match(/'reconditionnées \/ déstockage'/g)).toHaveLength(2)
})

// La description d'une ligne s'écrit dans une zone de texte : ses retours à la ligne se retrouvent sur le PDF.
import { expect, it } from 'vitest'
import { entreePdfV3, LIGNE_V3, textesPdfV3 } from '../helpers/entree-pdf-v3'

it('description sur deux lignes, puis étapes : chacune sur sa ligne du PDF', async () => {
  const ligne = { ...LIGNE_V3, lineDetail: 'Deux passes\nAvec filet', etapes: [{ id: 'e1', ordre: 1, designation: 'Lavage' }] }
  const textes = await textesPdfV3(entreePdfV3({ lines: [ligne], laborLines: [ligne] }))
  const debut = textes.indexOf('Deux passes')
  expect(debut).toBeGreaterThan(-1)
  expect(textes[debut + 1]).toBe('Avec filet')
  expect(textes.indexOf('1. Lavage')).toBeGreaterThan(debut)
})

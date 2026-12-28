// Ce que Fixy répond après le scan d'un ticket de caisse (lib/ticket-scanne.ts). Les lignes du devis (materiauxDuTicket,
// prestationsDuTicket) sont éprouvées avec la fenêtre du scan : tests/components/fixy-ticket-devis.test.tsx.
import { describe, expect, it } from 'vitest'
import { annonceDuTicket, prixDuTicketHorsTaxes } from '@/lib/ticket-scanne'

const ARTICLES = [
  { description: 'Ciment', qty: 3, unit: 'sac', priceHT: 11.5 },
  { description: 'Membrane', qty: 12.5, unit: 'm²', priceHT: 4.6 },
]
// Espaces insécables des montants ramenées à des espaces simples.
const lignesDe = (texte: string) => texte.split('\n').map((ligne) => ligne.replaceAll(/\s/g, ' '))

describe('annonceDuTicket', () => {
  it('français : articles, total et devis qui s’ouvre', () => {
    expect(lignesDe(annonceDuTicket(ARTICLES, 'Matériaux du Banc', { isPt: false, societeBtp: true, avecTva: true }))).toEqual([
      '📋 **Ticket scanné (Matériaux du Banc)**', '',
      '• Ciment (x3) : 11,50 € HT', '• Membrane (x12,5) : 4,60 € HT', '',
      '**Total HT (avec marge) : 92,00 €**', '',
      "Un nouveau devis s'ouvre avec ces articles, dans le tableau des matériaux. Vérifiez-le, puis enregistrez-le.",
    ])
  })

  it('portugais, magasin illisible : même réponse, sans nom de magasin', () => {
    expect(lignesDe(annonceDuTicket(ARTICLES, '', { isPt: true, societeBtp: true, avecTva: true }))).toEqual([
      '📋 **Talão digitalizado**', '',
      '• Ciment (x3): 11,50 € s/ IVA', '• Membrane (x12,5): 4,60 € s/ IVA', '',
      '**Total s/ IVA (com margem): 92,00 €**', '',
      'Vai abrir-se um novo orçamento com estes artigos, na tabela de materiais. Verifique-o e guarde-o.',
    ])
  })

  it('artisan sans TVA : ni « HT », ni tableau des matériaux', () => {
    expect(lignesDe(annonceDuTicket(ARTICLES, 'Matériaux du Banc', { isPt: false, societeBtp: false, avecTva: false }))).toEqual([
      '📋 **Ticket scanné (Matériaux du Banc)**', '',
      '• Ciment (x3) : 11,50 €', '• Membrane (x12,5) : 4,60 €', '',
      '**Total (avec marge) : 92,00 €**', '',
      "Un nouveau devis s'ouvre avec ces articles. Vérifiez-le, puis enregistrez-le.",
    ])
  })
})

describe('prixDuTicketHorsTaxes', () => {
  const lines = [{ totalPrice: 30 }, { totalPrice: 70 }]
  it.each([
    ['ticket sans total HT', { totalHT: null, totalTTC: 100 }, false],
    ['somme égale au total TTC', { totalHT: 83.33, totalTTC: 100 }, false],
    ['somme égale au total HT', { totalHT: 100, totalTTC: 120 }, true],
    ['somme égale au total HT, aux arrondis près', { totalHT: 100.04, totalTTC: 123.05 }, true],
    ['deux totaux identiques', { totalHT: 100, totalTTC: 100 }, false],
    ['article manquant, aucun total retrouvé', { totalHT: 125, totalTTC: 150 }, false],
    ['aucun total lu', {}, false],
  ])('%s', (_cas, totaux, attendu) => {
    expect(prixDuTicketHorsTaxes({ lines, ...totaux })).toBe(attendu)
  })
})

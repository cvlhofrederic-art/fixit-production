// Ce que Fixy répond à une société BTP après le scan d'un ticket de caisse (lib/btp/ticket-scanne.ts). Les lignes du devis
// (materiauxDuTicket) sont éprouvées avec la fenêtre du scan : tests/components/fixy-ticket-devis.test.tsx.
import { describe, expect, it } from 'vitest'
import { annonceDuTicket } from '@/lib/btp/ticket-scanne'

const ARTICLES = [
  { description: 'Ciment', qty: 3, unit: 'sac', priceHT: 11.5 },
  { description: 'Membrane', qty: 12.5, unit: 'm²', priceHT: 4.6 },
]
// Espaces insécables des montants ramenées à des espaces simples.
const lignesDe = (texte: string) => texte.split('\n').map((ligne) => ligne.replaceAll(/\s/g, ' '))

describe('annonceDuTicket', () => {
  it('français : articles, total et devis qui s’ouvre', () => {
    expect(lignesDe(annonceDuTicket(ARTICLES, 'Matériaux du Banc', false))).toEqual([
      '📋 **Ticket scanné (Matériaux du Banc)**', '',
      '• Ciment (x3) : 11,50 € HT', '• Membrane (x12,5) : 4,60 € HT', '',
      '**Total HT (avec marge) : 92,00 €**', '',
      "Un nouveau devis s'ouvre avec ces articles, dans le tableau des matériaux. Vérifiez-le, puis enregistrez-le.",
    ])
  })

  it('portugais, magasin illisible : même réponse, sans nom de magasin', () => {
    expect(lignesDe(annonceDuTicket(ARTICLES, '', true))).toEqual([
      '📋 **Talão digitalizado**', '',
      '• Ciment (x3): 11,50 € s/ IVA', '• Membrane (x12,5): 4,60 € s/ IVA', '',
      '**Total s/ IVA (com margem): 92,00 €**', '',
      'Vai abrir-se um novo orçamento com estes artigos, na tabela de materiais. Verifique-o e guarde-o.',
    ])
  })
})

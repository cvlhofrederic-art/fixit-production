// tests/lib/alertes-bourse.test.ts — alertes de la Bourse dans la cloche (26/12/2026).

import { describe, expect, it } from 'vitest'
import { alerteNouveauMarche, alerteSousTraitance } from '@/lib/alertes-bourse'

const entreprise = (language?: string | null, distance_km = 7.6) => ({ user_id: 'compte-1', language, distance_km })

describe('Alertes de la Bourse', () => {
  it.each([['fr'], [null], [undefined]])('fiche en « %s » : en français', (langue) => {
    expect(alerteNouveauMarche(entreprise(langue), 'telhados').body).toBe("Un appel d'offres (Toitures) à environ 8 km correspond à votre profil.")
  })

  it('une annonce tout près dit 1 km, jamais 0 ; un métier inconnu garde son code', () => {
    expect(alerteNouveauMarche(entreprise('pt', 0.1), 'novo_oficio').body).toBe('Um pedido de orçamento (novo_oficio) a cerca de 1 km corresponde ao seu perfil.')
  })

  it('offre de sous-traitance, fiche en portugais', () => {
    expect(alerteSousTraitance(entreprise('pt'), { titre: 'Reboco de moradia', societe: 'Obras Exemplo Lda', categorie: 'construcao', ville: 'Braga' })).toEqual({
      artisan_id: 'compte-1', type: 'marche_new', read: false, title: 'Subempreitada: Reboco de moradia',
      body: 'A empresa "Obras Exemplo Lda" procura um subempreiteiro (Construção Civil) em Braga.',
    })
  })
})

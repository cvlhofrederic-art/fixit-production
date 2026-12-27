import { describe, expect, it } from 'vitest'
import { rubriquesManquantes, type ComplementsDuProfil, type RubriqueDuProfil } from '@/lib/btp/profil-societe'

const FICHE = {
  email: 'essai@example.test', phone: '1', bio: 'Présentation', rcs_number: 'R1', ape_code: 'A1', share_capital: '1', tva_intra: 'T1',
  insurance_number: 'P1', mediator_name: 'Médiateur',
}
const COMPLEMENTS: ComplementsDuProfil = {
  paiement: { paiement_modes: [{ type: 'virement', iban: 'XX00', actif: true }] },
  zones: { regions: [], departments: [], cities: ['Ville'] },
  conditions: { visite: 'gratuite' },
}
const TOUTES: RubriqueDuProfil[] = [
  'email', 'telephone', 'presentation', 'registre', 'activite', 'capital', 'taxe', 'police', 'mediateur', 'iban', 'zones', 'conditions',
]

describe('Mon profil : rubriques encore vides', () => {
  it('douze rubriques : aucune si tout est rempli, toutes si rien ne l\'est', () => {
    expect(rubriquesManquantes(FICHE, COMPLEMENTS)).toEqual([])
    expect(rubriquesManquantes({}, { paiement: {}, zones: null, conditions: null })).toEqual(TOUTES)
  })

  it.each([
    ['email', { email: '   ' }], ['telephone', { phone: null }], ['registre', { rcs_number: '' }], ['activite', { ape_code: undefined }],
    ['capital', { share_capital: '' }], ['taxe', { tva_intra: '' }], ['police', { insurance_number: '' }], ['mediateur', { mediator_name: '' }],
  ] as const)('%s vide : elle seule manque', (rubrique, champ) => {
    expect(rubriquesManquantes({ ...FICHE, ...champ }, COMPLEMENTS)).toEqual([rubrique])
  })

  it('une présentation réduite au repère des prestations par jour est vide ; un capital écrit en nombre compte', () => {
    expect(rubriquesManquantes({ ...FICHE, bio: ' <!--DS:{"1":["a"]}-->' }, COMPLEMENTS)).toEqual(['presentation'])
    expect(rubriquesManquantes({ ...FICHE, bio: 'Texte <!--DS:{}-->', share_capital: 5000 }, COMPLEMENTS)).toEqual([])
  })

  it.each([
    ['inactif', [{ type: 'virement', iban: 'XX00', actif: false }]], ['sans IBAN', [{ type: 'virement', iban: ' ', actif: true }]],
    ['autre moyen', [{ type: 'cheque', iban: 'XX00', actif: true }]], ['liste abîmée', [null]], ['pas une liste', 'virement'],
  ])('IBAN : un virement %s n\'imprime rien sur un document', (_cas, modes) => {
    expect(rubriquesManquantes(FICHE, { ...COMPLEMENTS, paiement: { paiement_modes: modes as never } })).toEqual(['iban'])
  })

  it('zones et conditions abîmées ou sans contenu : vides', () => {
    for (const zones of ['Ville', { cities: 'Ville' }, { regions: [], departments: [] }]) {
      expect(rubriquesManquantes(FICHE, { ...COMPLEMENTS, zones })).toEqual(['zones'])
    }
    for (const conditions of ['gratuite', {}, { visite: 'inconnue' }]) {
      expect(rubriquesManquantes(FICHE, { ...COMPLEMENTS, conditions })).toEqual(['conditions'])
    }
  })
})

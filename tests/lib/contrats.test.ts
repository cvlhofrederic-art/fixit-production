// tests/lib/contrats.test.ts
//
// Clés et référence d'un contrat (lib/contrats.ts). Un contrat garde le libellé de la langue où il a été créé. Les
// libellés sont relus ici dans locales/fr.json et locales/pt.json : en changer un sans compléter la table de
// lib/contrats.ts laisserait sans clé, donc hors des filtres, les contrats créés ensuite.

import { describe, expect, it } from 'vitest'
import {
  CLES_PERIODICITES_CONTRAT, CLES_STATUTS_CONTRAT, CLES_TYPES_CONTRAT,
  cleDuStatutContrat, cleDuTypeContrat, estContratDeSousTraitance, referenceContrat,
} from '@/lib/contrats'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'

describe('clé d’un libellé enregistré', () => {
  it.each([
    ['français', fr.proDash.gestionnaire.contrats],
    ['portugais', pt.proDash.gestionnaire.contrats],
  ])('%s : chaque type et chaque statut du formulaire redonne sa clé', (_langue, libelles) => {
    expect(CLES_TYPES_CONTRAT.map(cle => cleDuTypeContrat(libelles[cle]))).toEqual([...CLES_TYPES_CONTRAT])
    expect(CLES_STATUTS_CONTRAT.map(cle => cleDuStatutContrat(libelles[cle]))).toEqual([...CLES_STATUTS_CONTRAT])
    expect(CLES_PERIODICITES_CONTRAT.filter(cle => !libelles[cle])).toEqual([])
  })

  it('majuscules et espaces ne comptent pas ; un libellé inconnu, vide ou absent n’a pas de clé', () => {
    expect([cleDuTypeContrat(' SEGURO '), cleDuStatutContrat('expirado ')]).toEqual(['assurance', 'expireStat'])
    for (const libelle of ['Entretien', '', undefined]) {
      expect([cleDuTypeContrat(libelle), cleDuStatutContrat(libelle)]).toEqual([undefined, undefined])
    }
  })

  it('sous-traitance : ce type seulement, dans les deux langues', () => {
    expect(['Sous-traitance', 'subempreitada', 'Prestation', undefined].map(estContratDeSousTraitance))
      .toEqual([true, true, false, false])
  })
})

it('référence : les six derniers caractères de l’identifiant, en majuscules', () => {
  expect(['1798104615123', 'c-00ab9f', '7'].map(id => referenceContrat({ id })))
    .toEqual(['CTR-615123', 'CTR-00AB9F', 'CTR-7'])
})

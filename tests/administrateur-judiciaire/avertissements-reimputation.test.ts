import { describe, expect, it } from 'vitest'
import { avertissementsDeLaReimputation, statutRecouvrementIllisible, type PositionDuCompte } from '@/lib/administrateur-judiciaire/domain/avertissements-reimputation'

/**
 * Décision du 30/11/2026 (#829, question 17 : « un avertissement tracé, avec l'écran ») — faits que VitFix connaît sur
 * un compte réimputé, signalés sans bloquer : changement de propriétaire pendant la période réimputée, dossier de
 * recouvrement ouvert. Données fictives : la période réimputée part du 20/12/2026 (date de l'encaissement en cause).
 */

const DEPUIS = '2026-12-20'
const enPlace = (surcharge: Partial<PositionDuCompte> = {}): PositionDuCompte => ({ lot: '1', dateEntree: '2020-01-01', dateSortie: null, ...surcharge })

describe('avertissements d’une réimputation (décision du 30/11/2026, question 17)', () => {
  it('aucun fait : aucun avertissement', () => {
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace()], dossiers: [] })).toEqual([])
  })

  it('position sortie après l’encaissement en cause : changement de propriétaire ; sortie avant : rien', () => {
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ dateSortie: '2027-02-01' })], dossiers: [] })).toEqual([
      {
        type: 'changement-de-proprietaire',
        le: '2027-02-01',
        message:
          'Lot 1 : position sortie le 01/02/2027, après le 20/12/2026, date de l’encaissement en cause : changement de propriétaire pendant la période réimputée ; un état daté ou les comptes de la mutation ont pu reposer sur l’imputation d’avant.',
      },
    ])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ dateSortie: '2026-12-19' })], dossiers: [] })).toEqual([])
  })

  it('le jour même de l’encaissement en cause : signalé, et le message ne dit pas « après » (il reste figé dans l’historique)', () => {
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ dateSortie: DEPUIS })], dossiers: [] })).toEqual([
      {
        type: 'changement-de-proprietaire',
        le: DEPUIS,
        message:
          'Lot 1 : position sortie le 20/12/2026, le jour même de l’encaissement en cause : changement de propriétaire pendant la période réimputée ; un état daté ou les comptes de la mutation ont pu reposer sur l’imputation d’avant.',
      },
    ])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ lot: '4', dateEntree: DEPUIS, natureMutation: 'onereuse' })], dossiers: [] })).toEqual([
      {
        type: 'changement-de-proprietaire',
        le: DEPUIS,
        message:
          'Lot 4 : entrée par mutation à titre onéreux le 20/12/2026, le jour même de l’encaissement en cause : changement de propriétaire pendant la période réimputée ; un état daté ou les comptes de la mutation ont pu reposer sur l’imputation d’avant.',
      },
    ])
  })

  it('entrée par une mutation (nature connue) après l’encaissement en cause : signalée ; entrée d’origine ou reprise (nature inconnue) : rien', () => {
    const entree = enPlace({ lot: '4', dateEntree: '2027-01-10', natureMutation: 'succession' })
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [entree], dossiers: [] })).toEqual([
      {
        type: 'changement-de-proprietaire',
        le: '2027-01-10',
        message:
          'Lot 4 : entrée par succession le 10/01/2027, après le 20/12/2026, date de l’encaissement en cause : changement de propriétaire pendant la période réimputée ; un état daté ou les comptes de la mutation ont pu reposer sur l’imputation d’avant.',
      },
    ])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ dateEntree: '2027-01-10' })], dossiers: [] })).toEqual([])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ dateEntree: '2027-01-10', natureMutation: null })], dossiers: [] })).toEqual([])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [enPlace({ dateEntree: '2026-06-01', natureMutation: 'onereuse' })], dossiers: [] })).toEqual([])
  })

  it('dossier de recouvrement ouvert, quelle que soit sa date : signalé avec son étape ; dossier soldé : rien', () => {
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [], dossiers: [{ etape: 'mise_en_demeure', depuis: '2026-11-05' }] })).toEqual([
      {
        type: 'recouvrement-ouvert',
        le: '2026-11-05',
        message:
          'Dossier de recouvrement ouvert sur l’ancienne fiche reprise par ce compte (étape « Mise en demeure » depuis le 05/11/2026) : relances, mise en demeure ou procédure ont pu reposer sur l’imputation d’avant.',
      },
    ])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [], dossiers: [{ etape: 'amiable', depuis: null }] })).toEqual([
      {
        type: 'recouvrement-ouvert',
        le: null,
        message:
          'Dossier de recouvrement ouvert sur l’ancienne fiche reprise par ce compte (étape « Relance amiable ») : relances, mise en demeure ou procédure ont pu reposer sur l’imputation d’avant.',
      },
    ])
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [], dossiers: [{ etape: 'solde', depuis: '2027-01-02' }] })).toEqual([])
  })

  it('choix par défaut enc-28 B : statut vide ou d’une étape inconnue lu « Statut illisible », et non « Relance amiable »', () => {
    for (const statut of ['', undefined, null, 'inconnue:2026-11-05']) expect(statutRecouvrementIllisible(statut), String(statut)).toBe(true)
    for (const statut of ['amiable', 'mise_en_demeure:2026-11-05']) expect(statutRecouvrementIllisible(statut), statut).toBe(false)
    expect(avertissementsDeLaReimputation(DEPUIS, { positions: [], dossiers: [{ etape: 'amiable', depuis: null, illisible: true }] })).toEqual([
      {
        type: 'recouvrement-ouvert',
        le: null,
        message:
          'Dossier de recouvrement ouvert sur l’ancienne fiche reprise par ce compte (étape « Statut illisible ») : relances, mise en demeure ou procédure ont pu reposer sur l’imputation d’avant.',
      },
    ])
  })

  it('plusieurs faits : les changements de propriétaire dans l’ordre des dates, puis les dossiers', () => {
    const avertissements = avertissementsDeLaReimputation(DEPUIS, {
      positions: [enPlace({ lot: '2', dateSortie: '2027-03-01' }), enPlace({ lot: '1', dateSortie: '2027-01-05' })],
      dossiers: [{ etape: 'procedure', depuis: '2026-09-01' }],
    })
    expect(avertissements.map((a) => [a.type, a.le])).toEqual([
      ['changement-de-proprietaire', '2027-01-05'],
      ['changement-de-proprietaire', '2027-03-01'],
      ['recouvrement-ouvert', '2026-09-01'],
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { controlerSaisieArrete } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import {
  evaluerFicheSinistre,
  retenirMontantLisible,
  valeursNouvelleDeclaration,
  type ValeursFicheSinistre,
} from '@/components/administrateur-judiciaire/modules/technique/sinistres/formulaire-sinistre'
import { saisieEurosVersCentimes } from '@/lib/administrateur-judiciaire/domain/fiche-sinistre'
import { parserMontant } from '@/lib/administrateur-judiciaire/domain/import/csv'
import { parserMontantSaisi, pointAmbigu } from '@/lib/administrateur-judiciaire/domain/montant-saisi'
import { lireSaisieSoldeOuverture } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * « 1.500 » refusé dans les champs de montant tapés à la main (réponses du référent métier du 09/12/2026, #988 · c5,
 * choix A : « les champs de montant tapés à la main refusent « 1.500 », comme le champ du plafond, avec leur message
 * habituel de montant illisible »). Un point suivi d'exactement trois chiffres, sans virgule, était lu comme une décimale :
 * « 1.500 » donnait 1,50 €, mille fois moins que voulu, sans refus ni avertissement. Champs visés : le solde d'ouverture
 * d'un compte (« Nouveau compte bancaire » et « Modifier »), le solde banque d'un nouvel arrêté (écran « Banque et
 * recouvrement ») ; « Indemnité immédiate » et « Indemnité différée » de la fiche sinistre. Les autres formes acceptées
 * gardent leur lecture.
 */

const AUJOURDHUI = '2026-06-04'
const AU = '2026-06-01'

const REFUS_SOLDE_OUVERTURE = 'Solde d’ouverture illisible : montant en euros attendu (ex. 1 234,56 ; négatif pour un découvert).'
const REFUS_SOLDE_BANQUE = 'Solde banque illisible : montant en euros attendu (ex. 1 234,56 ; négatif pour un découvert).'
const REFUS_INDEMNITE_IMMEDIATE = 'Indemnité immédiate illisible : montant en euros positif, deux décimales au plus.'
const REFUS_INDEMNITE_DIFFEREE = 'Indemnité différée illisible : montant en euros positif, deux décimales au plus.'

/** Point suivi de trois chiffres, sans virgule : refusé (lu jusqu'ici 1,50 € ou 12,00 €). */
const REFUSES = ['1.500', '12.000 €', '1.500 €', '0.500', '1.000', '1500.000']
/** Le même, négatif : seuls les soldes acceptent un montant négatif (découvert). */
const REFUSES_NEGATIFS = ['-1.500', '1.500-', '(1.500)', '-0.500']

/** Formes acceptées avant la correction, lues de même après : saisie → centimes. */
const INCHANGES: ReadonlyArray<readonly [string, number]> = [
  ['1 500', 150000],
  ['1500', 150000],
  ['1500,50', 150050],
  ['1500.50', 150050],
  ['1 500,50 €', 150050],
  ['1.500,00', 150000],
  ['1,5', 150],
  ['1.5', 150],
  ['12.50', 1250],
  ['0', 0],
]

const soldeOuverture = (montant: string) => lireSaisieSoldeOuverture({ montant, au: AU }, AUJOURDHUI)

const ficheAvecIndemnites = (indemniteImmediate: string, indemniteDifferee: string): ValeursFicheSinistre => ({
  ...valeursNouvelleDeclaration({ coproprieteId: 'C3', mandatId: '', numero: 'TL.00010', aujourdhui: '2026-11-06' }),
  type: 'Vol',
  dateSurvenance: '2026-10-01',
  indemniteImmediate,
  indemniteDifferee,
})
const evaluer = (valeurs: ValeursFicheSinistre) => evaluerFicheSinistre(valeurs, { aujourdhui: '2026-11-06' })

describe('règle commune (domain/montant-saisi.ts) : celle du champ du plafond de #988', () => {
  it.each(['1.500', '12.000 €', '1.500 €', '-1.500', '1.500-', '(1.500)', '1.500.000'])('« %s » : point suivi de trois chiffres, sans virgule', (saisie) => {
    expect(pointAmbigu(saisie)).toBe(true)
  })

  it.each(['1.500,00', '1500.50', '1.5', '12.50', '1 500', '1500', '1,5', '1,500', '1.5000', ''])('« %s » : pas de point ambigu', (saisie) => {
    expect(pointAmbigu(saisie)).toBe(false)
  })

  it('parserMontantSaisi : null pour un point ambigu, sinon la lecture de parserMontant', () => {
    expect(parserMontantSaisi('1.500')).toBeNull()
    expect(parserMontantSaisi('12.000 €')).toBeNull()
    for (const saisie of ['1 500', '1500', '1500,50', '1500.50', '1 500,50 €', '1.500,00', '1,5', '1.5', '-35,5', '0', '', 'abc'])
      expect(parserMontantSaisi(saisie)).toBe(parserMontant(saisie))
  })

  it('imports CSV non visés : parserMontant lit toujours « 1.500 » comme 1,5', () => {
    expect(parserMontant('1.500')).toBe(1.5)
  })
})

describe('solde d’ouverture d’un compte (« Nouveau compte bancaire », « Modifier ») : « 1.500 » refusé', () => {
  it.each([...REFUSES, ...REFUSES_NEGATIFS])('« %s » : refus, message habituel du montant illisible', (saisie) => {
    expect(() => soldeOuverture(saisie)).toThrow(REFUS_SOLDE_OUVERTURE)
  })

  it.each(INCHANGES)('« %s » : lu comme avant (%i centimes)', (saisie, centimes) => {
    expect(soldeOuverture(saisie)).toEqual({ centimes, au: AU })
  })

  it('négatif sans point des milliers : lu comme avant (découvert)', () => {
    expect(soldeOuverture('-35,5')).toEqual({ centimes: -3550, au: AU })
    expect(soldeOuverture('-1 500')).toEqual({ centimes: -150000, au: AU })
  })
})

describe('solde banque d’un nouvel arrêté (« Banque et recouvrement ») : « 1.500 » refusé', () => {
  it.each([...REFUSES, ...REFUSES_NEGATIFS])('« %s » : refus, message habituel du montant illisible', (saisie) => {
    expect(controlerSaisieArrete({ date: AU, soldeBanque: saisie }, AUJOURDHUI)).toEqual({ erreur: REFUS_SOLDE_BANQUE })
  })

  it.each(INCHANGES)('« %s » : lu comme avant (%i centimes)', (saisie, centimes) => {
    expect(controlerSaisieArrete({ date: AU, soldeBanque: saisie }, AUJOURDHUI)).toEqual({
      saisie: { dateArrete: AU, soldeBanqueCentimes: centimes },
    })
  })

  it('négatif sans point des milliers : lu comme avant (découvert)', () => {
    expect(controlerSaisieArrete({ date: AU, soldeBanque: '-35,5' }, AUJOURDHUI)).toEqual({
      saisie: { dateArrete: AU, soldeBanqueCentimes: -3550 },
    })
  })
})

describe('fiche sinistre, « Indemnité immédiate » et « Indemnité différée » : « 1.500 » refusé', () => {
  it.each(REFUSES)('« %s » : refus de chaque champ, message habituel du montant illisible', (saisie) => {
    expect(saisieEurosVersCentimes(saisie)).toBeNull()
    const immediate = evaluer(ficheAvecIndemnites(saisie, ''))
    expect(immediate.saisie).toBeNull()
    expect(immediate.erreursChamps).toEqual({ indemniteImmediate: REFUS_INDEMNITE_IMMEDIATE })
    const differee = evaluer(ficheAvecIndemnites('', saisie))
    expect(differee.saisie).toBeNull()
    expect(differee.erreursChamps).toEqual({ indemniteDifferee: REFUS_INDEMNITE_DIFFEREE })
  })

  it.each(INCHANGES)('« %s » : lu comme avant (%i centimes)', (saisie, centimes) => {
    expect(saisieEurosVersCentimes(saisie)).toBe(centimes)
    const evaluation = evaluer(ficheAvecIndemnites(saisie, saisie))
    expect(evaluation.erreursChamps).toEqual({})
    expect(evaluation.saisie).toMatchObject({ indemniteImmediateCentimes: centimes, indemniteDiffereeCentimes: centimes })
  })

  it('synthèse pendant la frappe : « 1.500 » ne remplace pas le dernier montant lisible', () => {
    const precedents = { indemniteImmediate: '1,50', indemniteDifferee: '' }
    expect(retenirMontantLisible(precedents, 'indemniteImmediate', '1.500')).toBe(precedents)
    expect(retenirMontantLisible(precedents, 'indemniteImmediate', '1500')).toEqual({ ...precedents, indemniteImmediate: '1500' })
  })
})

import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  LIBELLES_CAUSE,
  LIBELLES_STATUT,
  avantApres,
  avertissementDureeExercice,
  comptesAEncaisser,
  exerciceManquant,
  indicateursEncaissements,
  joursDeLaSaisie,
  joursDeLAnnulationPourErreur,
  joursDuRejet,
  jourManquant,
  lignesEncaissements,
  type DonneesVueEncaissements,
  type EncaissementVu,
  type ReimputationsDUnApercu,
} from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import type {
  DonneesEncaissementsLues,
  ResultatAnnulationEncaissement,
  ResultatAnnulationPourErreur,
  ResultatEncaissements,
} from '@/lib/administrateur-judiciaire/db/encaissements'
import type { EncaissementCoproprietaireEnregistre } from '@/lib/administrateur-judiciaire/db/schema'
import type { BornesExercice } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import type { ImputationEcrite, ReimputationEcrite } from '@/lib/administrateur-judiciaire/domain/postes-comptes'

/**
 * Vue de l'écran des encaissements, à brancher (encaissements-vue.ts) : calculs purs sur la lecture de l'écran
 * (lireDonneesEncaissements), sans écran ni base. Données fictives.
 */

const EXERCICES: BornesExercice[] = [
  { nom: '2026', ouverture: '2026-01-01', cloture: '2026-12-31' },
  { nom: '2027', ouverture: '2027-01-01', cloture: '2027-12-31' },
]

const imputation = (lignes: [string, number][], reste = 0): ImputationEcrite => ({
  lignes: lignes.map(([posteId, montantCentimes]) => ({ posteId, montantCentimes, appelId: posteId.split(':')[0], typeAppel: 'Budget', planCompte: '45000' })),
  resteAImputerCentimes: reste,
  designationsIgnorees: [],
  designationPartielleRefusee: false,
  imputerSurAVenir: false,
})

const encaissement = (id: string, surcharge: Partial<EncaissementVu> = {}): EncaissementVu => ({
  id,
  compteId: 'c1',
  date: '2027-01-15',
  montantCentimes: 27_000,
  piece: { mode: 'Virement', numero: `VIR-${id}`, banqueEmettrice: null, libelle: null, remiseId: null },
  statut: 'Enregistré',
  traitementId: 'P3',
  rapprochement: null,
  imputation: imputation([['A1:L1', 27_000]]),
  ...surcharge,
})

const rejet = { le: '2027-01-25', motif: 'Chèque impayé', piece: 'AVIS-1', traitementId: 'P9', dateComptable: '2027-01-25', mention: 'Annule la pièce n° 4' }

function donnees(surcharge: Partial<DonneesVueEncaissements> = {}): DonneesVueEncaissements {
  return {
    etat: { encaissements: [], soldes: [], ecarts: [] },
    comptes: [
      { id: 'c2', serie: '2', libelle: 'Copropriétaire 2 (fictif)' },
      { id: 'c1', serie: '1', libelle: 'Copropriétaire 1 (fictif)' },
    ],
    exercices: EXERCICES,
    pieces: [
      { id: 'P3', numero: 3, statut: 'Enregistré', date: '2027-01-15' },
      { id: 'P4', numero: 4, statut: 'Enregistré', date: '2027-01-20' },
      { id: 'P5', numero: 5, statut: 'Imputé', date: '2027-01-22' },
    ],
    ...surcharge,
  }
}

describe('la lecture de l’écran convient à la vue', () => {
  it('DonneesEncaissementsLues se passe telle quelle', () => {
    expectTypeOf<DonneesEncaissementsLues>().toExtend<DonneesVueEncaissements>()
    expectTypeOf<EncaissementCoproprietaireEnregistre>().toExtend<EncaissementVu>()
    expectTypeOf<ResultatEncaissements>().toExtend<ReimputationsDUnApercu>()
    expectTypeOf<ResultatAnnulationEncaissement>().toExtend<ReimputationsDUnApercu>()
    expectTypeOf<ResultatAnnulationPourErreur>().toExtend<ReimputationsDUnApercu>()
  })
})

describe('lignes du tableau', () => {
  it('dans l’ordre de l’état, avec la pièce, le compte, le mode, l’imputé, le reliquat et le statut', () => {
    const d = donnees({
      etat: {
        encaissements: [
          encaissement('e1', { imputation: imputation([['A1:L1', 20_000]], 7_000) }),
          encaissement('e2', { compteId: 'c2', traitementId: 'P4', date: '2027-01-20', annulation: rejet, statut: 'Annulé' }),
          encaissement('e3', { traitementId: 'P4', date: '2027-01-20', annulation: { ...rejet, nature: 'erreur-saisie' }, statut: 'Annulé' }),
          encaissement('e4', { traitementId: 'P5', date: '2027-01-22', statut: 'Rapproché' }),
        ],
        soldes: [],
        ecarts: [],
      },
    })
    const lignes = lignesEncaissements(d)
    expect(lignes.map((l) => [l.id, l.pieceNumero, l.serie, l.mode, l.numero, l.montantCentimes, l.imputeCentimes, l.resteAImputerCentimes, l.statut])).toEqual([
      ['e1', 3, '1', 'Virement', 'VIR-e1', 27_000, 20_000, 7_000, 'enregistre'],
      ['e2', 4, '2', 'Virement', 'VIR-e2', 27_000, 27_000, 0, 'annule-rejet'],
      ['e3', 4, '1', 'Virement', 'VIR-e3', 27_000, 27_000, 0, 'annule-erreur'],
      ['e4', 5, '1', 'Virement', 'VIR-e4', 27_000, 27_000, 0, 'rapproche'],
    ])
    expect(lignes.map((l) => LIBELLES_STATUT[l.statut])).toEqual(['Enregistré', 'Annulé (rejet de la banque)', 'Annulé (erreur de saisie)', 'Rapproché'])
    expect(lignes[1].libelleCompte).toBe('Copropriétaire 2 (fictif)')
  })

  it('historique des réimputations : jour, cause, pièce de reclassement ou mise à jour sans pièce, avertissements', () => {
    const avertissement = { type: 'recouvrement-ouvert' as const, le: '2026-11-05', message: 'Dossier ouvert (fictif).' }
    const reimputations: ReimputationEcrite[] = [
      { traitementId: 'P5', le: '2027-02-15', cause: { type: 'encaissement-en-retard', encaissementIds: ['e0'], traitementId: 'P4', date: '2026-12-20' }, avant: imputation([['A1:L1', 27_000]]), mouvements: [], mention: 'm', avertissements: [avertissement] },
      { traitementId: null, le: '2027-02-16', cause: { type: 'rejet-de-la-banque', encaissementIds: ['e0'], traitementId: 'P4', date: '2026-12-20', annulationId: 'P9' }, avant: imputation([['A1:L1', 27_000]]), mouvements: [], mention: 'm' },
    ]
    const [ligne] = lignesEncaissements(donnees({ etat: { encaissements: [encaissement('e1', { reimputations })], soldes: [], ecarts: [] } }))
    expect(ligne.reimputations).toEqual([
      { le: '2027-02-15', cause: 'Paiement saisi en retard', pieceNumero: 5, avertissements: [avertissement] },
      { le: '2027-02-16', cause: 'Rejet de la banque', pieceNumero: null, avertissements: [] },
    ])
    expect(LIBELLES_CAUSE['erreur-de-saisie']).toBe('Annulation pour erreur de saisie')
  })

  it('rejet de la banque : possible tant que l’encaissement n’est pas annulé', () => {
    const [ouvert, annule] = lignesEncaissements(
      donnees({ etat: { encaissements: [encaissement('e1'), encaissement('e2', { annulation: rejet, statut: 'Annulé' })], soldes: [], ecarts: [] } }),
    )
    expect(ouvert.rejet).toEqual({ possible: true, raison: null })
    expect(annule.rejet).toEqual({ possible: false, raison: 'Déjà annulé le 25/01/2027 (Chèque impayé).' })
  })

  it('annulation pour erreur de saisie : la pièce entière, « Enregistré », aucun encaissement annulé, pointé ou remis', () => {
    const lignes = lignesEncaissements(
      donnees({
        etat: {
          encaissements: [
            encaissement('ok'),
            encaissement('a', { traitementId: 'P4' }),
            encaissement('b', { traitementId: 'P4', annulation: rejet, statut: 'Annulé' }),
            encaissement('impute', { traitementId: 'P5' }),
            encaissement('pointe', { traitementId: 'P6', statut: 'Rapproché' }),
            encaissement('remis', { traitementId: 'P7', piece: { mode: 'Chèque', numero: '0001', banqueEmettrice: null, libelle: null, remiseId: 'R1' } }),
          ],
          soldes: [],
          ecarts: [],
        },
        pieces: [
          { id: 'P3', numero: 3, statut: 'Enregistré', date: '2027-01-15' },
          { id: 'P4', numero: 4, statut: 'Enregistré', date: '2027-01-20' },
          { id: 'P5', numero: 5, statut: 'Imputé', date: '2027-01-22' },
          { id: 'P6', numero: 6, statut: 'Enregistré', date: '2027-01-22' },
          { id: 'P7', numero: 7, statut: 'Enregistré', date: '2027-01-22' },
        ],
      }),
    )
    expect(Object.fromEntries(lignes.map((l) => [l.id, l.erreurDeSaisie]))).toEqual({
      ok: { possible: true, raison: null },
      a: { possible: false, raison: 'Un encaissement de la pièce n° 4 est déjà annulé : la pièce ne se contre-passe plus entière.' },
      b: { possible: false, raison: 'Un encaissement de la pièce n° 4 est déjà annulé : la pièce ne se contre-passe plus entière.' },
      impute: { possible: false, raison: 'Pièce n° 5 au statut « Imputé » : seule une pièce « Enregistré » s’annule pour erreur de saisie.' },
      pointe: { possible: false, raison: 'Encaissement de la pièce n° 6 pointé au rapprochement bancaire : ce n’est pas une erreur de saisie à annuler.' },
      remis: { possible: false, raison: 'Chèque de la pièce n° 7 dans une remise : la remise s’écrit entière.' },
    })
  })
})

describe('indicateurs', () => {
  const d = donnees({
    etat: {
      encaissements: [
        encaissement('e1', { montantCentimes: 10_000 }),
        encaissement('e2', { montantCentimes: 5_000, date: '2026-12-20' }),
        encaissement('e3', { montantCentimes: 7_000, annulation: rejet, statut: 'Annulé' }),
      ],
      soldes: [
        { compteId: 'c1', appeleCentimes: 60_000, regleCentimes: 20_000, resteDuCentimes: 40_000, creditAImputerCentimes: 0, soldeCentimes: 40_000 },
        { compteId: 'c2', appeleCentimes: 10_000, regleCentimes: 10_000, resteDuCentimes: 0, creditAImputerCentimes: 3_000, soldeCentimes: -3_000 },
        // Crédit « à imputer » d'un compte qui doit encore un appel (non échu par exemple) : déjà déduit de son solde.
        { compteId: 'c4', appeleCentimes: 10_000, regleCentimes: 0, resteDuCentimes: 10_000, creditAImputerCentimes: 4_000, soldeCentimes: 6_000 },
      ],
      ecarts: [
        { compteId: 'c3', serie: '3', message: 'écart 1' },
        { compteId: 'c3', serie: '3', message: 'écart 2' },
        { compteId: null, serie: '8', message: 'série sans compte' },
      ],
    },
  })

  it('encaissé sur l’exercice du jour (annulés exclus), soldes débiteurs et soldes créditeurs sans compensation ni double compte, comptes en écart', () => {
    expect(indicateursEncaissements(d, '2027-02-15')).toEqual({
      exercice: EXERCICES[1],
      encaisseSurLExerciceCentimes: 10_000,
      soldesDebiteursCentimes: 46_000,
      soldesCrediteursCentimes: 3_000,
      comptesEnEcart: 2,
    })
  })

  it('jour hors des exercices : pas d’encaissé sur l’exercice', () => {
    expect(indicateursEncaissements(d, '2028-02-15')).toMatchObject({ exercice: null, encaisseSurLExerciceCentimes: null })
  })
})

describe('comptes à encaisser', () => {
  it('par série ; refusés avec leur motif (écart, solde repris dû) ; dernier encaissement non annulé', () => {
    const d = donnees({
      comptes: [
        { id: 'c3', serie: '3', libelle: 'Copropriétaire 3 (fictif)', reprise: { coproprietaireId: 'f3', soldeDuCentimes: 12_000, statutFiche: 'Impayé', releveLe: '2026-11-01' } },
        { id: 'c2', serie: '2', libelle: 'Copropriétaire 2 (fictif)', reprise: { coproprietaireId: 'f2', soldeDuCentimes: 0, statutFiche: 'À jour', releveLe: '2026-11-01' } },
        { id: 'c1', serie: '1', libelle: 'Copropriétaire 1 (fictif)' },
        { id: 'c4', serie: '4', libelle: 'Copropriétaire 4 (fictif)' },
      ],
      etat: {
        encaissements: [encaissement('e1', { date: '2027-01-15' }), encaissement('e2', { date: '2027-01-20', annulation: rejet, statut: 'Annulé' })],
        soldes: [],
        ecarts: [{ compteId: 'c4', serie: '4', message: 'Compte 4 : écart sur l’appel du 01/01/2027 (fictif).' }],
      },
    })
    expect(comptesAEncaisser(d)).toEqual([
      { compteId: 'c1', serie: '1', libelle: 'Copropriétaire 1 (fictif)', motifRefus: null, dernierEncaissementLe: '2027-01-15' },
      { compteId: 'c2', serie: '2', libelle: 'Copropriétaire 2 (fictif)', motifRefus: null, dernierEncaissementLe: null },
      {
        compteId: 'c3',
        serie: '3',
        libelle: 'Copropriétaire 3 (fictif)',
        motifRefus: 'Solde repris de 120,00\u00a0€ dû sur l’ancienne fiche (relevé du 01/11/2026), sans écriture au compte : encaissement refusé tant que ce solde n’est pas écrit.',
        dernierEncaissementLe: null,
      },
      { compteId: 'c4', serie: '4', libelle: 'Copropriétaire 4 (fictif)', motifRefus: 'Compte 4 : écart sur l’appel du 01/01/2027 (fictif).', dernierEncaissementLe: null },
    ])
  })
})

describe('exercice à ouvrir : date de l’encaissement et jour de la saisie (décision du 24/11/2026, question 6 bis)', () => {
  it('exerciceManquant : la date si aucun exercice ne la comprend (bornes comprises), null sinon', () => {
    expect(exerciceManquant('2027-12-31', EXERCICES)).toBeNull()
    expect(exerciceManquant('2026-01-01', EXERCICES)).toBeNull()
    expect(exerciceManquant('2028-01-01', EXERCICES)).toBe('2028-01-01')
    expect(exerciceManquant('2027-06-01', [])).toBe('2027-06-01')
  })

  it('saisie : la date de l’encaissement ; le jour de la saisie aussi, avec la réimputation d’un paiement antérieur au dernier du compte', () => {
    expect(joursDeLaSaisie('2027-01-20', { aujourdhui: '2028-01-05', dernierEncaissementLe: '2027-01-15', reimputer: true })).toEqual([{ date: '2027-01-20', jour: 'encaissement' }])
    expect(joursDeLaSaisie('2027-01-10', { aujourdhui: '2028-01-05', dernierEncaissementLe: '2027-01-15', reimputer: false })).toEqual([{ date: '2027-01-10', jour: 'encaissement' }])
    expect(joursDeLaSaisie('2027-01-10', { aujourdhui: '2028-01-05', dernierEncaissementLe: '2027-01-15', reimputer: true })).toEqual([
      { date: '2027-01-10', jour: 'encaissement' },
      { date: '2028-01-05', jour: 'saisie' },
    ])
  })

  it('rejet de la banque : le jour de la saisie si l’encaissement a été réimputé ou si un encaissement non annulé du compte le suit ; le débit, jamais', () => {
    const reimpute = encaissement('e1', {
      reimputations: [{ traitementId: 'P5', le: '2027-02-15', cause: { type: 'encaissement-en-retard', encaissementIds: ['e0'], traitementId: 'P4', date: '2026-12-20' }, avant: imputation([]), mouvements: [], mention: 'm' }],
    })
    const d = donnees({
      etat: {
        encaissements: [
          reimpute,
          encaissement('seul', { compteId: 'c2' }),
          encaissement('suivi', { compteId: 'c3', date: '2027-01-15' }),
          encaissement('suivant', { compteId: 'c3', date: '2027-01-20', traitementId: 'P4' }),
          encaissement('suivi-annule', { compteId: 'c4' }),
          encaissement('annule', { compteId: 'c4', date: '2027-01-20', traitementId: 'P4', annulation: rejet, statut: 'Annulé' }),
        ],
        soldes: [],
        ecarts: [],
      },
    })
    expect(joursDuRejet(d, 'e1', '2028-01-05')).toEqual([{ date: '2028-01-05', jour: 'saisie' }])
    expect(joursDuRejet(d, 'suivi', '2028-01-05')).toEqual([{ date: '2028-01-05', jour: 'saisie' }])
    expect(joursDuRejet(d, 'seul', '2028-01-05')).toEqual([])
    expect(joursDuRejet(d, 'suivi-annule', '2028-01-05')).toEqual([])
  })

  it('annulation pour erreur de saisie : toujours le jour de la saisie ; jourManquant donne le premier hors des exercices', () => {
    expect(joursDeLAnnulationPourErreur('2028-01-05')).toEqual([{ date: '2028-01-05', jour: 'saisie' }])
    const jours = joursDeLaSaisie('2027-01-10', { aujourdhui: '2028-01-05', dernierEncaissementLe: '2027-01-15', reimputer: true })
    expect(jourManquant(jours, EXERCICES)).toEqual({ date: '2028-01-05', jour: 'saisie' })
    expect(jourManquant(jours, [...EXERCICES, { nom: '2028', ouverture: '2028-01-01', cloture: '2028-12-31' }])).toBeNull()
  })
})

describe('durée de l’exercice à ouvrir (décret n° 2005-240, art. 5) : avertissement, rien n’est bloqué', () => {
  it('douze mois : rien ; une autre durée : avertie, avec les deux cas que le texte admet', () => {
    expect(avertissementDureeExercice({ ouverture: '2027-01-01', cloture: '2027-12-31' })).toBeNull()
    expect(avertissementDureeExercice({ ouverture: '2027-07-01', cloture: '2028-06-30' })).toBeNull()
    expect(avertissementDureeExercice({ ouverture: '2028-03-01', cloture: '2029-02-28' })).toBeNull()
    expect(avertissementDureeExercice({ ouverture: '2026-12-20', cloture: '2026-12-21' })).toBe(
      'Exercice du 20/12/2026 au 21/12/2026 : l’exercice du syndicat couvre douze mois (décret n° 2005-240 du 14 mars 2005, art. 5). Seuls le premier exercice du syndicat (durée fixée par l’assemblée générale, dix-huit mois au plus) et un changement de la date de clôture décidé par l’assemblée générale, motivé, s’en écartent : à vérifier avant d’ouvrir l’exercice.',
    )
    expect(avertissementDureeExercice({ ouverture: '2026-01-01', cloture: '2027-06-30' })).toMatch(/^Exercice du 01\/01\/2026 au 30\/06\/2027 : /)
  })
})

describe('avant et après d’une réimputation, lus sur le résultat d’un aperçu', () => {
  it('par encaissement réimputé : pièce de reclassement ou aucune, cause, imputation d’avant et d’après, avertissements', () => {
    const avertissement = { type: 'changement-de-proprietaire' as const, le: '2027-02-01', message: 'Lot 1 vendu (fictif).' }
    const historique = (traitementId: string | null): ReimputationEcrite => ({
      traitementId,
      le: '2027-02-15',
      cause: { type: 'encaissement-en-retard', encaissementIds: ['enc-cheque'], traitementId: 'P4', date: '2026-12-20' },
      avant: imputation([['A1:L1', 27_000]]),
      mouvements: [],
      mention: 'm',
      ...(traitementId ? { avertissements: [avertissement] } : {}),
    })
    const resultat: ReimputationsDUnApercu = {
      reimputations: [
        {
          piece: { numero: 5 },
          encaissements: [{ ...encaissement('e1'), imputation: imputation([['A1:L1', 7_000], ['A2:L1', 20_000]]), reimputations: [historique('P5')] }],
        },
      ],
      misesAJourSansPiece: [{ encaissements: [{ ...encaissement('e2', { compteId: 'c2' }), imputation: imputation([['A1:L2', 27_000]], 0), reimputations: [historique(null)] }] }],
    }
    expect(avantApres(resultat)).toEqual([
      {
        encaissementId: 'e1',
        compteId: 'c1',
        pieceNumero: 5,
        cause: 'Paiement saisi en retard',
        avant: { lignes: [{ posteId: 'A1:L1', montantCentimes: 27_000 }], resteAImputerCentimes: 0 },
        apres: {
          lignes: [
            { posteId: 'A1:L1', montantCentimes: 7_000 },
            { posteId: 'A2:L1', montantCentimes: 20_000 },
          ],
          resteAImputerCentimes: 0,
        },
        avertissements: [avertissement],
      },
      {
        encaissementId: 'e2',
        compteId: 'c2',
        pieceNumero: null,
        cause: 'Paiement saisi en retard',
        avant: { lignes: [{ posteId: 'A1:L1', montantCentimes: 27_000 }], resteAImputerCentimes: 0 },
        apres: { lignes: [{ posteId: 'A1:L2', montantCentimes: 27_000 }], resteAImputerCentimes: 0 },
        avertissements: [],
      },
    ])
  })
})

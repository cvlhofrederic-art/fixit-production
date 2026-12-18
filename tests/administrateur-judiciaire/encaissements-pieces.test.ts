import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  annulerEncaissement,
  annulerPieceEncaissements,
  enregistrerEncaissement,
  enregistrerRecette,
  mouvementsRecette,
  rapprocherEncaissements,
  rattacherRemise,
  traitementEncaissements,
  type JournalEncaissement,
  type SaisieRecette,
} from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import { creerCompteCoproprietaire } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import {
  imputerEncaissement,
  imputerEncaissements,
  type Encaissement,
  type PosteDette,
} from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { FAMILLE_ANNULATION_ERREUR_DE_SAISIE, FAMILLES_TRAITEMENT_CONNUES, FAMILLES_TRAITEMENT_VITFIX } from '@/lib/administrateur-judiciaire/domain/familles-traitement'
import { creerPieceTraitement, cycleDeFamille } from '@/lib/administrateur-judiciaire/domain/journal-traitements'
import { creerRemiseCheques } from '@/lib/administrateur-judiciaire/domain/ordres-banque'
import type { ArreteRapprochement, ElementRapprochement, PieceRapprochee } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import { annulerTraitement, creerTraitement } from '@/lib/administrateur-judiciaire/domain/traitements'
import { defautDuPerimetre } from '@/lib/administrateur-judiciaire/domain/verrou-saisie'
import { FAMILLE_TRAITEMENT } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Encaissements : n° de pièce, journal de banque, statut (Enregistré → Rapproché, propagé depuis l'arrêté comme au
 * point 38), état imputé et traitement ; recettes hors copropriétaires (point 16 du bilan 2 ; Gestéam, tranche 30
 * § Encaissements : N° pièce · Mode · Jo(urnal) · Statut, crédit du 450 mais aussi des 47x et 7xx ; tranche 43 § 2 :
 * statut Rapproché, état Imputé, Journal, Cpte encais. (512), pièce : mode · N° · Banque · Détenteur · Libellé,
 * Traitement).
 */

const SEGMENT = 'TILL'
const JOURNAL: JournalEncaissement = { code: 'BA', banqueId: 'b-courant', compteEncaissement: 'TILL.51200.00000.0' }
const comptes = [
  creerCompteCoproprietaire({ id: 'cpt-A', coproprieteId: 'copro-1', serie: '1', libelle: 'A' }),
  creerCompteCoproprietaire({ id: 'cpt-B', coproprieteId: 'copro-1', serie: '2', libelle: 'B' }),
]
const poste = (id: string, compteId: string, montantCentimes: number): PosteDette => ({
  id,
  compteId,
  appelId: id.split(':')[0],
  typeAppel: 'Budget',
  libelle: 'Appel de provisions',
  exigibilite: '2026-01-01',
  montantCentimes,
  regleCentimes: 0,
  contentieux: false,
})
const POSTES = [poste('B1:lot-1', 'cpt-A', 40_000), poste('B1:lot-2', 'cpt-B', 60_000)]
/** Jour des traitements des tests : les virements et la recette sont reçus ce jour-là, la remise est déposée ce jour-là. */
const JOUR = '2026-01-12'
const brut = (id: string, compteId: string, montantCentimes: number, date = JOUR): Encaissement => ({ id, compteId, date, montantCentimes })
const contexte = { journal: JOURNAL, segmentSyndicat: SEGMENT }
const virement = (id: string, compteId: string, montant: number) =>
  enregistrerEncaissement(brut(id, compteId, montant), { ...contexte, piece: { mode: 'Virement', numero: `VIR-${id}` } })
/** Chèque reçu avant le jour de sa remise. */
const cheque = (id: string, compteId: string, montant: number, numero: string, date = '2026-01-10') =>
  enregistrerEncaissement(brut(id, compteId, montant, date), { ...contexte, piece: { mode: 'Chèque', numero, banqueEmettrice: 'Banque X' } })

const SAISIE_RECETTE: SaisieRecette = {
  id: 'R1',
  date: '2026-01-12',
  montantCentimes: 125_000,
  planCode: '71300',
  tiers: 'Assureur',
  libelle: 'Indemnité dégât des eaux',
  piece: { mode: 'Virement', numero: 'REF-ASS-1' },
  journal: JOURNAL,
  liens: { sinistreId: 'sin-1' },
}

const remiseDe = (lignes: { encaissementId: string; numeroCheque: string; montantCentimes: number }[], surcharge: { id?: string; banqueId?: string } = {}) =>
  creerRemiseCheques({
    id: surcharge.id ?? 'rem-1',
    numero: `REM-${surcharge.id ?? 'rem-1'}`,
    date: JOUR,
    coproprieteId: 'copro-1',
    banqueId: surcharge.banqueId ?? 'b-courant',
    traitementId: 't-enc-1',
    lignes: lignes.map((l) => ({ ...l, tireur: 'Tireur' })),
  })

describe('enregistrement d’un encaissement : pièce et journal', () => {
  it('ajoute la pièce, le journal et le suivi sans toucher à l’encaissement (statut Enregistré, non imputé)', () => {
    const encaissement: Encaissement = { ...brut('E1', 'cpt-A', 40_000), payeur: 'Tiers payeur' }
    const e = enregistrerEncaissement(encaissement, {
      ...contexte,
      piece: { mode: 'Chèque', numero: ' 1234567 ', banqueEmettrice: ' Banque X ', libelle: '' },
    })
    expect(e).toEqual({
      ...encaissement,
      piece: { mode: 'Chèque', numero: '1234567', banqueEmettrice: 'Banque X', libelle: null, remiseId: null },
      journal: JOURNAL,
      statut: 'Enregistré',
      impute: false,
      traitementId: null,
      rapprochement: null,
    })
    expect(encaissement).not.toHaveProperty('piece')
    expect(virement('E2', 'cpt-A', 1_000).piece).toEqual({ mode: 'Virement', numero: 'VIR-E2', banqueEmettrice: null, libelle: null, remiseId: null })
  })

  it('refuse un chèque sans numéro, un mode sans encaissement, les espèces (compte 53), un mode inconnu', () => {
    const enregistrer = (piece: Parameters<typeof enregistrerEncaissement>[1]['piece']) => () =>
      enregistrerEncaissement(brut('E1', 'cpt-A', 1_000), { ...contexte, piece })
    expect(enregistrer({ mode: 'Chèque', numero: '  ' })).toThrow(/numéro du chèque/)
    expect(enregistrer({ mode: 'Pas de règlement' })).toThrow(/Pas de règlement/)
    expect(enregistrer({ mode: 'Espèces' })).toThrow(/compte 53/)
    // J29 : la remise d'espèces reçues est refusée ; le message cite la décision, plus « à trancher »
    expect(enregistrer({ mode: 'Espèces' })).toThrow(/^Espèces : encaissement refusé \(décision J29 du 03\/11\/2026\) ;/)
    expect(enregistrer({ mode: 'Espèces' })).not.toThrow(/à trancher/)
    expect(enregistrer({ mode: 'Carte' as never })).toThrow(/Mode de règlement inconnu/)
    expect(enregistrer({ mode: 'Prélèvement' })).not.toThrow()
    expect(enregistrer({ mode: 'TIP' })).not.toThrow()
  })

  it('refuse un journal sans compte bancaire ou sans code, un compte qui n’est pas un 512 du syndicat (D1)', () => {
    const enregistrer = (journal: JournalEncaissement) => () =>
      enregistrerEncaissement(brut('E1', 'cpt-A', 1_000), { journal, segmentSyndicat: SEGMENT, piece: { mode: 'Virement' } })
    expect(enregistrer({ ...JOURNAL, banqueId: ' ' })).toThrow(/compte bancaire/)
    expect(enregistrer({ ...JOURNAL, code: '' })).toThrow(/code/)
    expect(enregistrer({ ...JOURNAL, compteEncaissement: 'TILL.53000.00000.0' })).toThrow(/compte 512/)
    expect(enregistrer({ ...JOURNAL, compteEncaissement: 'AUTR.51200.00000.0' })).toThrow(/autre syndicat/)
    expect(enregistrer({ ...JOURNAL, compteEncaissement: 'TILL.51210.00000.0' })).not.toThrow()
  })

  it('refuse un montant ou une date invalides, un encaissement sans compte ou déjà enregistré', () => {
    const piece = { mode: 'Virement' } as const
    expect(() => enregistrerEncaissement(brut('E1', 'cpt-A', 0), { ...contexte, piece })).toThrow(/centimes entiers/)
    expect(() => enregistrerEncaissement(brut('E1', 'cpt-A', 10.5), { ...contexte, piece })).toThrow(/centimes entiers/)
    expect(() => enregistrerEncaissement(brut('E1', 'cpt-A', 100, '10/01/2026'), { ...contexte, piece })).toThrow(/AAAA-MM-JJ/)
    expect(() => enregistrerEncaissement(brut('E1', ' ', 100), { ...contexte, piece })).toThrow(/compte copropriétaire/)
    expect(() => enregistrerEncaissement(virement('E1', 'cpt-A', 100), { ...contexte, piece })).toThrow(/déjà enregistré/)
  })
})

describe('recettes hors copropriétaires (47x, 71x, subventions notifiées)', () => {
  it('crédite le compte du plan dans le segment du syndicat, avec ses liens ; débit du 512 du journal', () => {
    const recette = enregistrerRecette(SAISIE_RECETTE, { segmentSyndicat: SEGMENT })
    expect(recette).toEqual({
      id: 'R1',
      date: '2026-01-12',
      montantCentimes: 125_000,
      compteCredite: 'TILL.71300.00000.0',
      tiers: 'Assureur',
      libelle: 'Indemnité dégât des eaux',
      liens: { sinistreId: 'sin-1' },
      piece: { mode: 'Virement', numero: 'REF-ASS-1', banqueEmettrice: null, libelle: null, remiseId: null },
      journal: JOURNAL,
      statut: 'Enregistré',
      impute: false,
      traitementId: null,
      rapprochement: null,
    })
    expect(mouvementsRecette(recette)).toEqual([
      { compte: 'TILL.51200.00000.0', sens: 'debit', montantCentimes: 125_000 },
      { compte: 'TILL.71300.00000.0', sens: 'credit', montantCentimes: 125_000, liens: { sinistreId: 'sin-1' } },
    ])
    const attente = enregistrerRecette({ ...SAISIE_RECETTE, planCode: '47200', auxiliaire: 'VENTI', liens: undefined, tiers: undefined }, { segmentSyndicat: SEGMENT })
    expect(attente).toMatchObject({ compteCredite: 'TILL.47200.VENTI.0', tiers: null, liens: null })
    expect(mouvementsRecette(attente)[1]).not.toHaveProperty('liens')
  })

  it('admet l’attente, l’emprunt, les produits 713, 714, 716 et 718 et les subventions notifiées (441, 443)', () => {
    for (const planCode of ['47100', '47200', '71200', '71300', '71400', '71600', '71800', '44100', '44300'])
      expect(enregistrerRecette({ ...SAISIE_RECETTE, planCode }, { segmentSyndicat: SEGMENT }).compteCredite).toBe(`TILL.${planCode}.00000.0`)
  })

  it('refuse les comptes copropriétaires, les appels, les provisions, la subvention en produit, les reprises, les autres comptes', () => {
    const refuser = (planCode: string) => () => enregistrerRecette({ ...SAISIE_RECETTE, planCode }, { segmentSyndicat: SEGMENT })
    expect(refuser('45000')).toThrow(/enregistrerEncaissement/)
    expect(refuser('70100')).toThrow(/appel de fonds/)
    expect(refuser('10500')).toThrow(/compte 450/)
    expect(refuser('71100')).toThrow(/441 ou 443/)
    expect(refuser('78000')).toThrow(/sans trésorerie/)
    expect(refuser('51200')).toThrow(/non admis/)
    expect(refuser('60100')).toThrow(/non admis/)
    expect(refuser('713')).toThrow(/5 chiffres/)
  })

  it('le motif d’un compte non admis donne la liste exacte des comptes admis (ni 715, ni 717, ni 473 : arrêté du 14 mars 2005, art. 7)', () => {
    const refuser = (planCode: string) => () => enregistrerRecette({ ...SAISIE_RECETTE, planCode }, { segmentSyndicat: SEGMENT })
    for (const planCode of ['71500', '71700', '47300'])
      expect(refuser(planCode)).toThrow(
        `Compte ${planCode} refusé pour une recette hors copropriétaires : compte non admis (admis : 401, 409, 441, 443, 461, 471, 472, 712, 713, 714, 716, 718).`,
      )
  })

  it('J67, R101 : admet 401, 409 et 461 avec la pièce ; refuse 487 (régularisation de fin d’exercice) et 711, même sans notification', () => {
    for (const planCode of ['40100', '40900', '46100'])
      expect(enregistrerRecette({ ...SAISIE_RECETTE, planCode, auxiliaire: '00042' }, { segmentSyndicat: SEGMENT }).compteCredite).toBe(`TILL.${planCode}.00042.0`)
    const refuser = (planCode: string) => () => enregistrerRecette({ ...SAISIE_RECETTE, planCode }, { segmentSyndicat: SEGMENT })
    expect(refuser('48700')).toThrow(/487.*régularisation de fin d'exercice.*arrêté du 14 mars 2005, art\. 10/)
    expect(refuser('71100')).toThrow(/sans notification préalable : passer d'abord la notification \(débit du 441 ou du 443, crédit du 131\), datée de la décision ou, à défaut, du versement/)
    expect(refuser('71100')).toThrow(/plusieurs exercices : mentionnée à l'état des travaux \(annexe 5\) dès sa notification, inscrite en comptabilité selon la décision qui l'accorde \(décret n° 2005-240, art\. 4\)/)
  })

  it('refuse un libellé vide, un auxiliaire invalide, une pièce invalide', () => {
    expect(() => enregistrerRecette({ ...SAISIE_RECETTE, libelle: ' ' }, { segmentSyndicat: SEGMENT })).toThrow(/libellé/)
    expect(() => enregistrerRecette({ ...SAISIE_RECETTE, auxiliaire: 'ab' }, { segmentSyndicat: SEGMENT })).toThrow(/auxiliaire/)
    expect(() => enregistrerRecette({ ...SAISIE_RECETTE, piece: { mode: 'Chèque' } }, { segmentSyndicat: SEGMENT })).toThrow(/numéro du chèque/)
    expect(() => enregistrerRecette(SAISIE_RECETTE, { segmentSyndicat: 'AUTR' })).toThrow(/autre syndicat/)
  })
})

describe('remise de chèques : le n° de remise s’ajoute au n° de chaque chèque', () => {
  const c1 = cheque('E1', 'cpt-A', 40_000, '0000001')
  const c2 = cheque('E2', 'cpt-B', 60_000, '0000002')
  const lignes = [
    { encaissementId: 'E1', numeroCheque: '0000001', montantCentimes: 40_000 },
    { encaissementId: 'E2', numeroCheque: '0000002', montantCentimes: 60_000 },
  ]

  it('rattache les chèques à la remise et réserve le traitement de la remise', () => {
    const rattaches = rattacherRemise([c1, c2], remiseDe(lignes))
    expect(rattaches.map((e) => [e.id, e.piece.remiseId, e.piece.numero, e.traitementId])).toEqual([
      ['E1', 'rem-1', '0000001', 't-enc-1'],
      ['E2', 'rem-1', '0000002', 't-enc-1'],
    ])
    expect(rattacherRemise(rattaches, remiseDe(lignes))).toEqual(rattaches)
  })

  it('refuse un autre numéro, un autre montant, un autre compte bancaire, un virement, une remise incomplète ou une autre remise', () => {
    expect(() => rattacherRemise([cheque('E1', 'cpt-A', 40_000, '0000009'), c2], remiseDe(lignes))).toThrow(/n° 0000009.*0000001/)
    expect(() => rattacherRemise([cheque('E1', 'cpt-A', 39_000, '0000001'), c2], remiseDe(lignes))).toThrow(/39000 centimes/)
    expect(() => rattacherRemise([c1, c2], remiseDe(lignes, { banqueId: 'b-ft' }))).toThrow(/compte bancaire/)
    expect(() => rattacherRemise([virement('E1', 'cpt-A', 40_000), c2], remiseDe(lignes))).toThrow(/seul un chèque/)
    expect(() => rattacherRemise([c1], remiseDe(lignes))).toThrow(/E2 non fourni/)
    expect(() => rattacherRemise([c1, c2, cheque('E3', 'cpt-A', 1_000, '0000003')], remiseDe(lignes))).toThrow(/E3 absent de la remise/)
    const rattaches = rattacherRemise([c1, c2], remiseDe(lignes))
    expect(() => rattacherRemise(rattaches, remiseDe(lignes, { id: 'rem-2' }))).toThrow(/déjà dans la remise rem-1/)
  })

  it('refuse une remise qui porte deux lignes pour un même encaissement, ou dont le total ou le nombre de pièces ne concorde pas', () => {
    const double = remiseDe([
      { encaissementId: 'E1', numeroCheque: '0000009', montantCentimes: 99_000 },
      { encaissementId: 'E1', numeroCheque: '0000001', montantCentimes: 40_000 },
    ])
    expect(() => rattacherRemise([c1], double)).toThrow(/Remise REM-rem-1 : encaissement E1 sur deux lignes/)
    expect(() => rattacherRemise([c1, c2], { ...remiseDe(lignes), totalCentimes: 139_000 })).toThrow(/total de 139000 centimes.*100000/)
    expect(() => rattacherRemise([c1, c2], { ...remiseDe(lignes), nombrePieces: 3 })).toThrow(/3 pièces.*2 chèques/)
  })

  it('refuse un chèque reçu après le jour de sa remise', () => {
    expect(() => rattacherRemise([cheque('E1', 'cpt-A', 40_000, '0000001', '2026-01-13'), c2], remiseDe(lignes))).toThrow(
      /chèque du 2026-01-13.*remise du 2026-01-12/,
    )
  })
})

describe('écriture des encaissements : un traitement de la famille Encaissement (R6, R7, R8)', () => {
  const options = { id: 't-enc-1', date: JOUR, segmentSyndicat: SEGMENT, comptes }

  it('débit du 512 du journal, crédit du 450 du compte (calculé, D1) par poste imputé, crédit des recettes ; rend imputés', () => {
    const e1 = virement('E1', 'cpt-A', 50_000)
    const resultat = imputerEncaissement(e1, POSTES)
    const recette = enregistrerRecette(SAISIE_RECETTE, { segmentSyndicat: SEGMENT })
    const ecrit = traitementEncaissements({ encaissements: [{ encaissement: e1, resultat }], recettes: [recette] }, { ...options, famille: 'Fichier Virement reçus' })
    expect(ecrit.traitement.famille).toBe('Fichier Virement reçus')
    expect(ecrit.traitement.mouvements.map((m) => [m.sens, m.compte, m.montantCentimes])).toEqual([
      ['debit', 'TILL.51200.00000.0', 50_000],
      ['credit', 'TILL.45000.00001.0', 40_000],
      ['credit', 'TILL.45000.00001.0', 10_000],
      ['debit', 'TILL.51200.00000.0', 125_000],
      ['credit', 'TILL.71300.00000.0', 125_000],
    ])
    expect(ecrit.traitement.mouvements[1].origine).toEqual({ type: 'appel', appelId: 'B1', typeAppel: 'Budget' })
    expect(ecrit.encaissements).toEqual([{ ...e1, impute: true, traitementId: 't-enc-1' }])
    expect(ecrit.recettes).toEqual([{ ...recette, impute: true, traitementId: 't-enc-1' }])
    expect(() => creerPieceTraitement({ traitement: ecrit.traitement, numero: 1, coproprieteId: 'copro-1', segmentSyndicat: SEGMENT, mandatId: 'm-1', parametres: [] })).not.toThrow()
    expect(() => annulerTraitement(ecrit.traitement, { id: 't-x', date: '2026-01-13' })).toThrow(/Aucune annulation observée/)
  })

  it('famille « Encaissement » par défaut ; une remise s’écrit entière, sous le traitement qu’elle réserve', () => {
    const lignes = [
      { encaissementId: 'E1', numeroCheque: '0000001', montantCentimes: 40_000 },
      { encaissementId: 'E2', numeroCheque: '0000002', montantCentimes: 60_000 },
    ]
    const remise = remiseDe(lignes)
    const [c1, c2] = rattacherRemise([cheque('E1', 'cpt-A', 40_000, '0000001'), cheque('E2', 'cpt-B', 60_000, '0000002')], remise)
    const avec = (e: typeof c1) => ({ encaissement: e, resultat: imputerEncaissement(e, POSTES) })
    const ecrit = traitementEncaissements({ encaissements: [avec(c1), avec(c2)], remises: [remise] }, options)
    expect(ecrit.traitement.famille).toBe('Encaissement')
    expect(annulerTraitement(ecrit.traitement, { id: 't-x', date: '2026-01-13' }).famille).toBe("Annulation d'encaissement")
    expect(ecrit.encaissements.map((e) => [e.id, e.impute, e.traitementId])).toEqual([
      ['E1', true, 't-enc-1'],
      ['E2', true, 't-enc-1'],
    ])
    expect(() => traitementEncaissements({ encaissements: [avec(c1)], remises: [remise] }, options)).toThrow(/E2 non fourni/)
    expect(() => traitementEncaissements({ encaissements: [avec(c1), avec(c2)] }, options)).toThrow(/Remise rem-1 non fournie/)
    expect(() => traitementEncaissements({ encaissements: [avec(c1), avec(c2)], remises: [remise] }, { ...options, id: 't-enc-2' })).toThrow(
      /rattaché au traitement t-enc-1/,
    )
  })

  it('refuse une famille hors encaissement, un mode étranger à la famille, la carte bancaire', () => {
    const e1 = virement('E1', 'cpt-A', 10_000)
    const lignes = { encaissements: [{ encaissement: e1, resultat: imputerEncaissement(e1, POSTES) }] }
    expect(() => traitementEncaissements(lignes, { ...options, famille: 'Relances' })).toThrow(/Famille « Relances »/)
    expect(() => traitementEncaissements(lignes, { ...options, famille: "Annulation d'encaissement" })).toThrow(/Famille/)
    expect(() => traitementEncaissements(lignes, { ...options, famille: 'Fichier carte bancaire' })).toThrow(/carte/)
    expect(() => traitementEncaissements(lignes, { ...options, famille: 'Prélèvement' })).toThrow(/« Prélèvement »/)
    expect(() => traitementEncaissements(lignes, { ...options, famille: 'Fichier TIP' })).toThrow(/« TIP »/)
    expect(() => traitementEncaissements(lignes, { ...options, famille: 'Encaissement' })).not.toThrow()
  })

  it('J67, R104 : sous-comptes du 450 créés par l’AG : appel du budget et régularisation crédités au 450-1, le reste et le reliquat au 450', () => {
    const sousComptes450 = { decision: 'AG du 12/05/2025, résolution 9 (fictive)', planBudget: '45010' }
    const postes: PosteDette[] = [
      POSTES[0],
      { ...poste('T1:lot-1', 'cpt-A', 20_000), typeAppel: 'Travaux' },
      { ...poste('rep-2025:cpt-A', 'cpt-A', 5_000), appelId: null, typeAppel: null, compteBudget: true },
    ]
    const e1 = virement('E1', 'cpt-A', 70_000)
    const lignes = { encaissements: [{ encaissement: e1, resultat: imputerEncaissement(e1, postes) }] }
    const credits = (reglage: typeof sousComptes450 | null) =>
      traitementEncaissements(lignes, { ...options, sousComptes450: reglage }).traitement.mouvements.filter((m) => m.sens === 'credit').map((m) => [m.compte, m.montantCentimes])
    expect(credits(sousComptes450)).toEqual([
      ['TILL.45010.00001.0', 40_000],
      ['TILL.45000.00001.0', 20_000],
      ['TILL.45010.00001.0', 5_000],
      ['TILL.45000.00001.0', 5_000],
    ])
    expect(credits(null).map(([compte]) => compte)).toEqual(Array(4).fill('TILL.45000.00001.0'))
    expect(() => credits({ ...sousComptes450, planBudget: '45000' })).toThrow(/450-1/)
  })

  it('refuse un encaissement déjà écrit, en double, d’un compte inconnu, d’un autre syndicat, postérieur au traitement', () => {
    const e1 = virement('E1', 'cpt-A', 10_000)
    const ligne = { encaissement: e1, resultat: imputerEncaissement(e1, POSTES) }
    const { encaissements } = traitementEncaissements({ encaissements: [ligne] }, options)
    expect(() => traitementEncaissements({ encaissements: [{ ...ligne, encaissement: encaissements[0] }] }, { ...options, id: 't-enc-2' })).toThrow(
      /déjà écrit dans le traitement t-enc-1/,
    )
    expect(() => traitementEncaissements({ encaissements: [ligne, ligne] }, options)).toThrow(/en double/)
    expect(() => traitementEncaissements({}, options)).toThrow(/aucun encaissement/)
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, comptes: [] })).toThrow(/introuvable/)
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, segmentSyndicat: 'AUTR' })).toThrow(/autre syndicat/)
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, date: '2026-01-09' })).toThrow(/jour par jour/)
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, date: '09/01/2026' })).toThrow(/AAAA-MM-JJ/)
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, id: ' ' })).toThrow(/identifiant/)
  })

  it('écrit chaque entrée au jour de son opération (C. com. R. 123-174) : jamais un autre jour, ni dans l’exercice suivant', () => {
    const tardif = enregistrerEncaissement(brut('E9', 'cpt-A', 10_000, '2026-12-28'), { ...contexte, piece: { mode: 'Virement' } })
    const ligne = { encaissement: tardif, resultat: imputerEncaissement(tardif, POSTES) }
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, date: '2027-01-05' })).toThrow(
      /Encaissement E9 du 2026-12-28 : traitement daté du 2027-01-05.*jour par jour/,
    )
    expect(() => traitementEncaissements({ encaissements: [ligne] }, { ...options, date: '2026-12-29' })).toThrow(/jour par jour/)
    expect(traitementEncaissements({ encaissements: [ligne] }, { ...options, date: '2026-12-28' }).traitement.date).toBe('2026-12-28')
    const veille = enregistrerRecette({ ...SAISIE_RECETTE, date: '2026-01-11' }, { segmentSyndicat: SEGMENT })
    expect(() => traitementEncaissements({ recettes: [veille] }, options)).toThrow(/Encaissement R1 du 2026-01-11.*jour par jour/)
  })

  it('un chèque remis s’écrit au jour de sa remise, pas au jour de sa réception', () => {
    const remise = remiseDe([{ encaissementId: 'E1', numeroCheque: '0000001', montantCentimes: 40_000 }])
    const [c1] = rattacherRemise([cheque('E1', 'cpt-A', 40_000, '0000001')], remise)
    const encaissements = [{ encaissement: c1, resultat: imputerEncaissement(c1, POSTES) }]
    expect(traitementEncaissements({ encaissements, remises: [remise] }, options).traitement.date).toBe(JOUR)
    expect(() => traitementEncaissements({ encaissements, remises: [remise] }, { ...options, date: '2026-01-10' })).toThrow(
      /Encaissement E1 \(remise REM-rem-1 du 2026-01-12\) : traitement daté du 2026-01-10/,
    )
  })

  it('refuse deux imputations d’un même poste qui ne s’enchaînent pas (R8 : origines au-delà du dû) ; admet celles d’imputerEncaissements', () => {
    const e1 = virement('E1', 'cpt-A', 40_000)
    const e2 = virement('E2', 'cpt-A', 40_000)
    const separes = [e1, e2].map((e) => ({ encaissement: e, resultat: imputerEncaissement(e, POSTES) }))
    expect(() => traitementEncaissements({ encaissements: separes }, options)).toThrow(/Poste B1:lot-1 imputé par E1 et E2.*imputerEncaissements/)
    const enLot = imputerEncaissements([e1, e2], POSTES).resultats
    const ecrit = traitementEncaissements({ encaissements: [e1, e2].map((e, i) => ({ encaissement: e, resultat: enLot[i] })) }, options)
    expect(ecrit.traitement.mouvements.filter((m) => m.sens === 'credit').map((m) => [m.montantCentimes, m.origine?.type ?? null])).toEqual([
      [40_000, 'appel'],
      [40_000, null],
    ])
    const regleEnPartie = [{ ...POSTES[0], regleCentimes: 10_000 }]
    const [e3, e4] = [virement('E3', 'cpt-A', 20_000), virement('E4', 'cpt-A', 20_000)]
    const surLeMemeSolde = [e3, e4].map((e) => ({ encaissement: e, resultat: imputerEncaissement(e, regleEnPartie) }))
    expect(() => traitementEncaissements({ encaissements: surLeMemeSolde }, options)).toThrow(/Poste B1:lot-1.*10000 centimes au lieu de 30000/)
  })

  it('des imputations enchaînées s’écrivent quel que soit l’ordre des entrées', () => {
    const grand = [poste('B1:lot-1', 'cpt-A', 80_000)]
    const e1 = virement('E1', 'cpt-A', 40_000)
    const e2 = virement('E2', 'cpt-A', 40_000)
    const [r1, r2] = imputerEncaissements([e1, e2], grand).resultats
    const ecrit = traitementEncaissements(
      {
        encaissements: [
          { encaissement: e2, resultat: r2 },
          { encaissement: e1, resultat: r1 },
        ],
      },
      options,
    )
    expect(ecrit.traitement.mouvements.filter((m) => m.origine).map((m) => m.montantCentimes)).toEqual([40_000, 40_000])
  })
})

describe('statut « Rapproché » propagé depuis les arrêtés (rapprochement-pieces.ts, au pointage : J8)', () => {
  const pieces = (...ids: string[]): PieceRapprochee[] => ids.map((id) => ({ type: 'encaissement', id }))
  const element = (id: string, montantCentimes: number, porte: PieceRapprochee[], surcharge: Partial<ElementRapprochement> = {}): ElementRapprochement => ({
    id,
    cote: 'banque',
    montantCentimes,
    rapproche: 'manuel',
    date: '2026-01-12',
    rapprocheLe: '2026-01-15',
    pieces: porte,
    ...surcharge,
  })
  const arrete = (elements: ElementRapprochement[], banqueId = 'b-courant'): ArreteRapprochement => ({
    id: 'a-1',
    banqueId,
    dateArrete: '2026-01-20',
    soldeBanqueCentimes: 0,
    soldeComptaCentimes: 0,
    statut: 'En cours',
    elements,
  })
  const lignes = [
    { encaissementId: 'E1', numeroCheque: '0000001', montantCentimes: 40_000 },
    { encaissementId: 'E2', numeroCheque: '0000002', montantCentimes: 60_000 },
  ]
  const [c1, c2] = rattacherRemise([cheque('E1', 'cpt-A', 40_000, '0000001'), cheque('E2', 'cpt-B', 60_000, '0000002')], remiseDe(lignes))
  const recette = enregistrerRecette(SAISIE_RECETTE, { segmentSyndicat: SEGMENT })
  const e3 = virement('E3', 'cpt-A', 5_000)
  const arretes = [arrete([element('rel-remise', 100_000, pieces('E1', 'E2')), element('rel-ass', 125_000, pieces('R1'), { rapproche: 'auto' })])]

  it('la ligne d’une remise rapproche ses chèques ; une recette se rapproche comme un encaissement ; les autres restent Enregistré', () => {
    const { entrees, anomalies } = rapprocherEncaissements([c1, c2, recette, e3], arretes)
    expect(anomalies).toEqual([])
    expect(entrees.map((e) => [e.id, e.statut])).toEqual([
      ['E1', 'Rapproché'],
      ['E2', 'Rapproché'],
      ['R1', 'Rapproché'],
      ['E3', 'Enregistré'],
    ])
    expect(entrees[0]).toEqual({
      ...c1,
      statut: 'Rapproché',
      rapprochement: { arreteId: 'a-1', banqueId: 'b-courant', elementId: 'rel-remise', cote: 'banque', mode: 'manuel', rapprocheLe: '2026-01-15' },
    })
    expect(entrees[0]).not.toHaveProperty('banqueId')
    expect(entrees[2].rapprochement?.mode).toBe('auto')
  })

  it('dépointage : retour à Enregistré ; à une date antérieure au pointage : Enregistré', () => {
    const { entrees } = rapprocherEncaissements([c1, c2], arretes)
    const depointes = rapprocherEncaissements(entrees, []).entrees
    expect(depointes.map((e) => [e.statut, e.rapprochement])).toEqual([
      ['Enregistré', null],
      ['Enregistré', null],
    ])
    expect(rapprocherEncaissements([c1, c2], arretes, { aLaDate: '2026-01-14' }).entrees.map((e) => e.statut)).toEqual(['Enregistré', 'Enregistré'])
  })

  it('arrêté d’un autre compte que le journal de l’encaissement : anomalie, statut inchangé', () => {
    const { entrees, anomalies } = rapprocherEncaissements([e3], [arrete([element('rel-1', 5_000, pieces('E3'))], 'b-ft')])
    expect(anomalies).toMatchObject([{ code: 'autre_compte', pieceId: 'E3' }])
    expect(entrees[0].statut).toBe('Enregistré')
  })

  it('décision du 24/11/2026 (question 6) — encaissement annulé pour erreur de saisie : jamais reçu, jamais pointable, « Annulé » à toute date', () => {
    // Doublon saisi le 12/01, annulé pour erreur le 15/02 : aucun crédit n'a existé en banque, à aucune date.
    const annulation = { le: '2026-02-15', motif: 'Erreur de saisie (doublon) : virement saisi deux fois', piece: 'Note de correction du 15/02/2026 (pièce d’origine n° 4)', traitementId: 't-ann', dateComptable: '2026-02-15', mention: '' }
    const doublon = { ...e3, statut: 'Annulé' as const, annulation: { ...annulation, nature: 'erreur-saisie' as const } }
    const pointe = [arrete([element('rel-1', 5_000, pieces('E3'))])]
    const { entrees, anomalies } = rapprocherEncaissements([doublon], pointe)
    expect(anomalies).toMatchObject([{ code: 'piece_inconnue', pieceId: 'E3' }])
    expect(entrees[0]).toMatchObject({ statut: 'Annulé', rapprochement: null })
    // À une date antérieure à la correction : toujours « Annulé », alors qu'un rejet de la banque se lirait encore comme reçu.
    expect(rapprocherEncaissements([doublon], pointe, { aLaDate: '2026-01-20' }).entrees[0]).toMatchObject({ statut: 'Annulé', rapprochement: null })
    expect(rapprocherEncaissements([doublon], [], { aLaDate: '2026-01-20' })).toMatchObject({ entrees: [{ statut: 'Annulé' }], anomalies: [] })
    const rejete = { ...e3, statut: 'Annulé' as const, annulation }
    expect(rapprocherEncaissements([rejete], pointe, { aLaDate: '2026-01-20' }).entrees[0]).toMatchObject({ statut: 'Rapproché', rapprochement: { elementId: 'rel-1' } })
    // Les autres entrées se rapprochent comme avant, dans l'ordre reçu.
    expect(rapprocherEncaissements([doublon, c1, c2], arretes).entrees.map((e) => [e.id, e.statut])).toEqual([
      ['E3', 'Annulé'],
      ['E1', 'Rapproché'],
      ['E2', 'Rapproché'],
    ])
  })
})

describe('décision du 24/11/2026 (question 6) — contre-passation d’un encaissement : gardes du domaine', () => {
  const options = { id: 't-enc-1', date: JOUR, segmentSyndicat: SEGMENT, comptes }
  const origine = (appelId: string) => ({ origine: { type: 'appel' as const, appelId, typeAppel: 'Budget' as const } })
  /** Pièce de reclassement fictive : 10,00 € de l'encaissement passent d'un appel à l'autre, sur le 45000 du compte A. */
  const reclassement = (id: string, date: string, de: string, vers: string) => {
    const mouvements = [
      { compte: 'TILL.45000.00001.0', sens: 'debit' as const, montantCentimes: 1_000, ...origine(de) },
      { compte: 'TILL.45000.00001.0', sens: 'credit' as const, montantCentimes: 1_000, ...origine(vers) },
    ]
    return { ecriture: creerTraitement({ id, famille: 'Correction de mouvements', date, mouvements }), mouvements }
  }

  it('annulation pour erreur de saisie : une pièce qui porte aussi une recette hors copropriétaires est refusée (toute la pièce ou rien)', () => {
    const e1 = virement('E1', 'cpt-A', 50_000)
    const resultat = imputerEncaissement(e1, POSTES)
    const recette = enregistrerRecette(SAISIE_RECETTE, { segmentSyndicat: SEGMENT })
    const saisie = { id: 't-ann', date: '2026-01-13', motif: 'compte' as const, explication: 'virement d’un autre syndicat', numeroPiece: 1 }
    const avecRecette = traitementEncaissements({ encaissements: [{ encaissement: e1, resultat }], recettes: [recette] }, options)
    expect(() => annulerPieceEncaissements([{ encaissement: avecRecette.encaissements[0], resultat }], { ecriture: avecRecette.traitement, comptes, segmentSyndicat: SEGMENT }, saisie)).toThrow(
      /Pièce t-enc-1 : 2 de ses lignes n'appartiennent à aucun de ses encaissements de copropriétaires \(recette, autre écriture\) ; l'annulation pour erreur de saisie contre-passe toute la pièce ou rien/,
    )
    // La même pièce sans la recette s'annule entière.
    const seule = traitementEncaissements({ encaissements: [{ encaissement: e1, resultat }] }, options)
    const annule = annulerPieceEncaissements([{ encaissement: seule.encaissements[0], resultat }], { ecriture: seule.traitement, comptes, segmentSyndicat: SEGMENT }, saisie)
    // Décision du 30/11/2026 (question 12) : famille propre à l'erreur de saisie, distincte du rejet de la banque.
    expect(annule.traitement).toMatchObject({ famille: "Annulation d'encaissement pour erreur de saisie", annule: 't-enc-1', date: '2026-01-13' })
    const rejet = annulerEncaissement(
      seule.encaissements[0],
      { ecriture: seule.traitement, resultat, postes: resultat.postes, comptes, segmentSyndicat: SEGMENT },
      { id: 't-rejet', date: '2026-01-13', motif: 'Virement retourné', piece: 'AVIS-1' },
    )
    expect(rejet.traitement.famille).toBe("Annulation d'encaissement")
    expect(annule.traitement.mouvements.map((m) => [m.sens, m.compte, m.montantCentimes])).toEqual([
      ['credit', 'TILL.51200.00000.0', 50_000],
      ['debit', 'TILL.45000.00001.0', 40_000],
      ['debit', 'TILL.45000.00001.0', 10_000],
    ])
  })

  it('encaissement réimputé : la date de la correction n’est contrôlée que si une correction est écrite ; pièces et imputation courante se recoupent', () => {
    // Compte A, deux appels de même exigibilité : 350,00 € imputés au prorata, 200,00 € et 150,00 €.
    const e1 = virement('E1', 'cpt-A', 35_000)
    const { resultats, postes } = imputerEncaissements([e1], [poste('B1:lot-1', 'cpt-A', 40_000), poste('B2:lot-1', 'cpt-A', 30_000)])
    const [resultat] = resultats
    expect(resultat.lignes.map((l) => l.montantCentimes)).toEqual([20_000, 15_000])
    const ecrit = traitementEncaissements({ encaissements: [{ encaissement: e1, resultat }] }, options)
    const [encaissement] = ecrit.encaissements
    const contexte = { ecriture: ecrit.traitement, resultat, postes, comptes, segmentSyndicat: SEGMENT }
    const saisie = { id: 't-ann', date: '2026-01-13', motif: 'Virement retourné', piece: 'AVIS-1' }
    const correction = { id: 't-corr', date: '2026-01-13' }
    const aller = reclassement('t-r1', '2026-01-20', 'B1', 'B2')
    const retour = reclassement('t-r2', '2026-01-21', 'B2', 'B1')
    // Deux reclassements qui se compensent : aucune correction n'est écrite, sa date (antérieure aux deux pièces) ne refuse rien.
    const compense = annulerEncaissement(encaissement, { ...contexte, reimputation: { courante: resultat, reclassements: [aller, retour], correction } }, saisie)
    expect(compense.correction).toBeNull()
    expect(compense.encaissement.annulation).toMatchObject({ reclassements: ['t-r1', 't-r2'] })
    expect(compense.encaissement.annulation).not.toHaveProperty('correctionId')
    // Un seul reclassement : la correction du 13/01 précéderait la pièce du 20/01 ; le refus la nomme par son numéro.
    const courante = { ...resultat, lignes: [{ posteId: 'B1:lot-1', montantCentimes: 19_000 }, { posteId: 'B2:lot-1', montantCentimes: 16_000 }] }
    expect(() => annulerEncaissement(encaissement, { ...contexte, reimputation: { courante, reclassements: [{ ...aller, numero: 7 }], correction } }, saisie)).toThrow(
      /Encaissement E1 : correction datée du 13\/01\/2026, antérieure à la pièce de reclassement n° 7 du 20\/01\/2026 qu'elle contre-passe/,
    )
    // Pièce d'origine et reclassement qui ne redonnent pas l'imputation courante : refus en clair (compte, appel, montants).
    expect(() => annulerEncaissement(encaissement, { ...contexte, reimputation: { courante: resultat, reclassements: [aller], correction: { id: 't-corr', date: '2026-01-25' } } }, saisie)).toThrow(
      /ne redonnent pas son imputation courante \(compte TILL\.45000\.00001\.0, appel B1 \(Budget\) : 190,00\s€ écrits au crédit, 200,00\s€ attendus\) ; l'écriture contraire ne contre-passe que ce qui a été écrit/,
    )
  })
})

describe('décision du 30/11/2026 (question 12) — famille propre à l’annulation pour erreur de saisie', () => {
  it('famille de VitFix, connue du journal et du verrou de saisie, hors du référentiel relevé dans Gestéam', () => {
    expect(FAMILLE_ANNULATION_ERREUR_DE_SAISIE).toBe("Annulation d'encaissement pour erreur de saisie")
    expect(FAMILLES_TRAITEMENT_VITFIX).toEqual(["Annulation d'encaissement pour erreur de saisie"])
    // Le référentiel observé n'est pas modifié : la famille s'ajoute à côté.
    const observees: string[] = Object.values(FAMILLE_TRAITEMENT).flat()
    expect(observees).not.toContain(FAMILLE_ANNULATION_ERREUR_DE_SAISIE)
    expect(FAMILLES_TRAITEMENT_CONNUES.has(FAMILLE_ANNULATION_ERREUR_DE_SAISIE)).toBe(true)
    expect(FAMILLES_TRAITEMENT_CONNUES.has("Annulation d'encaissement")).toBe(true)
    expect(FAMILLES_TRAITEMENT_CONNUES.size).toBe(observees.length + 1)
    const mouvements = [
      { compte: 'TILL.45000.00001.0', sens: 'debit' as const, montantCentimes: 1_000 },
      { compte: 'TILL.51200.00000.0', sens: 'credit' as const, montantCentimes: 1_000 },
    ]
    const ecrit = creerTraitement({ id: 't-1', famille: FAMILLE_ANNULATION_ERREUR_DE_SAISIE, date: '2026-01-13', mouvements })
    expect(ecrit.famille).toBe(FAMILLE_ANNULATION_ERREUR_DE_SAISIE)
    // Cycle comptable, comme l'annulation d'encaissement ; aucune annulation générique de cette famille.
    expect(cycleDeFamille(FAMILLE_ANNULATION_ERREUR_DE_SAISIE)).toBe('comptable')
    expect(() => annulerTraitement(ecrit, { id: 't-2', date: '2026-01-14' })).toThrow(/Aucune annulation observée/)
    // Verrou de saisie : un périmètre peut la viser ; une famille inconnue reste un défaut.
    expect(defautDuPerimetre({ familles: [FAMILLE_ANNULATION_ERREUR_DE_SAISIE] })).toBeNull()
    expect(defautDuPerimetre({ familles: ['Famille inventée' as never] })).toBe('famille inconnue « Famille inventée »')
  })
})

describe('en-tête du module', () => {
  const SOURCE = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'encaissements-pieces.ts'), 'utf8')
  const EN_TETE = SOURCE.slice(0, SOURCE.indexOf('*/')).replaceAll(/\s*\n\s*\*\s*/g, ' ')

  it('date de l’écriture : le livre journal enregistre jour par jour (arrêté du 14 mars 2005, art. 2 ; C. com. R. 123-174, renvoi déduit)', () => {
    expect(EN_TETE).toContain(
      '« tenu selon les dispositions du décret n° 83-1020 du 29 novembre 1983, enregistre chronologiquement les opérations ayant une incidence financière sur le fonctionnement du syndicat »',
    )
    expect(EN_TETE).toContain(
      "C. com. R. 123-174 : « Les mouvements affectant le patrimoine de l'entreprise sont enregistrés opération par opération et jour par jour pour le livre-journal »",
    )
    expect(EN_TETE).toContain(
      "« Les opérations de même nature, réalisées en un même lieu et au cours d'une même journée, peuvent être récapitulées sur une pièce justificative unique »",
    )
    expect(EN_TETE).toMatch(/🔵 Déduit :.*le renvoi de l'arrêté au décret n° 83-1020, abrogé, vaut renvoi à C\. com\. R\. 123-174 \(D\. 2007-431 art\. 2 ;/)
    expect(EN_TETE).not.toMatch(/au plus tôt du jour des encaissements/)
    // Décision du 20/11/2026 (partie C, F111) : la règle est gardée ; la question n'est plus ouverte.
    expect(EN_TETE).not.toMatch(/« Date de prise en compte d'un encaissement : remise, valeur ou relevé \? »/)
    expect(EN_TETE).toMatch(/Décision du 20\/11\/2026 \(partie C, F111\) : règle gardée : la date de l'encaissement est la date de l'opération sur le relevé/)
  })

  it('J67, R101 : la question des comptes 401, 409, 461, 487 et de la subvention sans notification est tranchée', () => {
    expect(EN_TETE).not.toMatch(/Faut-il admettre aussi en recette 401 ou 409/)
    // Arrêté du 14/03/2005, art. 7 : 401 « Factures parvenues », 409 « Fournisseurs débiteurs » (chacun son intitulé).
    expect(EN_TETE).toMatch(/J67, R101.*401 « Factures parvenues » et 409 « Fournisseurs débiteurs ».*461.*487.*711/)
    expect(EN_TETE).not.toMatch(/401 et 409 « Fournisseurs débiteurs »/)
  })
})

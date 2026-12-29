import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MENTION_BUDGET_EXERCICE_PRECEDENT,
  alertePlafondRecuperablePersonnel,
  alerteRecuperableCompte644,
  alertesBudgetProgressif,
  budgetDeReference,
  budgetProgressif,
  controlerBudgetProgressif,
  controlerFicheAnalytique,
  controlerHausseFacture,
  creerFicheAnalytique,
  depensesDepuisTraitements,
  ligneDepuisAnalytique,
  mouvementsBudgetDepuisTraitements,
  poidsEcoules,
  type DepenseAnalytique,
  type ExerciceDuBudget,
  type FicheAnalytique,
  type MouvementBudgetDate,
  type Saisonnalite,
} from '@/lib/administrateur-judiciaire/domain/analytiques'
import * as moduleAnalytiques from '@/lib/administrateur-judiciaire/domain/analytiques'
import { echeancesBudget } from '@/lib/administrateur-judiciaire/domain/appels-budget'
import { creerBudget, creerExercice, estBudgetVote, type StatutExercice } from '@/lib/administrateur-judiciaire/domain/exercices-budgets'
import { ecritureFactureVentilee, type LigneFacture } from '@/lib/administrateur-judiciaire/domain/facture-ventilee'
import { PARTS_RECUPERABLES_DECRET_87_713 } from '@/lib/administrateur-judiciaire/domain/personnel-syndicat'
import { creerCleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import { creerTraitement, type Traitement } from '@/lib/administrateur-judiciaire/domain/traitements'

/**
 * Point 28 du bilan Gestéam → VitFix : fiche analytique et alertes de dépense (cartographie Gestéam T13 § 4.1, T21 § 9.1,
 * T24 § 5, T43 § 14). Règles de GESTION : aucun texte n'impose d'alerte de hausse ni de budget progressif.
 * - La fiche porte le compte, la rubrique, la clé, la part récupérable, la TVA (code), les honoraires et deux alertes.
 * - La ligne de facture porte l'analytique (son id : le code n'est pas unique) ; la clé du syndicat l'emporte sur la fiche.
 * - Alerte de hausse : « si par rapport à la facture précédente le dépassement atteint n % », hors contrat.
 * - Budget progressif : budget × part cumulée des mois écoulés selon une saisonnalité J…D, seuil en %.
 */

/** Saisonnalité « chauffage » : J 20, F 18, M 14, A 8, M 2, J à S 0, O 8, N 12, D 18 (total 100 %). */
const CHAUFFAGE: Saisonnalite = [20, 18, 14, 8, 2, 0, 0, 0, 0, 8, 12, 18]

const fiche = (surcharge: Partial<FicheAnalytique> = {}): FicheAnalytique => ({
  id: 'an-010',
  code: '010',
  libelle: 'Salaires gardien',
  horsService: false,
  comptePlan: '64100',
  rubrique: '010',
  codeFiscal: null,
  tva: null,
  tvaLibre: true,
  unite: null,
  cle: null,
  recuperablePct: 75,
  nonSoumisHonoraires: false,
  nonDeductible: false,
  tauxHonorairesPct: null,
  libelleEcriture: null,
  dossier: null,
  groupeDepenses: null,
  domaine: null,
  alerteHaussePct: null,
  alerteBudgetPct: null,
  saisonnalite: null,
  ...surcharge,
})

const codes = (f: FicheAnalytique) => controlerFicheAnalytique(f).map((a) => a.code)

describe('fiche analytique', () => {
  it('une fiche complète est conforme ; la clé peut rester vide au paramétrage (T24 § 5)', () => {
    expect(controlerFicheAnalytique(fiche())).toEqual([])
    expect(controlerFicheAnalytique(fiche({ cle: '001', saisonnalite: CHAUFFAGE, alerteBudgetPct: 10, alerteHaussePct: 5 }))).toEqual([])
  })

  it('code sur 3 caractères alphanumériques, compte du plan sur 5', () => {
    expect(codes(fiche({ code: '01' }))).toEqual(['code_invalide'])
    expect(codes(fiche({ code: '01a' }))).toEqual(['code_invalide'])
    expect(codes(fiche({ code: 'X0H' }))).toEqual([])
    expect(codes(fiche({ comptePlan: '641' }))).toEqual(['compte_invalide'])
  })

  it('part récupérable et taux d’honoraires entre 0 et 100 ; taux incohérent avec « Non soumis honoraires »', () => {
    expect(codes(fiche({ recuperablePct: 120 }))).toEqual(['recuperable_invalide'])
    expect(codes(fiche({ recuperablePct: Number.NaN }))).toEqual(['recuperable_invalide'])
    expect(codes(fiche({ tauxHonorairesPct: 150 }))).toEqual(['honoraires_invalide'])
    expect(codes(fiche({ nonSoumisHonoraires: true, tauxHonorairesPct: 5 }))).toEqual(['honoraires_incoherents'])
    expect(codes(fiche({ nonSoumisHonoraires: true, tauxHonorairesPct: 0 }))).toEqual([])
  })

  it('seuils d’alerte : nombre fini positif ou nul, deux décimales au plus', () => {
    expect(codes(fiche({ alerteHaussePct: -1 }))).toEqual(['seuil_invalide'])
    expect(codes(fiche({ alerteBudgetPct: Number.NaN }))).toEqual(['seuil_invalide'])
    expect(codes(fiche({ alerteBudgetPct: 2.555 }))).toEqual(['seuil_invalide'])
    expect(codes(fiche({ alerteHaussePct: 0, alerteBudgetPct: 2.5 }))).toEqual([])
  })

  it('saisonnalité : 12 valeurs entre 0 et 100, deux décimales au plus, total exactement 100 %', () => {
    const egale: Saisonnalite = [8.34, 8.34, 8.34, 8.34, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33]
    expect(codes(fiche({ saisonnalite: egale }))).toEqual([])
    const a99: Saisonnalite = [20, 18, 14, 8, 2, 0, 0, 0, 0, 8, 12, 17]
    expect(codes(fiche({ saisonnalite: a99 }))).toEqual(['saisonnalite_invalide'])
    const treize = [...CHAUFFAGE, 0] as unknown as Saisonnalite
    expect(codes(fiche({ saisonnalite: treize }))).toEqual(['saisonnalite_invalide'])
    const troisDecimales: Saisonnalite = [8.333, 8.333, 8.334, 8.34, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33]
    expect(codes(fiche({ saisonnalite: troisDecimales }))).toEqual(['saisonnalite_invalide'])
    const negative: Saisonnalite = [120, -20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    expect(codes(fiche({ saisonnalite: negative }))).toEqual(['saisonnalite_invalide'])
  })

  it('création : normalise les textes (espaces, champ vide → null), refuse la première anomalie et un identifiant vide', () => {
    const creee = creerFicheAnalytique(fiche({ code: ' 010 ', libelle: ' Salaires gardien ', rubrique: '  ', cle: ' 001 ', domaine: '' }))
    expect(creee).toMatchObject({ code: '010', libelle: 'Salaires gardien', rubrique: null, cle: '001', domaine: null })
    expect(() => creerFicheAnalytique(fiche({ code: '01', comptePlan: '641' }))).toThrow(/Code analytique/)
    expect(() => creerFicheAnalytique(fiche({ id: ' ' }))).toThrow(/identifiant/)
  })

  it('création : les champs facultatifs omis valent null (textes, taux d’honoraires, seuils, saisonnalité)', () => {
    const creee = creerFicheAnalytique({
      id: 'an-460',
      code: '460',
      libelle: 'Entretien espaces verts',
      horsService: false,
      comptePlan: '61500',
      tvaLibre: false,
      recuperablePct: 100,
      nonSoumisHonoraires: false,
      nonDeductible: false,
    })
    expect(creee).toEqual(fiche({ id: 'an-460', code: '460', libelle: 'Entretien espaces verts', comptePlan: '61500', rubrique: null, tvaLibre: false, recuperablePct: 100 }))
  })
})

describe('J67, R38 — part récupérable d’une analytique de personnel (décret n° 87-713, art. 2)', () => {
  it('valeur libre de 0 à 100 % : jamais refusée au-delà du plafond ; le plafond est le taux proposé par défaut', () => {
    expect(controlerFicheAnalytique(fiche({ recuperablePct: 90 }))).toEqual([])
    const proposee = fiche({ recuperablePct: PARTS_RECUPERABLES_DECRET_87_713.gardien_une_tache })
    expect(alertePlafondRecuperablePersonnel(proposee, 'gardien_une_tache')).toBeNull()
  })

  it('alerte non bloquante au-delà du plafond de la catégorie ; aucune en deçà ou au plafond', () => {
    expect(alertePlafondRecuperablePersonnel(fiche(), 'gardien_entretien_et_rejets')).toBeNull()
    expect(alertePlafondRecuperablePersonnel(fiche({ recuperablePct: 80 }), 'gardien_entretien_et_rejets')).toEqual({
      code: 'recuperable_au_dela_du_plafond',
      message:
        "Part récupérable de 80 % au-delà du plafond de 75 % : plafond du décret n° 87-713 pour un bail d'habitation ; 75 % ou 40 % selon le contrat de travail du gardien (J67, R38).",
    })
    expect(alertePlafondRecuperablePersonnel(fiche(), 'gardien_une_tache')?.message).toMatch(/au-delà du plafond de 40 %/)
    expect(alertePlafondRecuperablePersonnel(fiche({ recuperablePct: 100 }), 'employe_immeuble')).toBeNull()
    expect(alertePlafondRecuperablePersonnel(fiche({ recuperablePct: 15 }), 'encadrement_technique_regie')?.message).toMatch(/plafond de 10 %/)
    expect(() => alertePlafondRecuperablePersonnel(fiche({ recuperablePct: 120 }), 'employe_immeuble')).toThrow(/récupérable/)
  })

  it('compte 644 (médecine du travail payée sur facture, mutuelle) : ligne de facture à 0 % malgré la fiche, avec une alerte non bloquante', () => {
    const medecine = fiche({ id: 'an-012', code: '012', libelle: 'Médecine du travail', comptePlan: '64400', cle: '001', recuperablePct: 75 })
    expect(controlerFicheAnalytique(medecine)).toEqual([])
    expect(ligneDepuisAnalytique(medecine, { montantTtcCentimes: 12_000 }).recupLocatairePct).toBe(0)
    expect(alerteRecuperableCompte644(medecine)).toEqual({
      code: 'recuperable_exclu_force',
      message:
        "Analytique 012 : Compte 644 « Autres (médecine du travail, mutuelles, etc.) » : jamais récupérable, 0 % appliqué au lieu des 75 % de l'analytique (Décret n° 87-713, art. 2, c ; J67, R38 et R39).",
    })
    expect(alerteRecuperableCompte644({ ...medecine, comptePlan: '64410', recuperablePct: 12.5 })?.message).toMatch(/au lieu des 12,5 %/)
    // Part déjà nulle, ou autre compte : rien à signaler, le taux de la fiche est repris.
    expect(alerteRecuperableCompte644({ ...medecine, recuperablePct: 0 })).toBeNull()
    expect(alerteRecuperableCompte644(fiche())).toBeNull()
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000 }).recupLocatairePct).toBe(75)
  })

  it('en-tête : la question (i) est tranchée (J67, R38), retirée du 🔴', () => {
    const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'analytiques.ts'), 'utf8').replaceAll(
      /\r?\n\s*\*\s*/g,
      ' ',
    )
    expect(source).not.toMatch(/\(i\) Part récupérable : la limiter aux pourcentages du décret/)
    expect(source).toMatch(/J67, R38 \(décision du 17\/11\/2026\) : part récupérable laissée libre, de 0 à 100 %/)
  })
})

describe('ligne de facture depuis la fiche analytique', () => {
  it('recopie compte, rubrique, code fiscal, part récupérable et « non déductible » ; l’analytique est l’id de la fiche', () => {
    const ligne = ligneDepuisAnalytique(fiche({ cle: '001', codeFiscal: 'F3', nonDeductible: true }), { montantTtcCentimes: 120_000 })
    expect(ligne).toEqual({
      comptePlan: '64100',
      analytique: 'an-010',
      cleRepartition: '001',
      rubrique: '010',
      codeFiscal: 'F3',
      montantTtcCentimes: 120_000,
      recupLocatairePct: 75,
      nonDeductible: true,
      lotId: null,
      rattachement: null,
      baseHonorairesCentimes: null,
      tauxHonorairesPct: null,
    })
  })

  it('la clé du syndicat l’emporte sur celle de la fiche ; sans clé, la ligne est refusée', () => {
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 1_000, cleSyndicat: '003' }).cleRepartition).toBe('003')
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 1_000, cleSyndicat: ' ' }).cleRepartition).toBe('001')
    expect(() => ligneDepuisAnalytique(fiche(), { montantTtcCentimes: 1_000 })).toThrow(/clé du syndicat/)
  })

  it('refuse une fiche hors service, une fiche invalide et un montant nul, négatif ou non entier', () => {
    expect(() => ligneDepuisAnalytique(fiche({ cle: '001', horsService: true }), { montantTtcCentimes: 1_000 })).toThrow(/hors service/)
    expect(() => ligneDepuisAnalytique(fiche({ cle: '001', comptePlan: '641' }), { montantTtcCentimes: 1_000 })).toThrow(/Compte/)
    expect(() => ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 0 })).toThrow(/Montant/)
    expect(() => ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 10.5 })).toThrow(/Montant/)
    // Aligné sur creerTraitement, seul chemin d'écriture : une ligne négative ne pourrait pas être écrite.
    const soumise = fiche({ cle: '001', tauxHonorairesPct: 3 })
    expect(() => ligneDepuisAnalytique(soumise, { montantTtcCentimes: -12_000 })).toThrow(/Montant invalide \(-12000\) : centimes entiers strictement positifs/)
    expect(() => ligneDepuisAnalytique(soumise, { montantTtcCentimes: -12_000, montantHtCentimes: -10_000 })).toThrow(/strictement positifs/)
  })

  it('honoraires : base = montant HT fourni, taux de la fiche ; aucun si « Non soumis honoraires » ou sans taux', () => {
    const soumise = fiche({ cle: '001', tauxHonorairesPct: 3 })
    expect(ligneDepuisAnalytique(soumise, { montantTtcCentimes: 12_000, montantHtCentimes: 10_000 })).toMatchObject({
      baseHonorairesCentimes: 10_000,
      tauxHonorairesPct: 3,
    })
    // 🔵 Sans HT, la base reste à compléter : jamais le TTC (la base légale est hors taxe).
    expect(ligneDepuisAnalytique(soumise, { montantTtcCentimes: 12_000 })).toMatchObject({ baseHonorairesCentimes: null, tauxHonorairesPct: 3 })
    expect(
      ligneDepuisAnalytique(fiche({ cle: '001', nonSoumisHonoraires: true, tauxHonorairesPct: 0 }), { montantTtcCentimes: 12_000, montantHtCentimes: 10_000 }),
    ).toMatchObject({ baseHonorairesCentimes: null, tauxHonorairesPct: null })
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, montantHtCentimes: 10_000 })).toMatchObject({
      baseHonorairesCentimes: null,
      tauxHonorairesPct: null,
    })
    expect(() => ligneDepuisAnalytique(soumise, { montantTtcCentimes: 12_000, montantHtCentimes: 12_001 })).toThrow(/hors taxe/)
    expect(() => ligneDepuisAnalytique(soumise, { montantTtcCentimes: 12_000, montantHtCentimes: -1 })).toThrow(/hors taxe/)
  })

  it('lot, rattachement et contrat suivent la ligne jusqu’à l’écriture (liens), « non déductible » jusqu’aux attributs', () => {
    const ligne = ligneDepuisAnalytique(fiche({ cle: '001', nonDeductible: true }), {
      montantTtcCentimes: 5_000,
      lotId: 'lot-3',
      rattachement: { type: 'travaux', id: 'OP001' },
      contratId: 'ctr-9',
    })
    expect(ligne.rattachement).toEqual({ type: 'travaux', id: 'OP001' })
    const t = ecritureFactureVentilee({ id: 't-1', date: '2026-10-15', segmentSyndicat: 'TILL', auxiliaireFournisseur: 'GARDI', totalTtcCentimes: 5_000, lignes: [ligne] })
    expect(t.mouvements[0]).toMatchObject({
      compte: 'TILL.64100.OP001.0',
      attributs: { analytique: 'an-010', cle: '001', nonDeductible: true, recupLocatairePct: 75 },
      liens: { lotId: 'lot-3', travauxId: 'OP001', contratId: 'ctr-9' },
    })
  })
})

const ligneEau = (montantTtcCentimes: number, surcharge: Partial<LigneFacture> = {}): LigneFacture => ({
  ...ligneDepuisAnalytique(fiche({ id: 'an-210', code: '210', comptePlan: '60100', rubrique: '210', cle: '001', recuperablePct: 100 }), {
    montantTtcCentimes,
  }),
  ...surcharge,
})

const facture = (id: string, date: string, lignes: LigneFacture[]): Traitement =>
  ecritureFactureVentilee({
    id,
    date,
    segmentSyndicat: 'TILL',
    auxiliaireFournisseur: 'EAU01',
    totalTtcCentimes: lignes.reduce((s, l) => s + l.montantTtcCentimes, 0),
    lignes,
  })

const depense = (id: string, date: string, montantTtcCentimes: number, contratId: string | null = null): DepenseAnalytique => ({
  id,
  date,
  analytique: 'an-210',
  montantTtcCentimes,
  contratId,
})

describe('dépenses par analytique tirées des écritures de factures', () => {
  it('une dépense par facture et par analytique (somme des lignes), avec le contrat de la ligne', () => {
    const t1 = facture('t-1', '2026-01-15', [ligneEau(60_000), ligneEau(40_000), ligneEau(7_000, { analytique: 'an-460', comptePlan: '61500' })])
    const t2 = facture('t-2', '2026-04-15', [ligneEau(80_000, { contratId: 'ctr-1' })])
    expect(depensesDepuisTraitements([t1, t2])).toEqual([
      { id: 't-1', date: '2026-01-15', analytique: 'an-210', montantTtcCentimes: 100_000, contratId: null },
      { id: 't-1', date: '2026-01-15', analytique: 'an-460', montantTtcCentimes: 7_000, contratId: null },
      { id: 't-2', date: '2026-04-15', analytique: 'an-210', montantTtcCentimes: 80_000, contratId: 'ctr-1' },
    ])
  })

  it('facture mixte sur une analytique : la part hors contrat forme sa propre dépense, contrôlée et utilisable comme précédente', () => {
    const t0 = facture('t-0', '2026-01-01', [ligneEau(1_000)])
    const t1 = facture('t-1', '2026-02-01', [ligneEau(5_000), ligneEau(500, { contratId: 'c1' })])
    const t1Inverse = facture('t-1', '2026-02-01', [ligneEau(500, { contratId: 'c1' }), ligneEau(5_000)])
    const t2 = facture('t-2', '2026-03-01', [ligneEau(6_000)])
    const depenses = depensesDepuisTraitements([t0, t1, t2])
    expect(depenses).toEqual([
      { id: 't-0', date: '2026-01-01', analytique: 'an-210', montantTtcCentimes: 1_000, contratId: null },
      { id: 't-1', date: '2026-02-01', analytique: 'an-210', montantTtcCentimes: 5_000, contratId: null },
      { id: 't-1', date: '2026-02-01', analytique: 'an-210', montantTtcCentimes: 500, contratId: 'c1' },
      { id: 't-2', date: '2026-03-01', analytique: 'an-210', montantTtcCentimes: 6_000, contratId: null },
    ])
    expect(depensesDepuisTraitements([t1Inverse]).map((d) => [d.montantTtcCentimes, d.contratId])).toEqual([
      [500, 'c1'],
      [5_000, null],
    ])
    // La part hors contrat de t-1 (+400 % sur t-0) est contrôlée ; la part sous contrat relève du prix attendu.
    expect(controlerHausseFacture(depenses[1], depenses, 10)).toMatchObject({ statut: 'alerte', haussePct: 400, precedente: { id: 't-0' } })
    expect(controlerHausseFacture(depenses[2], depenses, 10).statut).toBe('sous_contrat')
    // t-2 se compare à la part hors contrat de t-1 (+20 %), pas à t-0.
    expect(controlerHausseFacture(depenses[3], depenses, 10)).toMatchObject({ statut: 'alerte', haussePct: 20, precedente: { id: 't-1', contratId: null } })
  })

  it('ignore les autres familles, les lignes sans analytique, la facture annulée et son annulation', () => {
    const t1 = facture('t-1', '2026-01-15', [ligneEau(100_000), ligneEau(5_000, { analytique: null })])
    const t3 = facture('t-3', '2026-02-15', [ligneEau(90_000)])
    const annulation = creerTraitement({
      id: 't-3-annul',
      famille: 'Saisie de factures',
      date: '2026-02-20',
      annule: 't-3',
      mouvements: t3.mouvements.map(({ compte, sens, montantCentimes, attributs }) => ({
        compte,
        sens: sens === 'debit' ? ('credit' as const) : ('debit' as const),
        montantCentimes,
        ...(attributs ? { attributs } : {}),
      })),
    })
    const encaissement = creerTraitement({
      id: 'e-1',
      famille: 'Encaissement',
      date: '2026-02-01',
      mouvements: [
        { compte: 'TILL.51200.00000.0', sens: 'debit', montantCentimes: 500, attributs: { analytique: 'an-210' } },
        { compte: 'TILL.45000.00012.0', sens: 'credit', montantCentimes: 500 },
      ],
    })
    expect(depensesDepuisTraitements([t1, t3, annulation, encaissement])).toEqual([
      { id: 't-1', date: '2026-01-15', analytique: 'an-210', montantTtcCentimes: 100_000, contratId: null },
    ])
  })
})

describe('alerte de hausse par rapport à la facture précédente de la même analytique (hors contrat)', () => {
  const historique = [depense('t-1', '2026-01-15', 100_000), depense('t-0', '2025-10-15', 50_000)]

  it('« dépassement atteint » : une hausse de 10 % alerte sur un seuil de 10 %, 9,999 % non', () => {
    const alerte = controlerHausseFacture(depense('t-2', '2026-04-15', 110_000), historique, 10)
    expect(alerte).toMatchObject({ statut: 'alerte', haussePct: 10, precedente: { id: 't-1' } })
    expect(alerte.message).toMatch(/10 %/)
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 109_999), historique, 10)).toMatchObject({ statut: 'conforme', haussePct: 9.99 })
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 41_000), [depense('t-1', '2026-01-15', 40_000)], 2.5).statut).toBe('alerte')
  })

  it('le pourcentage affiché (centièmes, arrondi par défaut) atteint le seuil si et seulement si l’alerte est levée', () => {
    const precedente = [depense('t-1', '2026-01-01', 100_000)]
    const sous = controlerHausseFacture(depense('t-2', '2026-04-15', 109_999), precedente, 10)
    expect(sous).toMatchObject({ statut: 'conforme', haussePct: 9.99 })
    expect(sous.message).toBe('Écart de 9,99 % avec la facture du 01/01/2026, sous le seuil de 10 %.')
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 109_960), precedente, 10)).toMatchObject({ statut: 'conforme', haussePct: 9.96 })
    const auSeuil = controlerHausseFacture(depense('t-2', '2026-04-15', 110_040), precedente, 10.04)
    expect(auSeuil).toMatchObject({ statut: 'alerte', haussePct: 10.04 })
    expect(auSeuil.message).toBe('Hausse de 10,04 % par rapport à la facture du 01/01/2026 (seuil 10,04 %).')
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 110_049), precedente, 10.05)).toMatchObject({ statut: 'conforme', haussePct: 10.04 })
    // Baisse infime : affichée négative, jamais « 0 % ».
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 99_999), precedente, 0)).toMatchObject({ statut: 'conforme', haussePct: -0.01 })
  })

  it('montant identique à la précédente sur un seuil de 0 % : aucune hausse, message sans « sous le seuil »', () => {
    const egal = controlerHausseFacture(depense('t-2', '2026-04-15', 100_000), [depense('t-1', '2026-01-01', 100_000)], 0)
    expect(egal).toMatchObject({ statut: 'conforme', haussePct: 0 })
    expect(egal.message).toBe('Montant identique à la facture du 01/01/2026 : aucune hausse.')
  })

  it('une baisse n’alerte jamais ; un seuil de 0 % alerte à la moindre hausse', () => {
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 90_000), historique, 0)).toMatchObject({ statut: 'conforme', haussePct: -10 })
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 100_001), historique, 0).statut).toBe('alerte')
  })

  it('sans seuil, sous contrat (controlerFactureContrat), sans facture précédente', () => {
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 200_000), historique, null).statut).toBe('sans_seuil')
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 200_000, 'ctr-1'), historique, 10).statut).toBe('sous_contrat')
    expect(controlerHausseFacture(depense('t-2', '2025-01-15', 200_000), historique, 10)).toMatchObject({ statut: 'sans_precedente', precedente: null, haussePct: null })
  })

  it('la précédente : même analytique, hors contrat, strictement antérieure, montant positif ; la plus récente', () => {
    const autres = [
      ...historique,
      depense('t-c', '2026-03-01', 10_000, 'ctr-1'),
      { ...depense('t-a', '2026-03-02', 10_000), analytique: 'an-460' },
      depense('t-j', '2026-04-15', 10_000),
      depense('t-n', '2026-03-03', -5_000),
    ]
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 110_000), autres, 10).precedente?.id).toBe('t-1')
  })

  it('les écritures de factures alimentent le contrôle de bout en bout', () => {
    const depenses = depensesDepuisTraitements([facture('t-1', '2026-01-15', [ligneEau(100_000)]), facture('t-2', '2026-04-15', [ligneEau(125_000)])])
    expect(controlerHausseFacture(depenses[1], depenses, 20)).toMatchObject({ statut: 'alerte', haussePct: 25 })
  })

  it('refuse un seuil invalide', () => {
    expect(() => controlerHausseFacture(depense('t-2', '2026-04-15', 1), historique, -5)).toThrow(/Seuil/)
  })

  it('refuse, par une erreur en français, un montant non entier ou NaN (facture courante ou précédente)', () => {
    expect(() => controlerHausseFacture(depense('t-2', '2026-04-15', 100.5), historique, 10)).toThrow(
      /Montant de la facture t-2 invalide \(100\.5\) : centimes entiers attendus/,
    )
    expect(() => controlerHausseFacture(depense('t-2', '2026-04-15', 50.5), historique, 10)).toThrow(/centimes entiers/)
    expect(() => controlerHausseFacture(depense('t-2', '2026-04-15', Number.NaN), historique, 10)).toThrow(/centimes entiers/)
    expect(() => controlerHausseFacture(depense('t-2', '2026-04-15', 110_000), [depense('t-1', '2026-01-15', 90.5)], 10)).toThrow(
      /Montant de la facture t-1 invalide \(90\.5\)/,
    )
    // Une dépense invalide d'une autre analytique ne concerne pas ce contrôle.
    const autre = { ...depense('t-x', '2026-01-20', 90.5), analytique: 'an-460' }
    expect(controlerHausseFacture(depense('t-2', '2026-04-15', 110_000), [...historique, autre], 10).statut).toBe('alerte')
  })
})

/** Budget voté : le contrôle du budget progressif lit le statut du budget (décision du 30/11/2026, questions produit, F123). */
const VOTE = { statut: 'Voté', agId: 'ag-1', resolutions: { budget: 'R5', complement: null, honoraires: null, travaux: null } } as const
const CIVIL = { ouverture: '2026-01-01', cloture: '2026-12-31', ...VOTE }
const DECALE = { ouverture: '2026-07-01', cloture: '2027-06-30', ...VOTE }

describe('budget progressif : poids des mois écoulés', () => {
  it('exercice civil : janvier à mars écoulés (le mois en cours compte entier)', () => {
    expect(poidsEcoules(CHAUFFAGE, CIVIL, '2026-03-10')).toEqual({ ecoules: 5_200, total: 10_000 })
  })

  it('exercice décalé (juillet → juin) : chaque mois prend le poids de son mois civil', () => {
    expect(poidsEcoules(CHAUFFAGE, DECALE, '2026-11-20')).toEqual({ ecoules: 2_000, total: 10_000 })
  })

  it('premier exercice de 18 mois : les mois qui reviennent comptent deux fois', () => {
    const long = { ouverture: '2026-01-01', cloture: '2027-06-30' }
    expect(poidsEcoules(CHAUFFAGE, long, '2027-01-15')).toEqual({ ecoules: 12_000, total: 16_200 })
  })

  it('exercice ouvert en milieu de mois : douze périodes d’un mois, sans compter deux fois le mois d’ouverture', () => {
    expect(poidsEcoules(CHAUFFAGE, { ouverture: '2026-07-15', cloture: '2027-07-14' }, '2027-07-10')).toEqual({ ecoules: 10_000, total: 10_000 })
    expect(poidsEcoules(CHAUFFAGE, { ouverture: '2026-07-15', cloture: '2027-07-14' }, '2026-11-14')).toEqual({ ecoules: 800, total: 10_000 })
  })

  it('arrêté avant l’ouverture : rien d’écoulé ; après la clôture : tout', () => {
    expect(poidsEcoules(CHAUFFAGE, CIVIL, '2025-12-31')).toEqual({ ecoules: 0, total: 10_000 })
    expect(poidsEcoules(CHAUFFAGE, CIVIL, '2027-02-01')).toEqual({ ecoules: 10_000, total: 10_000 })
  })

  it('sans saisonnalité, ou si les mois de l’exercice pèsent 0 : douzièmes égaux (un poids par mois)', () => {
    expect(poidsEcoules(null, CIVIL, '2026-03-10')).toEqual({ ecoules: 3, total: 12 })
    expect(poidsEcoules(CHAUFFAGE, { ouverture: '2026-06-01', cloture: '2026-09-30' }, '2026-07-05')).toEqual({ ecoules: 2, total: 4 })
  })

  it('refuse des dates invalides ou une clôture avant l’ouverture', () => {
    expect(() => poidsEcoules(null, { ouverture: '2026-02-30', cloture: '2026-12-31' }, '2026-03-10')).toThrow(/ouverture/)
    expect(() => poidsEcoules(null, { ouverture: '2026-12-31', cloture: '2026-01-01' }, '2026-03-10')).toThrow(/clôture/)
    expect(() => poidsEcoules(null, CIVIL, '2026-13-01')).toThrow(/arrêté/)
  })
})

describe('budget progressif : montant', () => {
  it('budget × part cumulée des mois écoulés, arrondi au centime le plus proche', () => {
    expect(budgetProgressif(1_200_000, CHAUFFAGE, CIVIL, '2026-03-10')).toBe(624_000)
    const trimestre = { ouverture: '2026-01-01', cloture: '2026-03-31' }
    expect(budgetProgressif(100, null, trimestre, '2026-01-10')).toBe(33)
    expect(budgetProgressif(200, null, trimestre, '2026-01-10')).toBe(67)
    expect(budgetProgressif(1_200_000, CHAUFFAGE, CIVIL, '2027-01-01')).toBe(1_200_000)
  })

  it('refuse un prévu négatif, non entier ou au-delà des entiers sûrs', () => {
    expect(() => budgetProgressif(-1, null, CIVIL, '2026-03-10')).toThrow(/prévu/)
    expect(() => budgetProgressif(1.5, null, CIVIL, '2026-03-10')).toThrow(/prévu/)
    expect(() => budgetProgressif(Number.MAX_SAFE_INTEGER + 2, null, CIVIL, '2026-03-10')).toThrow(/prévu/)
  })
})

const ficheChauffage = (surcharge: Partial<FicheAnalytique> = {}): FicheAnalytique =>
  fiche({
    id: 'an-240',
    code: '240',
    libelle: 'Chauffage collectif',
    comptePlan: '60300',
    rubrique: '240',
    cle: '001',
    recuperablePct: 100,
    saisonnalite: CHAUFFAGE,
    alerteBudgetPct: 10,
    ...surcharge,
  })

const ligneChauffage = (montantTtcCentimes: number, cleSyndicat?: string): LigneFacture =>
  ligneDepuisAnalytique(ficheChauffage(), { montantTtcCentimes, ...(cleSyndicat ? { cleSyndicat } : {}) })

const budget = creerBudget([
  { cle: '001', compte: '60300', rubrique: '240', prevuCentimes: 1_200_000 },
  { cle: '001', compte: '64100', rubrique: '010', prevuCentimes: 2_400_000 },
])

const journal = [
  facture('f-0', '2025-12-20', [ligneChauffage(900_000)]),
  facture('f-1', '2026-01-15', [ligneChauffage(300_000)]),
  facture('f-2', '2026-02-15', [ligneChauffage(300_000)]),
  facture('f-3', '2026-03-05', [ligneChauffage(100_000)]),
  facture('f-4', '2026-03-20', [ligneChauffage(400_000)]),
]

/** Mouvement de budget daté saisi à la main, au débit de la ligne chauffage (001 · 60300 · 240). */
const chauffageDebite = (montantCentimes: number): MouvementBudgetDate => ({
  date: '2026-01-05',
  compte: 'TILL.60300.00000.0',
  cle: '001',
  rubrique: '240',
  sens: 'debit',
  montantCentimes,
})

describe('budget progressif : contrôle par analytique', () => {
  const mouvements = mouvementsBudgetDepuisTraitements(journal)

  it('les mouvements datés portent clé, compte et rubrique ; le crédit fournisseur n’en fait pas partie', () => {
    expect(mouvements).toHaveLength(5)
    expect(mouvements[1]).toEqual({ date: '2026-01-15', compte: 'TILL.60300.00000.0', cle: '001', rubrique: '240', sens: 'debit', montantCentimes: 300_000 })
  })

  it('une répartition de charges (ou son annulation) n’est pas une dépense : elle ne compte pas dans le réalisé', () => {
    const ecritures = (famille: 'Répartition de charges' | 'Annulation répartition de charges', id: string) =>
      creerTraitement({
        id,
        famille,
        date: '2026-03-31',
        mouvements: [
          { compte: 'TILL.60300.00000.0', sens: 'credit', montantCentimes: 700_000, attributs: { cle: '001', rubrique: '240' } },
          { compte: 'TILL.45000.00012.0', sens: 'debit', montantCentimes: 700_000, attributs: { cle: '001', rubrique: '240' } },
        ],
      })
    const avecRepartition = [...journal, ecritures('Répartition de charges', 'r-1'), ecritures('Annulation répartition de charges', 'r-2')]
    expect(mouvementsBudgetDepuisTraitements(avecRepartition)).toEqual(mouvements)
  })

  it('réalisé de l’ouverture à l’arrêté contre budget progressif : alerte au-delà du seuil', () => {
    const controle = controlerBudgetProgressif({ fiche: ficheChauffage(), budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' })
    expect(controle).toMatchObject({
      analytiqueId: 'an-240',
      ligne: { cle: '001', compte: '60300', rubrique: '240' },
      prevuCentimes: 1_200_000,
      budgetProgressifCentimes: 624_000,
      realiseCentimes: 700_000,
      depassementPct: 12.17,
      seuilPct: 10,
      statut: 'alerte',
    })
    expect(controle.message).toBe('Dépenses de 12,17 % au-dessus du budget progressif au 10/03/2026 (seuil 10 %).')
    expect(controlerBudgetProgressif({ fiche: ficheChauffage({ alerteBudgetPct: 15 }), budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' }).statut).toBe(
      'conforme',
    )
  })

  it('sans seuil : les montants sont calculés, sans alerte', () => {
    expect(controlerBudgetProgressif({ fiche: ficheChauffage({ alerteBudgetPct: null }), budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' })).toMatchObject({
      statut: 'sans_seuil',
      budgetProgressifCentimes: 624_000,
      realiseCentimes: 700_000,
    })
  })

  it('hors budget : aucune ligne (clé, compte, rubrique) ne correspond, ou la fiche est sans clé ou sans rubrique', () => {
    expect(controlerBudgetProgressif({ fiche: ficheChauffage({ rubrique: '241' }), budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' })).toMatchObject({
      statut: 'hors_budget',
      ligne: null,
    })
    const sansLigne = { statut: 'hors_budget', ligne: null, realiseCentimes: null, message: 'Analytique sans clé ou sans rubrique : aucune ligne de budget à suivre.' }
    expect(controlerBudgetProgressif({ fiche: ficheChauffage({ cle: null }), budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' })).toMatchObject(sansLigne)
    expect(controlerBudgetProgressif({ fiche: ficheChauffage({ rubrique: null }), budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' })).toMatchObject(sansLigne)
  })

  it('dépassement affiché en centièmes, arrondi par défaut : il atteint le seuil si et seulement si l’alerte est levée', () => {
    const budgetMensuel = creerBudget([{ cle: '001', compte: '60300', rubrique: '240', prevuCentimes: 120_000 }])
    const controle = (montantCentimes: number, seuil: number) =>
      controlerBudgetProgressif({
        fiche: ficheChauffage({ saisonnalite: null, alerteBudgetPct: seuil }),
        budget: budgetMensuel,
        mouvements: [chauffageDebite(montantCentimes)],
        exercice: CIVIL,
        dateArrete: '2026-01-10',
      })
    const auSeuil = controle(11_004, 10.04)
    expect(auSeuil).toMatchObject({ budgetProgressifCentimes: 10_000, depassementPct: 10.04, statut: 'alerte' })
    expect(auSeuil.message).toBe('Dépenses de 10,04 % au-dessus du budget progressif au 10/01/2026 (seuil 10,04 %).')
    expect(controle(11_003, 10.04)).toMatchObject({ depassementPct: 10.03, statut: 'conforme' })
  })

  it('refuse un mouvement de budget dont le montant n’est pas en centimes entiers strictement positifs', () => {
    for (const montant of [10.5, Number.NaN, 0, -100]) {
      const invalides = [chauffageDebite(montant)]
      expect(() => controlerBudgetProgressif({ fiche: ficheChauffage(), budget, mouvements: invalides, exercice: CIVIL, dateArrete: '2026-03-10' })).toThrow(
        /Mouvement de budget invalide .* centimes entiers strictement positifs attendus/,
      )
      expect(() => alertesBudgetProgressif([ficheChauffage()], { budget, mouvements: invalides, exercice: CIVIL, dateArrete: '2026-03-10' })).toThrow(
        /centimes entiers strictement positifs/,
      )
    }
  })

  it('la clé du syndicat désigne la ligne de budget quand la fiche n’en porte pas', () => {
    expect(
      controlerBudgetProgressif({ fiche: ficheChauffage({ cle: null }), cleSyndicat: '001', budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' }).statut,
    ).toBe('alerte')
  })

  it('budget progressif nul et dépense engagée : alerte, sans pourcentage', () => {
    const ete = [facture('f-5', '2026-08-01', [ligneChauffage(5_000)])]
    const budgetDecale = creerBudget([{ cle: '001', compte: '60300', rubrique: '240', prevuCentimes: 1_200_000 }])
    expect(
      controlerBudgetProgressif({ fiche: ficheChauffage(), budget: budgetDecale, mouvements: mouvementsBudgetDepuisTraitements(ete), exercice: DECALE, dateArrete: '2026-08-10' }),
    ).toMatchObject({ budgetProgressifCentimes: 0, realiseCentimes: 5_000, depassementPct: null, statut: 'alerte' })
  })

  it('alertes de l’exercice : seules les fiches en service, avec un seuil, en dépassement', () => {
    const fiches = [
      ficheChauffage(),
      ficheChauffage({ id: 'an-241', horsService: true }),
      ficheChauffage({ id: 'an-242', alerteBudgetPct: null }),
      fiche({ cle: '001', alerteBudgetPct: 10 }),
    ]
    expect(alertesBudgetProgressif(fiches, { budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' }).map((c) => [c.analytiqueId, c.statut])).toEqual([
      ['an-240', 'alerte'],
    ])
    expect(alertesBudgetProgressif([ficheChauffage({ cle: null })], { clesSyndicat: { 'an-240': '001' }, budget, mouvements, exercice: CIVIL, dateArrete: '2026-03-10' })).toHaveLength(1)
  })
})

describe('analytiques — en-tête : barème de l’administrateur provisoire', () => {
  const source = readFileSync(
    join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'analytiques.ts'),
    'utf8',
  ).replaceAll(/\r?\n\s*\*\s*/g, ' ')

  it('art. 10 de l’arrêté du 8/10/2015 : 3,5 % jusqu’à 15 000 € de budget, 3 % au-delà, partout dans l’en-tête', () => {
    expect(source).not.toMatch(/3,5 % ou 3 % selon que le budget prévisionnel excède ou non/)
    expect(source).toMatch(/art\. 10 : 3,5 % si le budget prévisionnel n'excède pas 15 000 €, 3 % au-delà/)
  })
})

describe('décision du 30/11/2026 (questions produit, F121) — clé de répartition et remplacement motivé sur la ligne de facture', () => {
  const REMPLACEMENT = { motif: 'Dépense propre au bâtiment B', auteur: 'comptable-1', le: '2026-03-10' }

  it('règle gardée : la clé du syndicat l’emporte sur celle de la fiche ; sans aucune clé, pas de ligne', () => {
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, cleSyndicat: '003' }).cleRepartition).toBe('003')
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000 }).cleRepartition).toBe('001')
    expect(() => ligneDepuisAnalytique(fiche(), { montantTtcCentimes: 12_000 })).toThrow(/sans clé/)
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000 })).not.toHaveProperty('remplacementAnalytique')
  })

  it('une ligne de facture remplace la clé de son analytique, avec son motif et sa trace (qui, quand, avant, après)', () => {
    const ligne = ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, cleSyndicat: '003', remplacement: { ...REMPLACEMENT, cle: ' 002 ' } })
    expect(ligne.cleRepartition).toBe('002')
    expect(ligne.comptePlan).toBe('64100')
    expect(ligne.remplacementAnalytique).toEqual({
      cle: { avant: '003', apres: '002' },
      comptePlan: null,
      motif: 'Dépense propre au bâtiment B',
      auteur: 'comptable-1',
      le: '2026-03-10',
    })
  })

  it('une ligne de facture remplace le compte de son analytique ; la clé retenue ne change pas', () => {
    const ligne = ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, comptePlan: '61500' } })
    expect(ligne).toMatchObject({ comptePlan: '61500', cleRepartition: '001', analytique: 'an-010' })
    expect(ligne.remplacementAnalytique).toMatchObject({ cle: null, comptePlan: { avant: '64100', apres: '61500' } })
    const lesDeux = ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, cle: '002', comptePlan: '61500' } })
    expect(lesDeux.remplacementAnalytique).toMatchObject({ cle: { avant: '001', apres: '002' }, comptePlan: { avant: '64100', apres: '61500' } })
  })

  it('sans clé du syndicat ni de la fiche, la clé de la ligne suffit ; la trace dit qu’il n’y en avait pas', () => {
    const ligne = ligneDepuisAnalytique(fiche(), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, cle: '002' } })
    expect(ligne.cleRepartition).toBe('002')
    expect(ligne.remplacementAnalytique?.cle).toEqual({ avant: null, apres: '002' })
    // Remplacer le seul compte ne donne pas de clé : toujours pas de ligne.
    expect(() => ligneDepuisAnalytique(fiche(), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, comptePlan: '61500' } })).toThrow(/sans clé/)
  })

  it('sans motif : refusé ; sans auteur, sans date valide : refusé', () => {
    const avec = (surcharge: Record<string, unknown>) => () =>
      ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, cle: '002', ...surcharge } as never })
    expect(avec({ motif: '   ' })).toThrow(/Remplacement de la clé ou du compte de l'analytique 010 : motif obligatoire/)
    expect(avec({ motif: undefined })).toThrow(/motif obligatoire/)
    expect(avec({ auteur: '' })).toThrow(/auteur attendu/)
    expect(avec({ le: '10/03/2026' })).toThrow(/date invalide \(10\/03\/2026\)/)
  })

  it('refuse un remplacement sans objet, sans effet, ou vers un compte mal formé', () => {
    const avec = (remplacement: Record<string, unknown>) => () =>
      ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, ...remplacement } as never })
    expect(avec({})).toThrow(/indiquer la clé ou le compte qui remplace/)
    expect(avec({ cle: '001' })).toThrow(/clé 001 déjà retenue/)
    expect(avec({ comptePlan: '64100' })).toThrow(/compte 64100 déjà celui de l'analytique/)
    expect(avec({ comptePlan: '615' })).toThrow(/Compte « 615 » : code du plan sur 5 caractères attendu/)
  })

  it('clés du syndicat fournies : une clé de remplacement inconnue est refusée dès la saisie ; sans la liste, rien ne change', () => {
    const saisie = { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, cle: '009' } }
    // Sans la liste : comme avant, la clé inconnue n'est relevée qu'à la régularisation des charges.
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), saisie).cleRepartition).toBe('009')
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), saisie, {}).cleRepartition).toBe('009')
    expect(() => ligneDepuisAnalytique(fiche({ cle: '001' }), saisie, { clesDuSyndicat: ['001', '002'] })).toThrow(
      /Remplacement de la clé ou du compte de l'analytique 010 : clé 009 absente des clés de répartition du syndicat \(001, 002\)/,
    )
    expect(() => ligneDepuisAnalytique(fiche({ cle: '001' }), saisie, { clesDuSyndicat: [] })).toThrow(/clé 009 absente des clés de répartition du syndicat \(aucune\)/)
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), saisie, { clesDuSyndicat: ['001', ' 009 '] }).cleRepartition).toBe('009')
    // La liste ne sert qu'à la clé qui remplace : un remplacement du seul compte n'est pas concerné.
    const compteSeul = { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, comptePlan: '61500' } }
    expect(ligneDepuisAnalytique(fiche({ cle: '001' }), compteSeul, { clesDuSyndicat: ['001', '002'] }).comptePlan).toBe('61500')
  })

  it('la part récupérable suit le compte retenu : un compte 644 de remplacement met la ligne à 0 %', () => {
    const ligne = ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, comptePlan: '64400' } })
    expect(ligne).toMatchObject({ comptePlan: '64400', recupLocatairePct: 0 })
  })

  it('la trace reste sur la ligne de facture ; l’écriture porte le compte et la clé retenus', () => {
    const ligne = ligneDepuisAnalytique(fiche({ cle: '001' }), { montantTtcCentimes: 12_000, remplacement: { ...REMPLACEMENT, cle: '002', comptePlan: '61500' } })
    const ecriture = facture('f-9', '2026-03-10', [ligne])
    const charge = ecriture.mouvements.find((m) => m.sens === 'debit')
    expect(charge).toMatchObject({ compte: 'TILL.61500.00000.0', attributs: { cle: '002', analytique: 'an-010' } })
  })
})

describe('décision du 30/11/2026 (questions produit, F122) — aucun seuil d’alerte par défaut, factures comparées en TTC', () => {
  it('garde : une fiche créée sans seuil n’en reçoit aucun ; sans seuil, aucune alerte de hausse ni de budget', () => {
    const { alerteHaussePct, alerteBudgetPct, saisonnalite, tauxHonorairesPct, ...sansSeuil } = fiche({ cle: '001' })
    const creee = creerFicheAnalytique(sansSeuil)
    expect([creee.alerteHaussePct, creee.alerteBudgetPct]).toEqual([null, null])
    expect([alerteHaussePct, alerteBudgetPct, saisonnalite, tauxHonorairesPct]).toEqual([null, null, null, null])
    const courante: DepenseAnalytique = { id: 'f-2', date: '2026-03-01', analytique: 'an-010', montantTtcCentimes: 900_000, contratId: null }
    const precedente: DepenseAnalytique = { id: 'f-1', date: '2026-02-01', analytique: 'an-010', montantTtcCentimes: 100_000, contratId: null }
    expect(controlerHausseFacture(courante, [precedente], creee.alerteHaussePct)).toMatchObject({ statut: 'sans_seuil', precedente: null, haussePct: null })
  })

  it('garde : les factures se comparent en TTC ; le hors taxe ne sert qu’à la base des honoraires', () => {
    const ligne = (ttc: number, ht: number) => ligneDepuisAnalytique(fiche({ cle: '001', tauxHonorairesPct: 3 }), { montantTtcCentimes: ttc, montantHtCentimes: ht })
    const factureDe = (id: string, date: string, ttc: number, ht: number) => facture(id, date, [ligne(ttc, ht)])
    // Même TTC, hors taxe différent : aucune hausse ; TTC en hausse, même hors taxe : hausse.
    const depenses = depensesDepuisTraitements([factureDe('f-1', '2026-01-10', 120_000, 100_000), factureDe('f-2', '2026-02-10', 120_000, 113_744), factureDe('f-3', '2026-03-10', 132_000, 113_744)])
    expect(depenses.map((d) => Object.keys(d).sort((a, b) => a.localeCompare(b)))).toEqual(Array.from({ length: 3 }, () => ['analytique', 'contratId', 'date', 'id', 'montantTtcCentimes']))
    expect(controlerHausseFacture(depenses[1], depenses, 5)).toMatchObject({ statut: 'conforme', haussePct: 0 })
    expect(controlerHausseFacture(depenses[2], depenses, 5)).toMatchObject({ statut: 'alerte', haussePct: 10 })
    expect(ligne(120_000, 100_000)).toMatchObject({ baseHonorairesCentimes: 100_000, tauxHonorairesPct: 3 })
  })
})

describe('décision du 30/11/2026 (questions produit, F123) — budget de référence tant que le budget de l’exercice n’est pas voté', () => {
  const resolutions = (budget: string | null) => ({ budget, complement: null, honoraires: null, travaux: null })
  const exercice = (annee: number, statut: StatutExercice, vote = true): ExerciceDuBudget => ({
    ouverture: `${annee}-01-01`,
    cloture: `${annee}-12-31`,
    statut,
    resolutions: resolutions(vote ? 'R5' : null),
  })
  const budgetDe = (prevuCentimes: number) => creerBudget([{ cle: '001', compte: '60300', rubrique: '240', prevuCentimes }])
  /** Chauffage sans saisonnalité : parts égales, un douzième par mois. */
  const ficheEgale = (): FicheAnalytique => ficheChauffage({ saisonnalite: null })
  /** 250 000 de chauffage engagés au 10/03/2026 : un quart de l'exercice écoulé (parts égales). */
  const mouvements: MouvementBudgetDate[] = [{ date: '2026-02-15', compte: 'TILL.60300.00000.0', cle: '001', rubrique: '240', sens: 'debit', montantCentimes: 250_000 }]

  it('un budget est voté quand l’exercice est « Voté » ou au-delà, avec la résolution qui l’approuve ; jamais en préparation', () => {
    expect(estBudgetVote(exercice(2026, 'Voté'))).toBe(true)
    expect(estBudgetVote(exercice(2026, 'Répart. en cours'))).toBe(true)
    expect(estBudgetVote(exercice(2026, 'Réparti'))).toBe(true)
    // Un budget en préparation ne sert jamais de référence, même si une résolution est déjà notée.
    expect(estBudgetVote(exercice(2026, 'Préparation'))).toBe(false)
    expect(estBudgetVote(exercice(2026, 'Budgété'))).toBe(false)
    expect(estBudgetVote(exercice(2026, 'Non géré'))).toBe(false)
    // Exercice réparti sans que son budget ait jamais été voté (J67, R103) : pas de résolution, pas de budget voté.
    expect(estBudgetVote(exercice(2026, 'Réparti', false))).toBe(false)
  })

  it('une seule définition de « budget voté » : l’alerte de dépense et les appels de provisions lisent la même règle', () => {
    // Exercice repris directement à « Voté », avec la résolution R5 mais sans assemblée rattachée : les provisions de
    // l'art. 14-1 sont appelées, et l'alerte de dépense se calcule sur ce même budget, sans repli ni silence.
    const repris = creerExercice({
      coproprieteId: 'copro-tilleuls',
      nom: '2026',
      ouverture: '2026-01-01',
      cloture: '2026-12-31',
      statut: 'Voté',
      statutIrc: 'Non déclaré',
      agId: null,
      resolutions: resolutions('R5'),
    })
    const cles = [creerCleRepartition({ id: 'cle-001', coproprieteId: 'copro-tilleuls', code: '001', libelle: 'Charges générales', lots: [{ lotId: 'lot-1', tantiemes: 1 }] })]
    const budget = budgetDe(800_000)
    expect(echeancesBudget({ exercice: repris, budget, cles })).toHaveLength(4)
    expect(budgetDeReference({ exercice: repris, budget }, [{ exercice: exercice(2025, 'Réparti'), budget: budgetDe(100_000) }])).toMatchObject({ origine: 'exercice', mention: null })
    expect(controlerBudgetProgressif({ fiche: ficheEgale(), budget, mouvements, exercice: repris, dateArrete: '2026-03-10' })).toMatchObject({ statut: 'alerte', prevuCentimes: 800_000 })
    // Sur toute la grille (statut, résolution, assemblée), les provisions sont refusées « non voté » exactement quand
    // l'alerte tient le budget pour non voté.
    for (const statut of ['Préparation', 'Budgété', 'Voté', 'Répart. en cours', 'Réparti', 'Non géré'] as const)
      for (const resolution of ['R5', null])
        for (const agId of ['ag-2026', null]) {
          const e = { ...repris, statut, agId, resolutions: resolutions(resolution) }
          const cas = `${statut}, résolution ${resolution}, assemblée ${agId}`
          if (estBudgetVote(e)) expect(echeancesBudget({ exercice: e, budget, cles }), cas).toHaveLength(4)
          else expect(() => echeancesBudget({ exercice: e, budget, cles }), cas).toThrow(/non voté/)
          expect(budgetDeReference({ exercice: e, budget })?.origine ?? null, cas).toBe(estBudgetVote(e) ? 'exercice' : null)
        }
  })

  it('garde : ni analytiques.ts ni appels-budget.ts ne portent leur propre liste des statuts d’un budget voté', () => {
    expect(moduleAnalytiques).not.toHaveProperty('estBudgetVote')
    for (const nomModule of ['analytiques', 'appels-budget']) {
      const code = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${nomModule}.ts`), 'utf8')
        .replaceAll(/\/\*[\s\S]*?\*\//g, '')
        .replaceAll(/\/\/.*$/gm, '')
      expect(code, nomModule).toMatch(/estBudgetVote\(/)
      expect(code, nomModule).not.toMatch(/'Voté'|STATUTS_BUDGET_VOTE|STATUTS_APRES_VOTE/)
    }
  })

  it('budget de l’exercice voté : il sert de référence, sans mention', () => {
    const courant = { exercice: exercice(2026, 'Voté'), budget: budgetDe(1_200_000) }
    expect(budgetDeReference(courant, [{ exercice: exercice(2025, 'Réparti'), budget: budgetDe(900_000) }])).toEqual({
      budget: courant.budget,
      exercice: courant.exercice,
      origine: 'exercice',
      mention: null,
    })
  })

  it('exercice non voté : dernier budget voté, avec la mention ; un exercice antérieur non voté est sauté', () => {
    const courant = { exercice: exercice(2026, 'Budgété', false), budget: budgetDe(5_000_000) }
    const b2025 = { exercice: exercice(2025, 'Réparti'), budget: budgetDe(1_000_000) }
    const b2024 = { exercice: exercice(2024, 'Réparti'), budget: budgetDe(900_000) }
    expect(budgetDeReference(courant, [b2024, b2025])).toEqual({
      budget: b2025.budget,
      exercice: b2025.exercice,
      origine: 'dernier_budget_vote',
      mention: 'budget de l’exercice précédent : exercice non voté',
    })
    expect(MENTION_BUDGET_EXERCICE_PRECEDENT).toBe('budget de l’exercice précédent : exercice non voté')
    const jamaisVote2025 = { exercice: exercice(2025, 'Réparti', false), budget: budgetDe(1_000_000) }
    expect(budgetDeReference(courant, [b2024, jamaisVote2025])).toMatchObject({ budget: b2024.budget, origine: 'dernier_budget_vote' })
    // Aucun budget voté, ou seulement des exercices qui ne précèdent pas l'exercice : pas de référence.
    expect(budgetDeReference(courant, [jamaisVote2025])).toBeNull()
    expect(budgetDeReference(courant, [{ exercice: exercice(2027, 'Voté'), budget: budgetDe(1_000_000) }])).toBeNull()
    expect(budgetDeReference(courant)).toBeNull()
  })

  it('alerte de dépense : le budget en préparation n’est pas lu ; le dernier budget voté sert de référence, avec la mention', () => {
    const parametres = {
      fiche: ficheEgale(),
      // Budget en préparation, bien plus large : s'il servait de référence, il n'y aurait pas d'alerte.
      budget: budgetDe(5_000_000),
      mouvements,
      exercice: exercice(2026, 'Préparation', false),
      dateArrete: '2026-03-10',
    }
    const controle = controlerBudgetProgressif({ ...parametres, budgetsAnterieurs: [{ exercice: exercice(2025, 'Réparti'), budget: budgetDe(800_000) }] })
    expect(controle).toMatchObject({
      prevuCentimes: 800_000,
      budgetProgressifCentimes: 200_000,
      realiseCentimes: 250_000,
      depassementPct: 25,
      statut: 'alerte',
      mentionBudget: 'budget de l’exercice précédent : exercice non voté',
    })
    expect(controle.message).toBe('Dépenses de 25 % au-dessus du budget progressif au 10/03/2026 (seuil 10 %). Référence : budget de l’exercice précédent : exercice non voté.')
    expect(alertesBudgetProgressif([ficheEgale()], { ...parametres, budgetsAnterieurs: [{ exercice: exercice(2025, 'Réparti'), budget: budgetDe(800_000) }] })).toHaveLength(1)
  })

  it('aucun budget voté : pas de budget de référence, donc pas d’alerte calculée sur un budget en préparation', () => {
    const parametres = { budget: budgetDe(100_000), mouvements, exercice: exercice(2026, 'Préparation', false), dateArrete: '2026-03-10' }
    expect(controlerBudgetProgressif({ ...parametres, fiche: ficheEgale() })).toEqual({
      analytiqueId: 'an-240',
      ligne: null,
      prevuCentimes: null,
      budgetProgressifCentimes: null,
      realiseCentimes: null,
      depassementPct: null,
      seuilPct: 10,
      statut: 'sans_budget_vote',
      message: 'Budget de l’exercice non voté, et aucun budget voté avant lui : pas de budget de référence (un budget en préparation ne sert jamais de référence).',
    })
    expect(alertesBudgetProgressif([ficheEgale()], parametres)).toEqual([])
  })

  it('budget de l’exercice voté : résultat inchangé, sans mention', () => {
    const controle = controlerBudgetProgressif({ fiche: ficheEgale(), budget: budgetDe(800_000), mouvements, exercice: exercice(2026, 'Voté'), dateArrete: '2026-03-10' })
    expect(controle).not.toHaveProperty('mentionBudget')
    expect(controle.message).toBe('Dépenses de 25 % au-dessus du budget progressif au 10/03/2026 (seuil 10 %).')
  })
})

describe('décisions du 30/11/2026 — en-tête d’analytiques.ts : questions (k), (l) et (m)', () => {
  const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'analytiques.ts'), 'utf8').replaceAll(/\r?\n\s*\*\s*/g, ' ')

  it('F121, F122 et F123 sont des décisions : les trois questions ne sont plus posées', () => {
    expect(source).toMatch(/\(k\) Décision du 30\/11\/2026 \(questions produit, F121\) : règle gardée : la clé du syndicat l'emporte sur celle de la fiche du cabinet ; sans aucune clé, pas de ligne.*une ligne de facture peut remplacer la clé ou le compte de son analytique, avec un motif obligatoire et une trace/)
    expect(source).toMatch(/\(l\) Décision du 30\/11\/2026 \(questions produit, F122\) : aucun seuil d'alerte actif par défaut.*factures comparées en TTC.*le hors taxe ne sert qu'à l'assiette des honoraires de travaux \(J55\)\. Aucun changement de calcul\. 🔵 À part, hors de la décision : .*base d'honoraires de la ligne \(honorairesLigne\).*question \(f\)/)
    expect(source).toMatch(/\(m\) Décision du 30\/11\/2026 \(questions produit, F123\) : tant que le budget de l'exercice n'est pas voté, le dernier budget voté sert de référence, avec la mention.*exercices-budgets\.estBudgetVote.*la même règle que les appels de provisions.*un budget en préparation ne sert jamais de référence/)
    expect(source).not.toMatch(/La clé est-elle portée par la fiche du cabinet ou par le syndicat \?/)
    expect(source).not.toMatch(/comparaison des factures en TTC \(retenu\) ou en HT \?/)
    expect(source).not.toMatch(/Quel budget de référence tant que le budget de l'exercice n'est pas voté \?/)
  })
})

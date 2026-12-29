import { describe, expect, it } from 'vitest'
import {
  adopterOperationTravaux,
  alertesTravauxUrgents,
  compteDeChargeDeLOperation,
  controlerProvisionTravauxUrgents,
  creerOperationTravaux,
  echeancesTravaux,
  emploisFondsTravauxDesTranches,
  estOperationUrgente,
  etatPartFondsTravaux,
  noterConvocationAgTravauxUrgents,
  numeroCompteTravaux,
  plafondProvisionTravauxUrgents,
  retenueGarantie,
  soldeTravauxEnFinDExercice,
  statutsDesTranches,
  TYPES_OPERATION_TRAVAUX,
  virementProvisionsTravauxALaRealisation,
  type SaisieOperationTravaux,
} from '@/lib/administrateur-judiciaire/domain/travaux-operations'
import { enTeteDuModule } from './en-tete-module'

/**
 * Opération de travaux (cartographie Gestéam, tranche 32) : décision d'AG, budget TTC, clé, appels en tranches,
 * financement par le fonds de travaux, retenue de garantie.
 * - Les appels de travaux exigent la décision d'assemblée (date et résolution).
 * - Tranches : pourcentages du montant à appeler (budget − part du fonds de travaux), au centime près.
 * - Part du fonds de travaux : son affectation (une des quatre dépenses de l'art. 14-2-1, I, ou l'autorisation du juge de
 *   l'art. 29-14, 2°) est contrôlée par fonds-travaux.ts (J4) : objet exclu refusé dès la création ; décision
 *   d'assemblée ou autorisation du juge exigée avant d'appeler.
 * - Retenue de garantie : 5 % au plus (loi n° 71-584, art. 1er), libérée un an après la réception sauf opposition.
 */

const saisie = (surcharge: Partial<SaisieOperationTravaux> = {}): SaisieOperationTravaux => ({
  numero: '00042',
  coproprieteId: 'copro-tilleuls',
  libelle: 'Ravalement façade rue',
  cleId: 'cle-001',
  decision: { date: '2026-03-12', resolution: 'Résolution 8' },
  budgetTtcCentimes: 12_000_000,
  financementFondsTravauxCentimes: 2_000_000,
  affectationFonds: { objet: 'travaux_hors_ppt' },
  tranches: [
    { date: '2026-05-01', tauxPct: 30 },
    { date: '2026-08-01', tauxPct: 40 },
    { date: '2026-11-01', tauxPct: 30 },
  ],
  ...surcharge,
})

describe('opération de travaux — création', () => {
  it('crée l’opération votée', () => {
    expect(creerOperationTravaux(saisie()).montantAAppelerCentimes).toBe(10_000_000)
  })

  it('refuse : tranches au-delà de 100 %, fonds supérieur au budget, montant invalide, n° d’opération mal formé', () => {
    expect(() => creerOperationTravaux(saisie({ tranches: [{ date: '2026-05-01', tauxPct: 60 }, { date: '2026-06-01', tauxPct: 50 }] }))).toThrow(/100/)
    expect(() => creerOperationTravaux(saisie({ financementFondsTravauxCentimes: 13_000_000 }))).toThrow(/fonds/i)
    expect(() => creerOperationTravaux(saisie({ budgetTtcCentimes: 0 }))).toThrow(/budget/i)
    expect(() => creerOperationTravaux(saisie({ numero: '42' }))).toThrow(/num[ée]ro/i)
  })
})

describe('appels de travaux en tranches', () => {
  it('une échéance « travaux » par tranche, sur le montant à appeler, au centime près ; crédit du 102 de l’opération (J67, R61)', () => {
    expect(echeancesTravaux(creerOperationTravaux(saisie()))).toEqual([
      { id: '00042-T1', coproprieteId: 'copro-tilleuls', cleId: 'cle-001', exigibilite: '2026-05-01', libelle: 'Ravalement façade rue — appel n° 1 (30 %)', montantCentimes: 3_000_000, nature: 'travaux', compteContrepartie: '10200' },
      { id: '00042-T2', coproprieteId: 'copro-tilleuls', cleId: 'cle-001', exigibilite: '2026-08-01', libelle: 'Ravalement façade rue — appel n° 2 (40 %)', montantCentimes: 4_000_000, nature: 'travaux', compteContrepartie: '10200' },
      { id: '00042-T3', coproprieteId: 'copro-tilleuls', cleId: 'cle-001', exigibilite: '2026-11-01', libelle: 'Ravalement façade rue — appel n° 3 (30 %)', montantCentimes: 3_000_000, nature: 'travaux', compteContrepartie: '10200' },
    ])
  })

  it('quand les tranches font 100 %, la dernière absorbe l’arrondi', () => {
    const op = creerOperationTravaux(saisie({ budgetTtcCentimes: 1_001, financementFondsTravauxCentimes: 0, tranches: [{ date: '2026-05-01', tauxPct: 33.33 }, { date: '2026-06-01', tauxPct: 33.33 }, { date: '2026-07-01', tauxPct: 33.34 }] }))
    const montants = echeancesTravaux(op).map((e) => e.montantCentimes)
    expect(montants.reduce((s, m) => s + m, 0)).toBe(1_001)
  })

  it('refuse d’appeler sans décision d’assemblée', () => {
    expect(() => echeancesTravaux(creerOperationTravaux(saisie({ decision: null })))).toThrow(/assembl/i)
  })
})

describe('part du fonds de travaux — affectation (J4, art. 14-2-1, I et art. 29-14, 2°)', () => {
  it('une part du fonds exige de préciser son affectation ; sans part, rien n’est demandé', () => {
    expect(() => creerOperationTravaux(saisie({ affectationFonds: null }))).toThrow(/affectation/i)
    expect(() => creerOperationTravaux(saisie({ affectationFonds: undefined }))).toThrow(/affectation/i)
    expect(creerOperationTravaux(saisie({ financementFondsTravauxCentimes: 0, affectationFonds: null })).montantAAppelerCentimes).toBe(12_000_000)
  })

  it('un objet exclu du fonds est refusé dès la création, même avec une décision d’assemblée', () => {
    expect(() => creerOperationTravaux(saisie({ affectationFonds: { objet: 'travaux_amelioration' } }))).toThrow(/exclu/i)
    expect(() => creerOperationTravaux(saisie({ affectationFonds: { objet: 'charges_courantes' } }))).toThrow(/charges courantes/i)
  })

  it('une opération pas encore votée peut prévoir le fonds ; l’appel exige la décision qui l’affecte', () => {
    const nonVotee = creerOperationTravaux(saisie({ decision: null }))
    expect(nonVotee.montantAAppelerCentimes).toBe(10_000_000)
    expect(() => echeancesTravaux(nonVotee)).toThrow(/assembl/i)
  })

  it('usage judiciaire du fonds (art. 29-14, 2°) : l’appel exige l’autorisation du juge', () => {
    const sansJuge = creerOperationTravaux(saisie({ affectationFonds: { objet: 'redressement_29_14' } }))
    expect(() => echeancesTravaux(sansJuge)).toThrow(/juge/)
    const avecJuge = creerOperationTravaux(
      saisie({ affectationFonds: { objet: 'redressement_29_14', autorisationJuge: 'Ordonnance du 02/09/2026' } }),
    )
    expect(echeancesTravaux(avecJuge)).toHaveLength(3)
  })

  it('état de la part du fonds, sans erreur : sans part, autorisée, ou ce qui bloque', () => {
    expect(etatPartFondsTravaux(creerOperationTravaux(saisie({ financementFondsTravauxCentimes: 0, affectationFonds: null })))).toBeNull()
    expect(etatPartFondsTravaux(creerOperationTravaux(saisie()))).toEqual({ autorise: true, motif: expect.stringMatching(/affectation admise/) })
    const sansJuge = creerOperationTravaux(saisie({ affectationFonds: { objet: 'redressement_29_14' } }))
    expect(etatPartFondsTravaux(sansJuge)).toEqual({ autorise: false, motif: expect.stringMatching(/juge/) })
    expect(etatPartFondsTravaux({ ...creerOperationTravaux(saisie()), affectationFonds: undefined })).toEqual({
      autorise: false,
      motif: expect.stringMatching(/préciser l'affectation/),
    })
  })

  it('une décision d’affectation distincte peut être rattachée ; à défaut, la résolution des travaux en tient lieu', () => {
    const distincte = creerOperationTravaux(
      saisie({ affectationFonds: { objet: 'travaux_ppt', decisionAg: 'AG du 12/03/2026, résolution 9 (affectation du fonds)' } }),
    )
    expect(echeancesTravaux(distincte)).toHaveLength(3)
    expect(etatPartFondsTravaux(creerOperationTravaux(saisie({ affectationFonds: { objet: 'travaux_ppt' } })))?.autorise).toBe(true)
  })

  it('un objet inconnu est refusé', () => {
    // @ts-expect-error — objet hors AFFECTATION_FONDS_TRAVAUX
    expect(() => creerOperationTravaux(saisie({ affectationFonds: { objet: 'travaux_votes_ag' } }))).toThrow(/objet/i)
  })
})

describe('décision du 30/11/2026 (questions produit, F68) — type d’opération « travaux urgents » : constat d’urgence, appel au tiers du devis, compte 672', () => {
  const CONSTAT = { constateLe: '2026-11-02', motif: 'Risque de chute de maçonnerie sur la voie publique', collaborateurId: 'collab-1' }
  const urgente = (surcharge: Partial<SaisieOperationTravaux> = {}): SaisieOperationTravaux =>
    saisie({
      numero: '00050',
      libelle: 'Étaiement du porche',
      typeOperation: 'urgente',
      urgence: { constat: CONSTAT },
      decision: null,
      budgetTtcCentimes: 3_000_000,
      financementFondsTravauxCentimes: 0,
      affectationFonds: null,
      tranches: [
        { date: '2026-11-10', tauxPct: 30 },
        { date: '2027-01-10', tauxPct: 70 },
      ],
      ...surcharge,
    })
  const DECISION_AG = { date: '2026-12-01', resolution: 'Résolution 2', majorite: 'art24' as const }

  it('se crée sans décision d’assemblée, avec le constat d’urgence (J16, J46) : daté, motivé, attribué', () => {
    expect([...TYPES_OPERATION_TRAVAUX]).toEqual(['decidee', 'urgente'])
    const op = creerOperationTravaux(urgente())
    expect(op).toMatchObject({ typeOperation: 'urgente', decision: null, statut: 'Projet', montantAAppelerCentimes: 3_000_000 })
    expect(op.urgence).toEqual({ constat: CONSTAT, convocationAgLe: null })
    expect(estOperationUrgente(op)).toBe(true)
    expect(estOperationUrgente(creerOperationTravaux(saisie()))).toBe(false)
    // Le constat tient lieu de la décision pour créer l'opération, pas pour l'adopter : aucun statut décidé sans décision.
    expect(() => creerOperationTravaux(urgente({ statut: 'Adopté' }))).toThrow(/sans décision/)
    expect(() => creerOperationTravaux(urgente({ statut: 'Commandé', changementStatut: { le: '2026-11-03', motif: 'Commande' } }))).toThrow(/sans décision/)
  })

  it('refus : sans constat, constat incomplet, constat sur une opération décidée, type inconnu, étude', () => {
    expect(() => creerOperationTravaux(urgente({ urgence: null }))).toThrow(/Opération 00050 de travaux urgents : constat d'urgence attendu \(daté, motivé, attribué : J16, J46\)/)
    expect(() => creerOperationTravaux(urgente({ urgence: { constat: { ...CONSTAT, constateLe: '02/11/2026' } } }))).toThrow(/constat d'urgence : date invalide/)
    expect(() => creerOperationTravaux(urgente({ urgence: { constat: { ...CONSTAT, motif: '  ' } } }))).toThrow(/constat d'urgence : motif obligatoire/)
    expect(() => creerOperationTravaux(urgente({ urgence: { constat: { ...CONSTAT, collaborateurId: '' } } }))).toThrow(/constat d'urgence : identifiant du collaborateur/)
    expect(() => creerOperationTravaux(saisie({ urgence: { constat: CONSTAT } }))).toThrow(/constat d'urgence sans objet pour une opération décidée/)
    // @ts-expect-error — type hors liste
    expect(() => creerOperationTravaux(urgente({ typeOperation: 'express' }))).toThrow(/type d'opération inconnu « express »/)
    expect(() => creerOperationTravaux(urgente({ etude: true }))).toThrow(/une opération de travaux urgents n'est pas une étude/)
  })

  it('ses charges vont au compte 672 « Travaux urgents », à la place du 671', () => {
    const op = creerOperationTravaux(urgente())
    expect(op.serieComptes.map((c) => [c.role, c.planCode, c.auxiliaire, c.intitule])).toEqual([
      ['provisionsTravauxDecides', '10200', '00050', 'Provisions pour travaux décidés'],
      ['soldeEnAttente', '12000', '00050', 'Solde en attente sur travaux et opérations exceptionnelles'],
      ['travauxUrgents', '67200', '00050', 'Travaux urgents'],
      ['provisionsSurTravaux', '70200', '00050', "Provisions sur travaux du I de l'article 14-2 et opérations exceptionnelles"],
      ['subventions', '71147', '00050', 'Subventions'],
    ])
    expect(compteDeChargeDeLOperation(op)).toMatchObject({ role: 'travauxUrgents', planCode: '67200' })
    expect(numeroCompteTravaux(op, 'travauxUrgents', 'TILL')).toBe('TILL.67200.00050.0')
    // Une opération décidée garde le 671.
    expect(compteDeChargeDeLOperation(creerOperationTravaux(saisie()))).toMatchObject({ role: 'travauxDecides', planCode: '67100' })
  })

  it('plafond de la provision : le tiers du devis, au centime inférieur ; tiers exact admis, un centime au-delà refusé', () => {
    expect(plafondProvisionTravauxUrgents(3_000_000)).toBe(1_000_000)
    expect(plafondProvisionTravauxUrgents(100)).toBe(33)
    expect(plafondProvisionTravauxUrgents(2)).toBe(0)
    const op = creerOperationTravaux(urgente())
    expect(controlerProvisionTravauxUrgents(op, 1_000_000)).toEqual({ autorise: true, plafondCentimes: 1_000_000, motif: null, fondement: 'D. 1967 art. 37' })
    const auDela = controlerProvisionTravauxUrgents(op, 1_000_001)
    expect(auDela).toMatchObject({ autorise: false, plafondCentimes: 1_000_000, fondement: 'D. 1967 art. 37' })
    expect(auDela.motif).toMatch(
      /^Opération 00050 de travaux urgents : provision de 10\s000,01\s€ au-delà du tiers du devis estimatif \(10\s000,00\s€ sur 30\s000,00\s€\) : sans délibération de l'assemblée, la provision ne peut excéder ce tiers ; toute autre provision exige une décision de l'assemblée, ou de l'administrateur provisoire qui en a les pouvoirs, inscrite au registre\.$/,
    )
    expect(() => controlerProvisionTravauxUrgents(op, 0)).toThrow(/centimes entiers strictement positifs/)
    // Opération décidée, ou opération urgente déjà décidée : aucun plafond.
    expect(controlerProvisionTravauxUrgents(creerOperationTravaux(saisie()), 9_000_000)).toMatchObject({ autorise: true, plafondCentimes: null })
    expect(controlerProvisionTravauxUrgents(creerOperationTravaux(urgente({ decision: DECISION_AG })), 2_000_000)).toMatchObject({ autorise: true, plafondCentimes: null })
  })

  it('premier appel plafonné au tiers du devis, bloquant au-delà, dès la création', () => {
    const tranche = (tauxPct: number) => [{ date: '2026-11-10', tauxPct }]
    // Le tiers exact : 1 000 000 centimes sur un devis de 3 000 000.
    expect(echeancesTravaux(creerOperationTravaux(urgente({ tranches: tranche(100 / 3) })))[0].montantCentimes).toBe(1_000_000)
    expect(() => creerOperationTravaux(urgente({ tranches: tranche(33.33336667) }))).toThrow(/provision de 10\s000,01\s€ au-delà du tiers du devis estimatif/)
    expect(() => creerOperationTravaux(urgente({ tranches: tranche(34) }))).toThrow(/au-delà du tiers du devis estimatif/)
    // Plusieurs clés : le plafond porte sur le total de la première tranche.
    const deuxCles = urgente({
      cles: [
        { cleId: 'cle-001', budgetTtcCentimes: 2_000_000 },
        { cleId: 'cle-bat-B', budgetTtcCentimes: 1_000_000 },
      ],
      tranches: tranche(34),
    })
    expect(() => creerOperationTravaux(deuxCles)).toThrow(/au-delà du tiers du devis estimatif/)
    expect(echeancesTravaux(creerOperationTravaux({ ...deuxCles, tranches: tranche(30) })).map((e) => [e.id, e.montantCentimes])).toEqual([
      ['00050-T1-C1', 600_000],
      ['00050-T1-C2', 300_000],
    ])
  })

  it('sans décision, seul le premier appel se fait : les suivants attendent la décision de l’assemblée', () => {
    const op = creerOperationTravaux(urgente())
    expect(echeancesTravaux(op)).toEqual([
      { id: '00050-T1', coproprieteId: 'copro-tilleuls', cleId: 'cle-001', exigibilite: '2026-11-10', libelle: 'Étaiement du porche — appel n° 1 (30 %)', montantCentimes: 900_000, nature: 'travaux', compteContrepartie: '10200' },
    ])
    // Les tranches restent toutes au tableau, « Prévu » ; seule la première est appelable.
    expect(statutsDesTranches(op, []).map((s) => [s.rang, s.statut, s.montantCentimes])).toEqual([
      [1, 'Prévu', 900_000],
      [2, 'Prévu', 2_100_000],
    ])
    // Décision de l'assemblée enregistrée : opération adoptée, tous les appels, sans plafond.
    const decidee = adopterOperationTravaux(op, DECISION_AG)
    expect(decidee).toMatchObject({ statut: 'Adopté', typeOperation: 'urgente' })
    expect(echeancesTravaux(decidee).map((e) => [e.id, e.montantCentimes])).toEqual([
      ['00050-T1', 900_000],
      ['00050-T2', 2_100_000],
    ])
    expect(echeancesTravaux(creerOperationTravaux(urgente({ decision: DECISION_AG, tranches: [{ date: '2026-12-10', tauxPct: 50 }] })))[0].montantCentimes).toBe(1_500_000)
    // Une opération décidée sans décision reste refusée, comme avant.
    expect(() => echeancesTravaux(creerOperationTravaux(saisie({ decision: null })))).toThrow(/pas d'appel de travaux sans décision/)
  })

  it('alerte « AG à convoquer immédiatement » : ouverte jusqu’à la convocation', () => {
    const op = creerOperationTravaux(urgente())
    for (const contexte of [{}, { pouvoirsAgDuMandat: null }, { pouvoirsAgDuMandat: 'aucun' as const }])
      expect(alertesTravauxUrgents(op, contexte)).toEqual([
        {
          code: 'ag_a_convoquer',
          message:
            "Opération 00050 de travaux urgents (constat d'urgence du 02/11/2026) : AG à convoquer immédiatement ; les copropriétaires sont à informer des travaux ; hors la provision du tiers du devis, aucune autre provision sans décision de l'assemblée.",
          fondement: 'L. 1965 art. 18, I ; D. 1967 art. 37',
          aConfirmer: false,
        },
      ])
    // Levée à la convocation.
    const convoquee = noterConvocationAgTravauxUrgents(op, '2026-11-04')
    expect(convoquee.urgence).toEqual({ constat: CONSTAT, convocationAgLe: '2026-11-04' })
    expect(alertesTravauxUrgents(convoquee)).toEqual([])
    expect(op.urgence?.convocationAgLe).toBeNull()
    // Levée aussi quand la décision est enregistrée.
    expect(alertesTravauxUrgents(adopterOperationTravaux(op, DECISION_AG))).toEqual([])
    // Convocation le jour du constat admise ; avant lui, date invalide, ou sur une opération décidée : refusée.
    expect(noterConvocationAgTravauxUrgents(op, '2026-11-02').urgence?.convocationAgLe).toBe('2026-11-02')
    expect(() => noterConvocationAgTravauxUrgents(op, '2026-11-01')).toThrow(/convocation de l'assemblée au 01\/11\/2026, avant le constat d'urgence du 02\/11\/2026/)
    expect(() => noterConvocationAgTravauxUrgents(op, '04/11/2026')).toThrow(/date invalide/)
    expect(() => noterConvocationAgTravauxUrgents(creerOperationTravaux(saisie()), '2026-11-04')).toThrow(/n'est pas une opération de travaux urgents/)
    // Une opération décidée n'a aucune alerte de ce type.
    expect(alertesTravauxUrgents(creerOperationTravaux(saisie()))).toEqual([])
  })

  it('administrateur qui a les pouvoirs de l’assemblée : l’alerte demande sa décision au registre, après avis du conseil syndical', () => {
    const op = creerOperationTravaux(urgente())
    expect(alertesTravauxUrgents(op, { pouvoirsAgDuMandat: 'tous' })).toEqual([
      {
        code: 'decision_au_registre',
        message:
          "Opération 00050 de travaux urgents (constat d'urgence du 02/11/2026) : l'ordonnance confie à l'administrateur provisoire les pouvoirs de l'assemblée ; pour toute provision au-delà du tiers du devis, sa décision est à inscrire au registre des décisions, après avis du conseil syndical.",
        fondement: 'L. 1965 art. 29-1, I, al. 2 ; D. 1967 art. 37, 62-7 et 62-8',
        aConfirmer: true,
      },
    ])
    // La convocation d'une assemblée ne lève pas cette alerte ; la décision au registre la lève.
    expect(alertesTravauxUrgents(noterConvocationAgTravauxUrgents(op, '2026-11-04'), { pouvoirsAgDuMandat: 'tous' })).toHaveLength(1)
    const decisionAp = { date: '2026-11-05', resolution: 'Décision n° 14', origine: 'administrateur' as const, pouvoirsAgConfies: 'tous' as const }
    expect(alertesTravauxUrgents(adopterOperationTravaux(op, decisionAp, { pouvoirsAgDuMandat: 'tous' }), { pouvoirsAgDuMandat: 'tous' })).toEqual([])
    // Une partie seulement des pouvoirs : l'assemblée reste à convoquer, à vérifier dans l'ordonnance.
    const [partie] = alertesTravauxUrgents(op, { pouvoirsAgDuMandat: 'partie' })
    expect(partie).toMatchObject({ code: 'ag_a_convoquer', aConfirmer: true })
    expect(partie.message).toMatch(/AG à convoquer immédiatement .* ; l'ordonnance ne confie à l'administrateur provisoire qu'une partie des pouvoirs de l'assemblée : vérifier si elle lui confie cette décision\.$/)
  })

  it('le fonds de travaux ne finance ces travaux que sur une décision d’affectation, ou sur une ordonnance de l’art. 29-14, 2°', () => {
    const avecFonds = (affectationFonds: SaisieOperationTravaux['affectationFonds']) =>
      creerOperationTravaux(urgente({ financementFondsTravauxCentimes: 600_000, affectationFonds }))
    // Sans décision d'affectation : l'opération se crée, mais rien ne s'appelle ni ne s'emploie sur le fonds.
    const sans = avecFonds({ objet: 'travaux_urgents' })
    expect(sans.montantAAppelerCentimes).toBe(2_400_000)
    expect(etatPartFondsTravaux(sans)).toEqual({ autorise: false, motif: expect.stringMatching(/Le syndic décide seul des travaux urgents, pas de l’usage du fonds/) })
    expect(() => echeancesTravaux(sans)).toThrow(/rattacher la décision d'assemblée qui affecte le fonds/)
    expect(() => creerOperationTravaux(urgente({ financementFondsTravauxCentimes: 600_000, affectationFonds: null }))).toThrow(/affectation/i)
    // Décision d'affectation distincte, ou ordonnance du juge : admis ; le plafond du tiers porte toujours sur le devis.
    const affectee = avecFonds({ objet: 'travaux_urgents', decisionAg: 'AG du 20/10/2026, résolution 6 (affectation du fonds)' })
    expect(etatPartFondsTravaux(affectee)?.autorise).toBe(true)
    expect(echeancesTravaux(affectee).map((e) => e.montantCentimes)).toEqual([720_000])
    expect(emploisFondsTravauxDesTranches(affectee).map((e) => [e.echeanceId, e.plafondCentimes])).toEqual([['00050-T1', 180_000]])
    const ordonnance = avecFonds({ objet: 'redressement_29_14', autorisationJuge: 'Ordonnance du 03/11/2026' })
    expect(etatPartFondsTravaux(ordonnance)?.autorise).toBe(true)
    expect(echeancesTravaux(ordonnance)).toHaveLength(1)
  })

  it('provisions et solde de l’opération urgente : suivis depuis le constat d’urgence, sans attendre la décision', () => {
    const op = creerOperationTravaux(urgente())
    const virement = virementProvisionsTravauxALaRealisation(op, { id: 't-v', date: '2026-11-20', segmentSyndicat: 'TILL', chargeCentimes: 500_000, solde102Centimes: 900_000 })
    expect(virement.traitement?.mouvements.map((m) => [m.compte, m.sens, m.montantCentimes])).toEqual([
      ['TILL.10200.00050.0', 'debit', 500_000],
      ['TILL.70200.00050.0', 'credit', 500_000],
    ])
    expect(() => virementProvisionsTravauxALaRealisation(op, { id: 't-v', date: '2026-11-01', segmentSyndicat: 'TILL', chargeCentimes: 1, solde102Centimes: 1 })).toThrow(
      /avant le constat d'urgence du 02\/11\/2026/,
    )
    const solde = soldeTravauxEnFinDExercice(op, { id: 't-s', date: '2026-12-31', segmentSyndicat: 'TILL', soldeChargesCentimes: 500_000, soldesProduitsCentimes: { provisionsSurTravaux: 500_000 } })
    expect(solde.mouvements.map((m) => [m.compte, m.sens, m.montantCentimes])).toEqual([
      ['TILL.67200.00050.0', 'credit', 500_000],
      ['TILL.70200.00050.0', 'debit', 500_000],
    ])
    // Une opération décidée sans décision reste refusée.
    expect(() =>
      virementProvisionsTravauxALaRealisation(creerOperationTravaux(saisie({ decision: null, financementFondsTravauxCentimes: 0, affectationFonds: null })), {
        id: 't-v',
        date: '2026-11-20',
        segmentSyndicat: 'TILL',
        chargeCentimes: 1,
        solde102Centimes: 1,
      }),
    ).toThrow(/sans décision/)
  })

  it('en-tête : la question devient la décision ; textes relus le 02/12/2026', () => {
    const { texte } = enTeteDuModule('travaux-operations')
    const nonEtabli = texte.slice(texte.indexOf('🔴 Non établi'))
    expect(nonEtabli).not.toContain("forment-ils une filière distincte de l'opération décidée ? »")
    expect(nonEtabli).toContain('Décision du 30/11/2026 (questions produit, F68) : un type d\'opération « travaux urgents » dans ce module')
    const bloc = texte.slice(texte.indexOf('Décisions du 30/11/2026'), texte.indexOf('Règles :'))
    expect(bloc).toContain('Son premier appel est plafonné au tiers du devis (bloquant au-delà) et ses charges vont au compte 672 « Travaux urgents »')
    expect(bloc).toContain('« AG à convoquer immédiatement »')
    expect(bloc).toContain('relus sur Légifrance le 02/12/2026')
    expect(bloc).toContain('« le versement d\'une provision qui ne peut excéder le tiers du montant du devis estimatif des travaux »')
    expect(bloc).toContain('D. 1967 art. 37 (en vigueur depuis le 25/12/2025, décret n° 2025-1292 du 22 décembre 2025, art. 11)')
    expect(bloc).toContain('672 « Travaux urgents »')
  })
})

describe('retenue de garantie', () => {
  it('5 % au plus du TTC, libérée un an après la réception', () => {
    expect(retenueGarantie({ montantTtcCentimes: 1_000_000, tauxPct: 5, dateReception: '2026-11-15' })).toEqual({
      retenueCentimes: 50_000,
      netAPayerCentimes: 950_000,
      liberationLe: '2027-11-15',
    })
  })

  it('refuse un taux supérieur à 5 % ; sans réception, pas de date de libération', () => {
    expect(() => retenueGarantie({ montantTtcCentimes: 1_000_000, tauxPct: 6, dateReception: null })).toThrow(/5 %/)
    expect(retenueGarantie({ montantTtcCentimes: 1_000_000, tauxPct: 5, dateReception: null }).liberationLe).toBeNull()
  })
})

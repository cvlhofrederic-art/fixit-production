import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { controlerSouscriptionAssuranceImpayes } from '@/lib/administrateur-judiciaire/domain/contentieux-assurance-impayes'
import {
  DUREE_MAX_SUSPENSION_SURENDETTEMENT_MOIS,
  GARANTIE_ENCHERE_MINIMUM_CENTIMES,
  SAISIES_EXECUTION,
  SANS_VOIES_EXECUTION,
  controlerAutorisationActionEnJustice,
  controlerAutorisationSaisieVente,
  controlerDatesVoiesExecution,
  controlerExecutionSousEcheancierDuJuge,
  controlerExecutionSousSurendettement,
  controlerHypothequeSousSurendettement,
  controlerMontantsVenteLot,
  creerDecisionContentieux,
  creerVoiesExecution,
  designationSaisie,
  engagerSaisieImmobiliere,
  executionEngagee,
  exigerAutorisationVente,
  garantieEnchereCentimes,
  garantieEnchereDeLaVente,
  miseAPrixDeLaVente,
  postesHorsInscriptionHypotheque,
  saisieVenteEngagee,
  suspensionSurendettement,
  type AssembleeLiee,
  type ContexteAutorisationVente,
  type SaisieVoiesExecution,
  type SourceDecisionContentieux,
  type VoiesExecutionContentieux,
} from '@/lib/administrateur-judiciaire/domain/contentieux-voies-execution'
import {
  creerDossierContentieux,
  phaseSuggeree,
  type SaisieContentieux,
} from '@/lib/administrateur-judiciaire/domain/contentieux'
import { creerResolution, type Resolution } from '@/lib/administrateur-judiciaire/domain/resolutions-ag'

/**
 * Point 56 du bilan Gestéam — voies d'exécution, hypothèque, mise à prix et rattachement Assemblée + Résolution (tranche 42,
 * onglet Règlements).
 * - Seule la saisie en vue de la vente d'un lot exige une autorisation d'AG (D. 1967 art. 55, al. 3) ; le projet de
 *   résolution porte la mise à prix et les sommes estimées définitivement perdues (art. 11, I, 11°).
 * - Refus structurel à la création du dossier ; contrôle de fond avec la résolution, l'assemblée et le régime du mandat.
 */

const AUJOURDHUI = '2026-10-30'

const saisie = (surcharge: Partial<SaisieContentieux> = {}): SaisieContentieux => ({
  coproprieteId: 'copro-1',
  type: 'Recouvrement de charges/loyer',
  phase: 'Procédure Judiciaire',
  dateOuverture: '2026-01-15',
  dateCloture: null,
  objet: 'Charges impayées 2025',
  montantDemandeCentimes: 482_000,
  intervenants: {
    huissier: { nom: null, reference: null, transmisLe: null },
    avocat: { nom: null, reference: null, transmisLe: null },
    expert: { nom: null, reference: null, transmisLe: null },
  },
  jalons: {},
  ...surcharge,
})

const voies = (surcharge: SaisieVoiesExecution = {}): VoiesExecutionContentieux => creerVoiesExecution(surcharge)

const VENTE = { miseAPrixCentimes: 5_000_000, sommesEstimeesPerduesCentimes: 120_000 }
const DECISION_AG: SourceDecisionContentieux = { origine: 'assemblee', agId: 'ag-1', resolutionId: 'res-7' }
const DECISION_AP: SourceDecisionContentieux = { origine: 'administrateur', reference: 'Registre n° 12', date: '2026-04-20' }

const resolution = (surcharge: Partial<Resolution> = {}): Resolution => ({
  ...creerResolution({
    id: 'res-7',
    agId: 'ag-1',
    numero: 7,
    intitule: 'Autorisation de poursuivre la saisie immobilière du lot 12',
    majorite: 'art25',
  }),
  etat: 'adoptee',
  ...surcharge,
})

const assemblee = (surcharge: Partial<AssembleeLiee> = {}): AssembleeLiee => ({
  id: 'ag-1',
  coproprieteId: 'copro-1',
  date: '2026-04-10',
  ...surcharge,
})

/** Dossier dont la saisie immobilière est cochée (engagée ou non) et liée à `decision`. */
const dossierVente = (
  saisieImmobiliere: SaisieVoiesExecution['saisieImmobiliere'] = { engageeLe: '2026-05-04' },
  decision: SourceDecisionContentieux | null = DECISION_AG,
  venteLot: SaisieVoiesExecution['venteLot'] = VENTE,
) => ({ coproprieteId: 'copro-1', decision, voiesExecution: voies({ saisieImmobiliere, venteLot }) })

const CONTEXTE_AG: ContexteAutorisationVente = { resolution: resolution(), assemblee: assemblee() }

describe('voies d’exécution — référentiel des saisies (tranche 42)', () => {
  it('reprend les quatre cases de saisie de la fiche Gestéam, dans l’ordre de la fiche', () => {
    expect(SAISIES_EXECUTION.map((s) => s.libelle)).toEqual([
      'Saisie mobilière',
      'Saisie attribution',
      'Saisie arrêt salaire',
      'Saisie arrêt loyer',
    ])
  })

  it('donne la désignation du code pour les libellés anciens de Gestéam (saisie des rémunérations, saisie-attribution)', () => {
    const parCle = Object.fromEntries(SAISIES_EXECUTION.map((s) => [s.cle, s]))
    expect(parCle.arretSalaire.designationCode).toBe('Saisie des rémunérations')
    expect(parCle.arretSalaire.fondement).toBe('CPCE art. L. 212-1 et suivants')
    expect(parCle.attribution.fondement).toBe('CPCE art. L. 211-1')
    expect(parCle.arretLoyer.fondement).toMatch(/CPCE art\. L\. 211-1/)
    expect(parCle.mobiliere.fondement).toBeNull()
  })

  it('sans voie d’exécution : rien de coché, rien de daté, objet gelé', () => {
    expect(SANS_VOIES_EXECUTION).toEqual({
      saisieImmobiliere: null,
      saisies: [],
      caseEcheancier: false,
      expulsionLe: null,
      hypotheque: null,
      venteLot: null,
    })
    expect(Object.isFrozen(SANS_VOIES_EXECUTION)).toBe(true)
    expect(Object.isFrozen(SANS_VOIES_EXECUTION.saisies)).toBe(true)
  })
})

/**
 * Décision du 30/11/2026 (questions produit, F50) : libellés de Gestéam à l'écran, avec la désignation du code à côté,
 * comme aujourd'hui ; dans les courriers et les actes produits par VitFix, la désignation du code.
 */
describe('F50 — libellé d’une saisie : Gestéam à l’écran, désignation du code dans les courriers et les actes', () => {
  it('SAISIES_EXECUTION est inchangé : libellé Gestéam, désignation du code et fondement de chaque case', () => {
    expect(SAISIES_EXECUTION).toEqual([
      { cle: 'mobiliere', libelle: 'Saisie mobilière', designationCode: 'Saisie-vente', fondement: null },
      { cle: 'attribution', libelle: 'Saisie attribution', designationCode: 'Saisie-attribution', fondement: 'CPCE art. L. 211-1' },
      { cle: 'arretSalaire', libelle: 'Saisie arrêt salaire', designationCode: 'Saisie des rémunérations', fondement: 'CPCE art. L. 212-1 et suivants' },
      {
        cle: 'arretLoyer',
        libelle: 'Saisie arrêt loyer',
        designationCode: 'Saisie-attribution des loyers dus au copropriétaire',
        fondement: 'CPCE art. L. 211-1 ; L. 1965 art. 19, al. 5 et 19-2, al. 4',
      },
    ])
  })

  it('à l’écran : le libellé de Gestéam', () => {
    expect(SAISIES_EXECUTION.map((s) => designationSaisie(s.cle, 'ecran'))).toEqual([
      'Saisie mobilière',
      'Saisie attribution',
      'Saisie arrêt salaire',
      'Saisie arrêt loyer',
    ])
  })

  it('dans un courrier ou un acte : la désignation du code, jamais « saisie arrêt »', () => {
    const designations = SAISIES_EXECUTION.map((s) => designationSaisie(s.cle, 'courrier_ou_acte'))
    expect(designations).toEqual([
      'Saisie-vente',
      'Saisie-attribution',
      'Saisie des rémunérations',
      'Saisie-attribution des loyers dus au copropriétaire',
    ])
    for (const designation of designations) expect(designation).not.toMatch(/arr[êe]t/i)
  })

  it('refuse une saisie ou un usage inconnus', () => {
    expect(() => designationSaisie('conservatoire' as never, 'ecran')).toThrow(/Saisie inconnue/)
    expect(() => designationSaisie('attribution', 'affiche' as never)).toThrow(/Usage inconnu/)
  })

  it('aucun acte ni gabarit de courrier ne nomme une saisie par son libellé Gestéam', () => {
    const dossierActes = join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'actes')
    const fichiers = [...readdirSync(dossierActes).map((nom) => join(dossierActes, nom)), join(dossierActes, '..', 'gabarits-courrier.ts')]
    expect(fichiers.length).toBeGreaterThan(3)
    for (const fichier of fichiers) {
      const texte = readFileSync(fichier, 'utf8')
      for (const { libelle } of SAISIES_EXECUTION) expect(texte, `${fichier} : « ${libelle} »`).not.toContain(libelle)
      expect(texte, fichier).not.toMatch(/saisie[- ]arr[êe]t/i)
    }
  })
})

describe('voies d’exécution — création et normalisation', () => {
  it('une saisie vide donne SANS_VOIES_EXECUTION', () => {
    expect(creerVoiesExecution({})).toEqual(SANS_VOIES_EXECUTION)
  })

  it('range les saisies cochées dans l’ordre du référentiel, sans doublon', () => {
    expect(voies({ saisies: ['arretLoyer', 'mobiliere', 'arretLoyer'] }).saisies).toEqual(['mobiliere', 'arretLoyer'])
  })

  it('refuse une saisie inconnue', () => {
    expect(() => voies({ saisies: ['saisieVente'] })).toThrow(/Saisie inconnue : « saisieVente »/)
  })

  it('complète la saisie immobilière cochée : dates absentes → null', () => {
    expect(voies({ saisieImmobiliere: { engageeLe: '2026-05-04' } }).saisieImmobiliere).toEqual({
      engageeLe: '2026-05-04',
      audienceLe: null,
      adjudicationLe: null,
    })
    expect(voies({ saisieImmobiliere: {} }).saisieImmobiliere).toEqual({ engageeLe: null, audienceLe: null, adjudicationLe: null })
  })

  it('refuse une date non ISO, quel que soit le bloc', () => {
    expect(() => voies({ saisieImmobiliere: { engageeLe: '2026-02-30' } })).toThrow(/Engagée le/)
    expect(() => voies({ saisieImmobiliere: { adjudicationLe: '04/05/2026' } })).toThrow(/Adjudication/)
    expect(() => voies({ expulsionLe: '2026-13-01' })).toThrow(/Expulsion/)
    expect(() => voies({ hypotheque: { inscriteLe: 'hier' } })).toThrow(/Hypothèque/)
  })

  it('refuse un montant qui n’est pas un entier de centimes positif ou nul ; admet zéro (décision du 30/11/2026, F48)', () => {
    expect(() => voies({ hypotheque: { montantCentimes: -1 } })).toThrow(/centimes entiers/)
    expect(() => voies({ venteLot: { miseAPrixCentimes: 12.5 } })).toThrow(/Mise à prix/)
    expect(() => voies({ venteLot: { sommesEstimeesPerduesCentimes: Number.NaN } })).toThrow(/Sommes estimées/)
    expect(voies({ venteLot: { miseAPrixCentimes: 0, sommesEstimeesPerduesCentimes: 0 } }).venteLot).toEqual({
      miseAPrixCentimes: 0,
      sommesEstimeesPerduesCentimes: 0,
    })
  })

  it('complète l’hypothèque et la vente du lot : champs absents → null', () => {
    const v = voies({ hypotheque: { inscriteLe: '2026-03-01' }, venteLot: { miseAPrixCentimes: 5_000_000 } })
    expect(v.hypotheque).toEqual({ inscriteLe: '2026-03-01', montantCentimes: null })
    expect(v.venteLot).toEqual({ miseAPrixCentimes: 5_000_000, sommesEstimeesPerduesCentimes: null })
  })

  it('J33 : la case « Échéancier » (délais de grâce du juge) n’est pas une mesure d’exécution ; refuse une valeur qui n’est pas oui ou non', () => {
    const v = voies({ caseEcheancier: true })
    expect(v.caseEcheancier).toBe(true)
    expect(executionEngagee(v)).toBe(false)
    expect(() => creerVoiesExecution({ caseEcheancier: 'oui' as unknown as boolean })).toThrow(/Échéancier/)
  })

  it('J35 (confirmée le 06/11/2026) : la mise à prix se saisit sans que la case Saisie immobilière soit cochée, sans refus ni anomalie', () => {
    const v = voies({ venteLot: { miseAPrixCentimes: 5_000_000 } })
    expect(v.saisieImmobiliere).toBeNull()
    expect(v.venteLot).toEqual({ miseAPrixCentimes: 5_000_000, sommesEstimeesPerduesCentimes: null })
    const dossier = creerDossierContentieux(saisie({ voiesExecution: v }))
    expect(dossier.voiesExecution?.venteLot?.miseAPrixCentimes).toBe(5_000_000)
    expect(controlerAutorisationSaisieVente(dossier).cause).toBe('non_requise')
    expect(controlerDatesVoiesExecution(dossier, AUJOURDHUI)).toEqual([])
  })

  it('décision liée : identifiants rognés ; chaîne vide ou origine inconnue refusées', () => {
    expect(creerDecisionContentieux({ origine: 'assemblee', agId: ' ag-1 ', resolutionId: ' res-7' })).toEqual(DECISION_AG)
    expect(creerDecisionContentieux({ origine: 'administrateur', reference: ' Registre n° 12 ', date: '2026-04-20' })).toEqual(
      DECISION_AP,
    )
    expect(() => creerDecisionContentieux({ origine: 'assemblee', agId: 'ag-1', resolutionId: '  ' })).toThrow(/résolution/)
    expect(() => creerDecisionContentieux({ origine: 'administrateur', reference: '', date: '2026-04-20' })).toThrow(/registre/)
    expect(() =>
      creerDecisionContentieux({ origine: 'juge', reference: 'x' } as unknown as SourceDecisionContentieux),
    ).toThrow(/Origine de la décision inconnue/)
  })

  it('décision de l’administrateur provisoire : date ISO exigée (portée à sa date au registre, D. 1967 art. 62-8)', () => {
    expect(() => creerDecisionContentieux({ origine: 'administrateur', reference: 'Registre n° 12', date: '20/04/2026' })).toThrow(
      /date de la décision.*AAAA-MM-JJ/,
    )
    expect(() =>
      creerDecisionContentieux({ origine: 'administrateur', reference: 'Registre n° 12' } as unknown as SourceDecisionContentieux),
    ).toThrow(/date de la décision/)
  })
})

describe('voies d’exécution — dossier : champs facultatifs, absents quand rien n’est saisi', () => {
  it('sans saisie : ni voies d’exécution, ni décision, ni mandat, ni compte', () => {
    const dossier = creerDossierContentieux(saisie())
    for (const champ of ['voiesExecution', 'decision', 'mandatId', 'compteId']) expect(champ in dossier).toBe(false)
  })

  it('null vaut absence pour la décision, le mandat et le compte', () => {
    const dossier = creerDossierContentieux(saisie({ decision: null, mandatId: null, compteId: null }))
    for (const champ of ['decision', 'mandatId', 'compteId']) expect(champ in dossier).toBe(false)
  })

  it('normalise les voies d’exécution, la décision, le mandat et le compte débiteur (D2)', () => {
    const dossier = creerDossierContentieux(
      saisie({
        mandatId: ' mandat-1 ',
        compteId: ' 450-12 ',
        decision: { origine: 'assemblee', agId: ' ag-1', resolutionId: 'res-7 ' },
        voiesExecution: { ...SANS_VOIES_EXECUTION, saisies: ['arretLoyer', 'attribution'] },
      }),
    )
    expect(dossier.mandatId).toBe('mandat-1')
    expect(dossier.compteId).toBe('450-12')
    expect(dossier.decision).toEqual(DECISION_AG)
    expect(dossier.voiesExecution?.saisies).toEqual(['attribution', 'arretLoyer'])
  })

  it('refuse un mandat ou un compte vide', () => {
    expect(() => creerDossierContentieux(saisie({ mandatId: '  ' }))).toThrow(/Mandat/)
    expect(() => creerDossierContentieux(saisie({ compteId: '' }))).toThrow(/Compte/)
  })

  it('refuse des voies d’exécution invalides', () => {
    expect(() =>
      creerDossierContentieux(saisie({ voiesExecution: { ...SANS_VOIES_EXECUTION, expulsionLe: '2026-02-31' } })),
    ).toThrow(/Expulsion/)
  })
})

describe('voies d’exécution — refus structurel d’une saisie en vue de la vente (art. 55, al. 3 ; art. 11, I, 11°)', () => {
  const avecVente = (
    saisieImmobiliere: SaisieVoiesExecution['saisieImmobiliere'],
    decision: SourceDecisionContentieux | null,
    venteLot: SaisieVoiesExecution['venteLot'] = VENTE,
  ) => saisie({ decision, voiesExecution: voies({ saisieImmobiliere, venteLot }) })

  it('refuse une saisie immobilière engagée sans décision liée', () => {
    expect(() => creerDossierContentieux(avecVente({ engageeLe: '2026-05-04' }, null))).toThrow(
      /sans décision liée.*D\. 1967 art\. 55, al\. 1 et 3/,
    )
  })

  it('refuse une saisie immobilière engagée sans mise à prix ou sans sommes estimées définitivement perdues', () => {
    expect(() =>
      creerDossierContentieux(avecVente({ engageeLe: '2026-05-04' }, DECISION_AG, { sommesEstimeesPerduesCentimes: 1 })),
    ).toThrow(/mise à prix.*D\. 1967 art\. 11, I, 11°/)
    expect(() =>
      creerDossierContentieux(avecVente({ engageeLe: '2026-05-04' }, DECISION_AG, { miseAPrixCentimes: 1 })),
    ).toThrow(/sommes estimées définitivement perdues/)
    expect(() => creerDossierContentieux(avecVente({ engageeLe: '2026-05-04' }, DECISION_AG, null))).toThrow(
      /mise à prix et sommes estimées définitivement perdues/,
    )
  })

  it('une audience ou une adjudication datée engage la saisie, même sans « Engagée le »', () => {
    expect(() => creerDossierContentieux(avecVente({ audienceLe: '2026-11-20' }, null))).toThrow(/sans décision liée/)
    expect(() => creerDossierContentieux(avecVente({ adjudicationLe: '2026-11-20' }, null))).toThrow(/sans décision liée/)
  })

  it('admet la saisie engagée avec une décision (AG ou administrateur provisoire) et les deux montants', () => {
    expect(creerDossierContentieux(avecVente({ engageeLe: '2026-05-04' }, DECISION_AG)).voiesExecution?.venteLot).toEqual(VENTE)
    expect(() => creerDossierContentieux(avecVente({ engageeLe: '2026-05-04' }, DECISION_AP))).not.toThrow()
  })

  it('admet la saisie cochée sans date ni décision : le projet de résolution se prépare', () => {
    expect(() => creerDossierContentieux(avecVente({}, null, { miseAPrixCentimes: 5_000_000 }))).not.toThrow()
  })

  it('les quatre autres saisies, l’expulsion et l’hypothèque n’exigent ni décision ni montant', () => {
    const v = voies({
      saisies: ['mobiliere', 'attribution', 'arretSalaire', 'arretLoyer'],
      expulsionLe: '2026-09-01',
      hypotheque: { inscriteLe: '2026-03-01', montantCentimes: 482_000 },
    })
    expect(() => exigerAutorisationVente(v, null)).not.toThrow()
    expect(() => creerDossierContentieux(saisie({ voiesExecution: v }))).not.toThrow()
  })
})

describe('voies d’exécution — contrôle de fond de l’autorisation de la saisie en vue de la vente', () => {
  it('non requise sans saisie immobilière', () => {
    const r = controlerAutorisationSaisieVente({ coproprieteId: 'copro-1', voiesExecution: voies({ saisies: ['mobiliere'] }) })
    expect(r).toMatchObject({ autorise: true, cause: 'non_requise', aConfirmer: false })
    expect(r.fondement).toMatch(/D\. 1967 art\. 55, al\. 3/)
  })

  it('décision manquante, puis montants manquants', () => {
    expect(controlerAutorisationSaisieVente(dossierVente({}, null))).toMatchObject({
      autorise: false,
      cause: 'decision_manquante',
    })
    const r = controlerAutorisationSaisieVente(dossierVente({}, DECISION_AG, { miseAPrixCentimes: 5_000_000 }), CONTEXTE_AG)
    expect(r).toMatchObject({ autorise: false, cause: 'montants_manquants', fondement: 'D. 1967 art. 11, I, 11°' })
    expect(r.motif).toMatch(/sommes estimées définitivement perdues/)
  })

  it('résolution ou assemblée à rattacher', () => {
    expect(controlerAutorisationSaisieVente(dossierVente())).toMatchObject({ autorise: false, cause: 'resolution_a_rattacher' })
    expect(controlerAutorisationSaisieVente(dossierVente(), { resolution: resolution() })).toMatchObject({
      cause: 'resolution_a_rattacher',
    })
  })

  it('une résolution, une assemblée ou un lien qui ne sont pas ceux du dossier sont une erreur d’appel', () => {
    expect(() => controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, resolution: resolution({ id: 'res-8' }) })).toThrow(
      /n'est pas celle du dossier/,
    )
    expect(() => controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, assemblee: assemblee({ id: 'ag-2' }) })).toThrow(
      /n'est pas celle du dossier/,
    )
    expect(() => controlerAutorisationSaisieVente(dossierVente({}, DECISION_AP), CONTEXTE_AG)).toThrow(
      /lié à aucune résolution d'assemblée/,
    )
    expect(() =>
      controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, assemblee: assemblee({ date: '10/04/2026' }) }),
    ).toThrow(/Date de l'assemblée/)
  })

  it('assemblée d’une autre copropriété, résolution non adoptée', () => {
    expect(
      controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, assemblee: assemblee({ coproprieteId: 'copro-2' }) }),
    ).toMatchObject({ autorise: false, cause: 'assemblee_autre_copropriete' })
    const rejetee = controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, resolution: resolution({ etat: 'rejetee' }) })
    expect(rejetee).toMatchObject({ autorise: false, cause: 'resolution_non_adoptee' })
    expect(rejetee.motif).toMatch(/rejetée/)
  })

  it('décision votée après l’engagement de la saisie : refusée', () => {
    const r = controlerAutorisationSaisieVente(dossierVente({ engageeLe: '2026-04-01' }), CONTEXTE_AG)
    expect(r).toMatchObject({ autorise: false, cause: 'decision_apres_engagement', fondement: 'D. 1967 art. 55, al. 1 et 3' })
    expect(r.motif).toMatch(/seuls les copropriétaires/)
    expect(controlerAutorisationSaisieVente(dossierVente({ engageeLe: '2026-04-10' }), CONTEXTE_AG).autorise).toBe(true)
    expect(controlerAutorisationSaisieVente(dossierVente({ audienceLe: '2026-03-01' }), CONTEXTE_AG).cause).toBe(
      'decision_apres_engagement',
    )
  })

  it('le motif nomme l’acte daté le plus ancien de la saisie, avec le libellé de son champ', () => {
    expect(controlerAutorisationSaisieVente(dossierVente({ engageeLe: '2026-04-01' }), CONTEXTE_AG).motif).toMatch(
      /^Engagement de la saisie immobilière daté du 01\/04\/2026, avant l'assemblée du 10\/04\/2026/,
    )
    const parAudience = controlerAutorisationSaisieVente(dossierVente({ audienceLe: '2026-03-01' }), CONTEXTE_AG).motif
    expect(parAudience).toMatch(/^Audience de saisie immobilière datée du 01\/03\/2026, avant l'assemblée du 10\/04\/2026/)
    expect(parAudience).not.toMatch(/engagée le/)
    expect(
      controlerAutorisationSaisieVente(dossierVente({ engageeLe: '2026-05-04', adjudicationLe: '2026-03-01' }), CONTEXTE_AG).motif,
    ).toMatch(/^Adjudication datée du 01\/03\/2026/)
  })

  it('admise : résolution adoptée à la majorité de l’art. 25, avec les rappels de l’art. 19-2, al. 5 et de l’art. 11, I', () => {
    const r = controlerAutorisationSaisieVente(dossierVente(), CONTEXTE_AG)
    expect(r).toMatchObject({ autorise: true, cause: 'admise', aConfirmer: false })
    expect(r.rappels.join(' ')).toMatch(/L\. 1965 art\. 19-2, al\. 5/)
    expect(r.rappels.join(' ')).toMatch(/au plus tard avec l'ordre du jour/)
  })

  it('J67, R44 : la majorité de l’art. 24 suffit, sans « à confirmer » ; une majorité plus forte (25 ou 26) est admise aussi', () => {
    for (const majorite of ['art24', 'art25', 'art26'] as const) {
      const r = controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, resolution: resolution({ majorite }) })
      expect(r).toMatchObject({ autorise: true, cause: 'admise', aConfirmer: false })
      expect(r.motif).not.toMatch(/art\. 24 ou de l'art\. 25/)
    }
  })

  it('J67, R44 et R45 : la résolution et la décision de l’administrateur provisoire visent le copropriétaire nommément', () => {
    const parAg = controlerAutorisationSaisieVente(dossierVente(), CONTEXTE_AG).rappels
    const parAp = controlerAutorisationSaisieVente(dossierVente(undefined, DECISION_AP), { regime: 'ap291', pouvoirsAgConfies: 'tous' }).rappels
    for (const rappels of [parAg, parAp])
      expect(rappels).toContain(
        "La décision vise ce copropriétaire nommément : l'assemblée ne peut donner une autorisation générale et à l'avance contre un copropriétaire non désigné (Cass. 3e civ., 15/02/2006, n° 04-20.261).",
      )
    // L'action en justice hors recouvrement n'est pas une saisie : pas de ce rappel.
    expect(
      controlerAutorisationActionEnJustice({ coproprieteId: 'copro-1', type: 'Litige entreprise', decision: DECISION_AG }, CONTEXTE_AG).rappels.join(' '),
    ).not.toMatch(/nommément/)
  })

  it('résolution d’AG votée alors que l’ordonnance confie tous les pouvoirs de l’AG à l’administrateur provisoire : refusée', () => {
    const sousAp = { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies: 'tous' } as const
    const r = controlerAutorisationSaisieVente(dossierVente(), sousAp)
    expect(r).toMatchObject({ autorise: false, cause: 'pouvoir_ag_confie_a_l_administrateur', aConfirmer: false })
    expect(r.motif).toMatch(/revient à l'administrateur provisoire/)
    expect(r.fondement).toMatch(/L\. 1965 art\. 29-1, I, al\. 2/)
    expect(() => engagerSaisieImmobiliere(dossierVente({}), '2026-05-04', sousAp)).toThrow(/Saisie immobilière non engagée/)
  })

  it('résolution d’AG sous administrateur provisoire de l’art. 29-1 : à vérifier pour une partie des pouvoirs ou une étendue inconnue', () => {
    for (const pouvoirsAgConfies of ['partie', null] as const) {
      const r = controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies })
      expect(r).toMatchObject({ autorise: true, cause: 'pouvoirs_ag_a_verifier', aConfirmer: true })
      expect(r.fondement).toMatch(/L\. 1965 art\. 29-1, I, al\. 2/)
    }
    expect(
      controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies: 'aucun' }).cause,
    ).toBe('admise')
    expect(controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, regime: 'sj' }).cause).toBe('admise')
  })

  it('décision de l’administrateur provisoire : admise seulement sous l’art. 29-1 avec les pouvoirs de l’AG', () => {
    const ap = (contexte: ContexteAutorisationVente) => controlerAutorisationSaisieVente(dossierVente(undefined, DECISION_AP), contexte)
    expect(ap({ regime: 'ap291', pouvoirsAgConfies: 'tous' })).toMatchObject({ autorise: true, cause: 'admise', aConfirmer: false })
    expect(ap({ regime: 'ap291', pouvoirsAgConfies: 'partie' })).toMatchObject({
      autorise: true,
      cause: 'pouvoirs_ag_a_verifier',
      aConfirmer: true,
    })
    for (const contexte of [
      { regime: 'ap291', pouvoirsAgConfies: 'aucun' },
      { regime: 'ap47', pouvoirsAgConfies: 'tous' },
      { regime: 'sj' },
    ] as ContexteAutorisationVente[])
      expect(ap(contexte)).toMatchObject({ autorise: false, cause: 'pouvoirs_ag_non_confies' })
  })

  it('décision de l’administrateur provisoire : pouvoirs non établis (régime ou étendue non renseignés), distincts de pouvoirs non confiés', () => {
    const ap = (contexte: ContexteAutorisationVente) => controlerAutorisationSaisieVente(dossierVente(undefined, DECISION_AP), contexte)
    for (const contexte of [{ regime: 'ap291', pouvoirsAgConfies: null }, { regime: null }, {}] as ContexteAutorisationVente[]) {
      const r = ap(contexte)
      expect(r).toMatchObject({ autorise: false, cause: 'pouvoirs_ag_non_etablis' })
      expect(r.motif).toMatch(/n'est pas établie|sans mandat de justice renseigné/)
    }
  })

  it('décision de l’administrateur provisoire admise : rappels de l’avis du conseil syndical et du mode de financement (D. 1967 art. 62-7)', () => {
    const ap = (contexte: ContexteAutorisationVente) => controlerAutorisationSaisieVente(dossierVente(undefined, DECISION_AP), contexte)
    for (const pouvoirsAgConfies of ['tous', 'partie'] as const) {
      const r = ap({ regime: 'ap291', pouvoirsAgConfies })
      expect(r.fondement).toMatch(/D\. 1967 art\. 62-7/)
      expect(r.rappels).toHaveLength(3)
      expect(r.rappels[0]).toMatch(/avis du conseil syndical.*sauf urgence.*D\. 1967 art\. 62-7, al\. 1/)
      expect(r.rappels[1]).toMatch(/mode de financement.*art\. 62-7, al\. 3/)
      expect(r.rappels[2]).toMatch(/copropriétaire nommément/)
    }
  })

  it('décision de l’administrateur provisoire prise après le premier acte daté de la saisie : refusée', () => {
    const tardive: SourceDecisionContentieux = { ...DECISION_AP, date: '2026-09-01' }
    const ctx: ContexteAutorisationVente = { regime: 'ap291', pouvoirsAgConfies: 'tous' }
    const r = controlerAutorisationSaisieVente(dossierVente({ engageeLe: '2026-05-04' }, tardive), ctx)
    expect(r).toMatchObject({ autorise: false, cause: 'decision_apres_engagement' })
    expect(r.motif).toMatch(/avant la décision de l'administrateur provisoire du 01\/09\/2026/)
    expect(controlerAutorisationSaisieVente(dossierVente({ audienceLe: '2026-08-01' }, tardive), ctx).cause).toBe(
      'decision_apres_engagement',
    )
    expect(controlerAutorisationSaisieVente(dossierVente({ engageeLe: '2026-09-01' }, tardive), ctx).autorise).toBe(true)
    expect(() => engagerSaisieImmobiliere(dossierVente({}, tardive), '2026-05-04', ctx)).toThrow(/avant la décision/)
  })

  it('J67, R45 : les deux montants restent exigés pour la décision de l’administrateur provisoire, comme règle de VitFix (aucun texte)', () => {
    const regleVitfix =
      "exigé par VitFix, par analogie avec D. 1967 art. 11, I, 11° ; utile à l'avis du conseil syndical et au mode de financement (art. 62-7) ; aucun texte ne l'impose à la décision de l'administrateur provisoire"
    const r = controlerAutorisationSaisieVente(dossierVente(undefined, DECISION_AP, { miseAPrixCentimes: 1 }), {
      regime: 'ap291',
      pouvoirsAgConfies: 'tous',
    })
    expect(r).toMatchObject({ autorise: false, cause: 'montants_manquants' })
    expect(r.motif).toBe(`Saisie immobilière sans sommes estimées définitivement perdues : ${regleVitfix}.`)
    expect(r.fondement).toMatch(/D\. 1967 art\. 11, I, 11°.*art\. 62-7/)
    expect(() =>
      creerDossierContentieux(saisie({ decision: DECISION_AP, voiesExecution: voies({ saisieImmobiliere: { engageeLe: '2026-05-04' }, venteLot: null }) })),
    ).toThrow(`Saisie immobilière engagée sans mise à prix et sommes estimées définitivement perdues : ${regleVitfix}.`)
    // 0 € de sommes perdues : rien ne bloque.
    expect(
      controlerAutorisationSaisieVente(dossierVente(undefined, DECISION_AP, { miseAPrixCentimes: 1, sommesEstimeesPerduesCentimes: 0 }), {
        regime: 'ap291',
        pouvoirsAgConfies: 'tous',
      }).cause,
    ).toBe('admise')
    // Résolution d'AG : message inchangé, le texte l'exige (D. 1967 art. 11, I, 11°).
    expect(controlerAutorisationSaisieVente(dossierVente({}, DECISION_AG, { miseAPrixCentimes: 1 }), CONTEXTE_AG).motif).toBe(
      "Saisie immobilière sans sommes estimées définitivement perdues : le projet de résolution qui l'autorise en mentionne le montant (D. 1967 art. 11, I, 11°).",
    )
  })
})

/**
 * Décision J35 (03/11/2026), confirmée le 06/11/2026 : l'Assemblée et la Résolution du dossier autorisent aussi
 * une action en justice hors recouvrement (D. 1967 art. 55, al. 1). Le recouvrement de créance n'en demande pas (al. 3).
 * Décision J45 (06/11/2026) : le syndicat se défend à une contestation d'assemblée sans autorisation (al. 3).
 */
describe('J35 — autorisation d’une action en justice hors recouvrement (D. 1967 art. 55, al. 1)', () => {
  const action = (type: SaisieContentieux['type'], decision: SourceDecisionContentieux | null = DECISION_AG) => ({
    coproprieteId: 'copro-1',
    type,
    decision,
  })

  it('recouvrement de charges : aucune autorisation requise (al. 3)', () => {
    const r = controlerAutorisationActionEnJustice(action('Recouvrement de charges/loyer', null))
    expect(r).toMatchObject({ autorise: true, cause: 'non_requise', aConfirmer: false, fondement: 'D. 1967 art. 55, al. 3' })
  })

  it('hors recouvrement, la résolution adoptée du dossier autorise l’action : admise, à confirmer (antériorité non contrôlée), avec ses rappels', () => {
    for (const type of ['Garantie décennale', 'Litige entreprise', 'Litige Personne', 'Litige sur un bail', 'Litige autre syndicat'] as const) {
      const r = controlerAutorisationActionEnJustice(action(type), CONTEXTE_AG)
      expect(r).toMatchObject({ autorise: true, cause: 'admise', aConfirmer: true, fondement: 'D. 1967 art. 55, al. 1' })
      expect(r.motif).toMatch(/Action en justice autorisée par la résolution n° 7, adoptée/)
      expect(r.rappels.join(' ')).toMatch(/prochaine assemblée générale des actions introduites \(D\. 1967 art\. 55, al\. 4\)/)
      expect(r.rappels.join(' ')).toMatch(/antériorité de la décision à l'introduction de l'action n'est pas contrôlée/)
    }
  })

  it('hors recouvrement, sans décision liée : non autorisée, à vérifier, avec toutes les dispenses de l’al. 3 en vigueur', () => {
    const r = controlerAutorisationActionEnJustice(action('Garantie décennale', null))
    expect(r).toMatchObject({ autorise: false, cause: 'decision_manquante', aConfirmer: true, fondement: 'D. 1967 art. 55, al. 1 et 3' })
    expect(r.motif).toMatch(/autorisé par une décision de l'assemblée générale/)
    // Al. 3 en vigueur depuis le 25/12/2025 (D. 2025-1292, art. 12), lu sur Légifrance le 30/10/2026.
    for (const dispense of [
      'les actions en recouvrement de créance',
      "la mise en œuvre des voies d'exécution forcée, à l'exception de la saisie en vue de la vente d'un lot",
      'les mesures conservatoires',
      "l'opposition aux travaux permettant la recharge normale des véhicules électriques (CCH art. R. 113-8)",
      'les demandes qui relèvent des pouvoirs du juge des référés',
      'la défense aux actions intentées contre le syndicat',
      'la saisine du président du tribunal judiciaire en application des premiers alinéas des art. 29-1 A et 29-1 de la loi du 10 juillet 1965 ou du premier alinéa de CCH art. L. 615-6',
    ])
      expect(r.motif).toContain(dispense)
    expect(r.motif).toMatch(/à vérifier/)
  })

  it('J45 (06/11/2026) : contestation d’assemblée, le syndicat se défend à l’action des copropriétaires (L. 1965 art. 42, al. 2), sans autorisation (al. 3) : confirmé, sans marque « à confirmer »', () => {
    for (const decision of [null, DECISION_AG]) {
      const contexte = decision === null ? {} : CONTEXTE_AG
      const r = controlerAutorisationActionEnJustice(action("Contestation d'assemblée", decision), contexte)
      expect(r).toEqual({
        autorise: true,
        cause: 'non_requise',
        motif:
          "Contestation d'assemblée : l'action est introduite contre le syndicat par les copropriétaires opposants ou défaillants (L. 1965 art. 42, al. 2) ; le syndic peut défendre aux actions intentées contre le syndicat sans autorisation de l'assemblée (D. 1967 art. 55, al. 3).",
        fondement: 'D. 1967 art. 55, al. 3 ; L. 1965 art. 42, al. 2',
        aConfirmer: false,
        rappels: [],
      })
      expect(r.motif).not.toMatch(/Déduit|🔵|à confirmer/)
    }
  })

  it('hors recouvrement : résolution à rattacher, d’une autre copropriété ou non adoptée', () => {
    expect(controlerAutorisationActionEnJustice(action('Litige entreprise'))).toMatchObject({ autorise: false, cause: 'resolution_a_rattacher' })
    expect(
      controlerAutorisationActionEnJustice(action('Litige entreprise'), { ...CONTEXTE_AG, assemblee: assemblee({ coproprieteId: 'copro-2' }) }),
    ).toMatchObject({ autorise: false, cause: 'assemblee_autre_copropriete' })
    const rejetee = controlerAutorisationActionEnJustice(action('Litige entreprise'), { ...CONTEXTE_AG, resolution: resolution({ etat: 'rejetee' }) })
    expect(rejetee).toMatchObject({ autorise: false, cause: 'resolution_non_adoptee' })
    expect(rejetee.motif).toMatch(/^Action en justice : la résolution n° 7 est rejetée/)
  })

  it('hors recouvrement, sous administrateur provisoire de l’art. 29-1 : mêmes règles des pouvoirs que pour la saisie', () => {
    const sousAp = { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies: 'tous' } as const
    const dessaisie = controlerAutorisationActionEnJustice(action('Litige entreprise'), sousAp)
    expect(dessaisie).toMatchObject({ autorise: false, cause: 'pouvoir_ag_confie_a_l_administrateur' })
    expect(dessaisie.motif).toMatch(/l'autorisation d'agir en justice revient à l'administrateur provisoire/)
    const parAp = controlerAutorisationActionEnJustice(action('Litige entreprise', DECISION_AP), { regime: 'ap291', pouvoirsAgConfies: 'tous' })
    expect(parAp).toMatchObject({ autorise: true, cause: 'admise', aConfirmer: true })
    expect(parAp.rappels.join(' ')).toMatch(/D\. 1967 art\. 62-7, al\. 1/)
  })

  it('une résolution ou une assemblée qui ne sont pas celles du dossier : erreur d’appel', () => {
    expect(() =>
      controlerAutorisationActionEnJustice(action('Litige entreprise'), { ...CONTEXTE_AG, resolution: resolution({ id: 'res-8' }) }),
    ).toThrow(/n'est pas celle du dossier/)
  })

  it('la saisie en vue de la vente garde son propre contrôle, motif inchangé', () => {
    expect(controlerAutorisationSaisieVente(dossierVente(), { ...CONTEXTE_AG, resolution: resolution({ etat: 'rejetee' }) }).motif).toMatch(
      /^Saisie immobilière : la résolution n° 7 est rejetée/,
    )
  })
})

/**
 * J67, R47 (décision du 17/11/2026) : la souscription d'une police impayés au nom du syndicat suit la mission de
 * l'ordonnance (L. 1965 art. 29-1, I, al. 2) ; mêmes règles de pouvoirs que la saisie, sans contrôle de date. Une
 * alerte, jamais un refus.
 */
describe('J67, R47 — décision de souscription de la police impayés (alerte non bloquante)', () => {
  const souscription = (decision: SourceDecisionContentieux | null = DECISION_AG) => ({ coproprieteId: 'copro-1', contratId: 'k-impayes', decision })

  it('sans décision liée : alerte « souscription non rattachée à une décision : vérifier les pouvoirs de l’ordonnance »', () => {
    const controle = controlerSouscriptionAssuranceImpayes(souscription(null))
    expect(controle).toMatchObject({ cause: 'decision_manquante', aSignaler: true, bloquant: false })
    expect(controle.message).toMatch(/^Souscription non rattachée à une décision : vérifier les pouvoirs de l'ordonnance/)
    expect(controle.fondement).toMatch(/L\. 1965 art\. 29-1, I, al\. 2/)
  })

  it('résolution d’assemblée adoptée hors administration provisoire, ou décision de l’administrateur provisoire investi de ce pouvoir : rien à signaler', () => {
    const parAg = controlerSouscriptionAssuranceImpayes(souscription(), CONTEXTE_AG)
    expect(parAg).toMatchObject({ cause: 'admise', aSignaler: false, bloquant: false })
    expect(parAg.message).toBe('Souscription de la police impayés autorisée par la résolution n° 7, adoptée.')
    const parAp = controlerSouscriptionAssuranceImpayes(souscription(DECISION_AP), { regime: 'ap291', pouvoirsAgConfies: 'tous' })
    expect(parAp).toMatchObject({ cause: 'admise', aSignaler: false })
    // Avis du conseil syndical (sauf urgence) et mode de financement : rappelés, non contrôlés (D. 1967 art. 62-7).
    expect(parAp.rappels.join(' ')).toMatch(/D\. 1967 art\. 62-7, al\. 1.*art\. 62-7, al\. 3/)
  })

  it('mêmes règles de pouvoirs que la saisie : dessaisie, sans pouvoir, pouvoirs à vérifier ou non établis, résolution à rattacher ou rejetée', () => {
    const cas: [SourceDecisionContentieux, ContexteAutorisationVente, string][] = [
      [DECISION_AG, { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies: 'tous' }, 'pouvoir_ag_confie_a_l_administrateur'],
      [DECISION_AG, { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies: 'partie' }, 'pouvoirs_ag_a_verifier'],
      [DECISION_AG, {}, 'resolution_a_rattacher'],
      [DECISION_AG, { ...CONTEXTE_AG, resolution: resolution({ etat: 'rejetee' }) }, 'resolution_non_adoptee'],
      [DECISION_AP, { regime: 'ap291', pouvoirsAgConfies: 'aucun' }, 'pouvoirs_ag_non_confies'],
      [DECISION_AP, { regime: 'ap291', pouvoirsAgConfies: null }, 'pouvoirs_ag_non_etablis'],
    ]
    for (const [decision, contexte, cause] of cas)
      expect(controlerSouscriptionAssuranceImpayes(souscription(decision), contexte)).toMatchObject({ cause, aSignaler: true, bloquant: false })
    expect(
      controlerSouscriptionAssuranceImpayes(souscription(), { ...CONTEXTE_AG, regime: 'ap291', pouvoirsAgConfies: 'tous' }).message,
    ).toMatch(/la décision de souscrire la police impayés revient à l'administrateur provisoire/)
    expect(() => controlerSouscriptionAssuranceImpayes(souscription(), { ...CONTEXTE_AG, resolution: resolution({ id: 'res-8' }) })).toThrow(
      /n'est pas celle du dossier/,
    )
  })
})

describe('voies d’exécution — engager la saisie immobilière', () => {
  const preparee = () => dossierVente({})

  it('engage la saisie autorisée : copie datée, original inchangé', () => {
    const avant = preparee()
    const apres = engagerSaisieImmobiliere(avant, '2026-05-04', CONTEXTE_AG)
    expect(apres.voiesExecution?.saisieImmobiliere).toEqual({ engageeLe: '2026-05-04', audienceLe: null, adjudicationLe: null })
    expect(avant.voiesExecution.saisieImmobiliere?.engageeLe).toBeNull()
    expect(apres).not.toBe(avant)
  })

  it('coche la saisie immobilière si elle ne l’était pas', () => {
    const dossier = { coproprieteId: 'copro-1', decision: DECISION_AG, voiesExecution: voies({ venteLot: VENTE }) }
    expect(engagerSaisieImmobiliere(dossier, '2026-05-04', CONTEXTE_AG).voiesExecution?.saisieImmobiliere?.engageeLe).toBe(
      '2026-05-04',
    )
  })

  it('refuse sans décision, sans montants, avant la décision, ou déjà engagée', () => {
    expect(() => engagerSaisieImmobiliere(dossierVente({}, null), '2026-05-04', {})).toThrow(/Saisie immobilière non engagée/)
    expect(() =>
      engagerSaisieImmobiliere(dossierVente({}, DECISION_AG, { miseAPrixCentimes: 1 }), '2026-05-04', CONTEXTE_AG),
    ).toThrow(/sommes estimées définitivement perdues/)
    expect(() => engagerSaisieImmobiliere(preparee(), '2026-04-01', CONTEXTE_AG)).toThrow(/avant/)
    expect(() => engagerSaisieImmobiliere(dossierVente(), '2026-06-01', CONTEXTE_AG)).toThrow(/déjà engagée le 04\/05\/2026/)
    expect(() => engagerSaisieImmobiliere(preparee(), '2026-06-31', CONTEXTE_AG)).toThrow(/AAAA-MM-JJ/)
  })

  it('complète « Engagée le » d’une saisie datée par son audience ou son adjudication, mais pas à une date postérieure', () => {
    const parAudience = dossierVente({ audienceLe: '2026-06-01' })
    expect(() => engagerSaisieImmobiliere(parAudience, '2026-07-01', CONTEXTE_AG)).toThrow(
      /audience de saisie immobilière datée du 01\/06\/2026/,
    )
    expect(engagerSaisieImmobiliere(parAudience, '2026-05-04', CONTEXTE_AG).voiesExecution?.saisieImmobiliere).toEqual({
      engageeLe: '2026-05-04',
      audienceLe: '2026-06-01',
      adjudicationLe: null,
    })
    expect(engagerSaisieImmobiliere(parAudience, '2026-06-01', CONTEXTE_AG).voiesExecution?.saisieImmobiliere?.engageeLe).toBe(
      '2026-06-01',
    )
    expect(() => engagerSaisieImmobiliere(dossierVente({ adjudicationLe: '2026-06-01' }), '2026-06-02', CONTEXTE_AG)).toThrow(
      /adjudication datée du 01\/06\/2026/,
    )
  })

  it('refuse la décision de l’administrateur provisoire sans les pouvoirs de l’AG', () => {
    expect(() =>
      engagerSaisieImmobiliere(dossierVente({}, DECISION_AP), '2026-05-04', { regime: 'ap47', pouvoirsAgConfies: 'tous' }),
    ).toThrow(/art\. 29-1/)
    expect(
      engagerSaisieImmobiliere(dossierVente({}, DECISION_AP), '2026-05-04', { regime: 'ap291', pouvoirsAgConfies: 'tous' })
        .voiesExecution?.saisieImmobiliere?.engageeLe,
    ).toBe('2026-05-04')
  })
})

describe('voies d’exécution — dates : plausibilité et ordre (signale, ne refuse pas)', () => {
  const controler = (v: SaisieVoiesExecution, jalons: SaisieContentieux['jalons'] = {}) =>
    controlerDatesVoiesExecution({ dateOuverture: '2026-01-15', jalons, voiesExecution: voies(v) }, AUJOURDHUI)

  it('aucune anomalie sans voie d’exécution', () => {
    expect(controlerDatesVoiesExecution({ dateOuverture: '2026-01-15', jalons: {} }, AUJOURDHUI)).toEqual([])
  })

  it('audience et adjudication peuvent être futures ; pas l’engagement, l’inscription ni l’expulsion', () => {
    expect(
      controler(
        { saisieImmobiliere: { engageeLe: '2026-05-04', audienceLe: '2026-12-01', adjudicationLe: '2027-02-01' } },
        { jugement: '2026-03-01' },
      ),
    ).toEqual([])
    const anomalies = controler(
      { saisieImmobiliere: { engageeLe: '2026-11-04' }, expulsionLe: '2026-12-01', hypotheque: { inscriteLe: '2026-11-02' } },
      { miseEnDemeure: '2026-02-01', jugement: '2026-06-01' },
    )
    expect(anomalies.filter((a) => a.code === 'date_non_plausible').map((a) => [a.champ, a.nature])).toEqual([
      ['engageeLe', 'future'],
      ['expulsionLe', 'future'],
      ['inscriteLe', 'future'],
    ])
  })

  it('signale une année improbable (0026 ; Gestéam accepte 2525) ou une date trop lointaine', () => {
    const anomalies = controler({ saisieImmobiliere: { engageeLe: '0026-05-04', audienceLe: '2031-01-15', adjudicationLe: '2525-02-01' } })
    expect(anomalies.filter((a) => a.code === 'date_non_plausible').map((a) => [a.champ, a.nature])).toEqual([
      ['engageeLe', 'annee_improbable'],
      ['audienceLe', 'trop_lointaine'],
      ['adjudicationLe', 'annee_improbable'],
    ])
    expect(anomalies[0].message).toMatch(/04\/05\/0026/)
  })

  it('ordre : engagée ≤ audience ≤ adjudication, engagée après l’ouverture', () => {
    const anomalies = controler(
      { saisieImmobiliere: { engageeLe: '2026-01-10', audienceLe: '2026-01-05', adjudicationLe: '2026-01-02' } },
      { jugement: '2025-12-01' },
    )
    expect(anomalies.map((a) => [a.code, a.champ])).toEqual([
      ['ordre_saisie_immobiliere', 'audienceLe'],
      ['ordre_saisie_immobiliere', 'adjudicationLe'],
      ['engagement_avant_ouverture', 'engageeLe'],
    ])
  })

  it('audience ou adjudication datée sans date d’engagement', () => {
    expect(controler({ saisieImmobiliere: { audienceLe: '2026-06-01' } }, { jugement: '2026-03-01' }).map((a) => a.code)).toEqual([
      'engagement_non_date',
    ])
  })

  it('saisie immobilière sans jugement ni ordonnance datés au plus tard à son premier acte : à vérifier (CPCE L. 311-2)', () => {
    const sans = controler({ saisieImmobiliere: { engageeLe: '2026-05-04' } })
    expect(sans).toMatchObject([{ code: 'saisie_sans_titre', champ: 'engageeLe', aConfirmer: true }])
    expect(sans[0].message).toMatch(/CPCE L\. 311-2/)
    expect(sans[0].message).toMatch(/R\. 321-3, 2°/)
    expect(controler({ saisieImmobiliere: { engageeLe: '2026-05-04' } }, { jugement: '2026-05-04' })).toEqual([])
    expect(controler({ saisieImmobiliere: { engageeLe: '2026-05-04' } }, { ordonnance: '2026-03-01' })).toEqual([])
    expect(controler({ saisieImmobiliere: { engageeLe: '2026-05-04' } }, { jugement: '2026-06-01' }).map((a) => a.code)).toEqual([
      'saisie_sans_titre',
    ])
    expect(controler({ saisieImmobiliere: { audienceLe: '2026-06-01' } }).map((a) => [a.code, a.champ])).toEqual([
      ['engagement_non_date', 'engageeLe'],
      ['saisie_sans_titre', 'audienceLe'],
    ])
    expect(controler({ saisieImmobiliere: {} })).toEqual([])
  })

  it('hypothèque inscrite sans mise en demeure préalable : à vérifier (art. 33 possible)', () => {
    const sans = controler({ hypotheque: { inscriteLe: '2026-03-01' } })
    expect(sans).toMatchObject([{ code: 'hypotheque_sans_mise_en_demeure', aConfirmer: true }])
    expect(sans[0].message).toMatch(/L\. 1965 art\. 19, al\. 1/)
    expect(controler({ hypotheque: { inscriteLe: '2026-03-01' } }, { miseEnDemeure: '2026-03-15' })).toHaveLength(1)
    expect(controler({ hypotheque: { inscriteLe: '2026-03-01' } }, { miseEnDemeure: '2026-02-01' })).toEqual([])
  })

  it('mise en demeure du jour même de l’inscription : elle n’a pu rester infructueuse (L. 1965 art. 19, al. 1)', () => {
    expect(controler({ hypotheque: { inscriteLe: '2026-03-01' } }, { miseEnDemeure: '2026-03-01' })).toMatchObject([
      { code: 'hypotheque_sans_mise_en_demeure', aConfirmer: true },
    ])
    expect(controler({ hypotheque: { inscriteLe: '2026-03-01' } }, { miseEnDemeure: '2026-02-28' })).toEqual([])
  })

  it('expulsion sans titre : ni jugement, ni ordonnance, ni adjudication antérieurs', () => {
    expect(controler({ expulsionLe: '2026-09-01' })).toMatchObject([{ code: 'expulsion_sans_titre', aConfirmer: true }])
    expect(controler({ expulsionLe: '2026-09-01' }, { jugement: '2026-06-01' })).toEqual([])
    expect(
      controler({ expulsionLe: '2026-09-01', saisieImmobiliere: { engageeLe: '2026-05-04', adjudicationLe: '2026-08-01' } }).filter(
        (a) => a.code === 'expulsion_sans_titre',
      ),
    ).toEqual([])
    expect(controler({ expulsionLe: '2026-09-01' }, { jugement: '2026-10-01' }).map((a) => a.code)).toEqual(['expulsion_sans_titre'])
  })

  it('refuse une date du jour invalide', () => {
    expect(() => controlerDatesVoiesExecution({ dateOuverture: '2026-01-15', jalons: {} }, '30/10/2026')).toThrow(/Date du jour/)
  })
})

describe('voies d’exécution — exécution engagée et phase « Exécution en cours »', () => {
  it('saisie cochée, saisie immobilière engagée ou expulsion datée ; ni l’hypothèque, ni la case Échéancier', () => {
    expect(executionEngagee(undefined)).toBe(false)
    expect(executionEngagee(SANS_VOIES_EXECUTION)).toBe(false)
    expect(executionEngagee(voies({ hypotheque: { inscriteLe: '2026-03-01' } }))).toBe(false)
    expect(executionEngagee(voies({ saisieImmobiliere: {} }))).toBe(false)
    expect(executionEngagee(voies({ saisies: ['attribution'] }))).toBe(true)
    expect(executionEngagee(voies({ expulsionLe: '2026-09-01' }))).toBe(true)
    expect(saisieVenteEngagee(voies({ saisieImmobiliere: { adjudicationLe: '2026-08-01' } }))).toBe(true)
    expect(saisieVenteEngagee(voies({ saisieImmobiliere: { audienceLe: '2026-08-01' } }))).toBe(true)
    expect(saisieVenteEngagee(voies({ saisieImmobiliere: {} }))).toBe(false)
  })

  it('la phase suggérée passe à « Exécution en cours » sans commandement ; la clôture l’emporte', () => {
    const dossier = creerDossierContentieux(saisie({ voiesExecution: voies({ saisies: ['arretLoyer'] }) }))
    expect(phaseSuggeree(dossier)).toEqual({ phase: 'Exécution en cours', ecart: true })
    const clos = creerDossierContentieux(saisie({ dateCloture: '2026-10-01', voiesExecution: voies({ saisies: ['arretLoyer'] }) }))
    expect(phaseSuggeree(clos).phase).toBe('Clos')
  })
})

/**
 * Décision J43 (06/11/2026) : case « Échéancier » cochée (échéancier fixé par décision du juge, C. civ. art.
 * 1343-5) et exécution déjà engagée sur le même dossier : signalée. « La décision du juge suspend les procédures
 * d'exécution qui auraient été engagées par le créancier. » (al. 4, relu sur Légifrance le 06/11/2026).
 */
describe('J43 — case « Échéancier » cochée et exécution déjà engagée : signalée (C. civ. art. 1343-5, al. 4)', () => {
  const dossierAvec = (surcharge: SaisieVoiesExecution) => ({ voiesExecution: voies(surcharge) })

  it('saisies cochées, saisie immobilière engagée, expulsion datée : un avertissement, non bloquant, qui nomme chaque mesure', () => {
    const alerte = controlerExecutionSousEcheancierDuJuge(
      dossierAvec({
        caseEcheancier: true,
        saisies: ['attribution', 'mobiliere'],
        saisieImmobiliere: { engageeLe: '2026-04-01' },
        expulsionLe: '2026-05-04',
      }),
    )
    expect(alerte).toMatchObject({
      code: 'execution_engagee_sous_echeancier_du_juge',
      gravite: 'avertissement',
      bloquant: false,
      fondement: 'C. civ. art. 1343-5, al. 4',
    })
    expect(alerte?.mesures).toEqual([
      'Saisie mobilière',
      'Saisie attribution',
      'Engagement de la saisie immobilière daté du 01/04/2026',
      'Expulsion datée du 04/05/2026',
    ])
    expect(alerte?.message).toContain("« La décision du juge suspend les procédures d'exécution qui auraient été engagées par le créancier. »")
    expect(alerte?.message).toContain('Saisie attribution')
  })

  it('une seule mesure suffit : saisie cochée, saisie immobilière datée par son audience, ou expulsion datée', () => {
    for (const surcharge of [{ saisies: ['arretSalaire'] }, { saisieImmobiliere: { audienceLe: '2026-09-01' } }, { expulsionLe: '2026-09-01' }])
      expect(controlerExecutionSousEcheancierDuJuge(dossierAvec({ caseEcheancier: true, ...surcharge }))?.mesures).toHaveLength(1)
  })

  it('rien à signaler : case décochée, aucune exécution engagée, hypothèque seule, saisie immobilière cochée sans date, aucune voie', () => {
    expect(controlerExecutionSousEcheancierDuJuge(dossierAvec({ caseEcheancier: false, saisies: ['attribution'] }))).toBeNull()
    expect(controlerExecutionSousEcheancierDuJuge(dossierAvec({ caseEcheancier: true }))).toBeNull()
    expect(controlerExecutionSousEcheancierDuJuge(dossierAvec({ caseEcheancier: true, hypotheque: { inscriteLe: '2026-03-01' } }))).toBeNull()
    expect(controlerExecutionSousEcheancierDuJuge(dossierAvec({ caseEcheancier: true, saisieImmobiliere: {} }))).toBeNull()
    expect(controlerExecutionSousEcheancierDuJuge({})).toBeNull()
  })

  it('signaler n’est pas refuser : le dossier se crée avec la case et la saisie, la phase reste « Exécution en cours »', () => {
    const dossier = creerDossierContentieux(saisie({ voiesExecution: voies({ caseEcheancier: true, saisies: ['attribution'] }) }))
    expect(controlerExecutionSousEcheancierDuJuge(dossier)?.mesures).toEqual(['Saisie attribution'])
    expect(phaseSuggeree(dossier).phase).toBe('Exécution en cours')
  })

  it('J67, R43 : un commandement daté compte comme une procédure engagée, nommée en tête de l’alerte, avec la réserve de J43', () => {
    const commandement =
      "Commandement daté du 02/03/2026 : procédure d'exécution engagée, suspendue par la décision du juge (C. civ. art. 1343-5, al. 4)"
    const seul = controlerExecutionSousEcheancierDuJuge({ voiesExecution: voies({ caseEcheancier: true }), jalons: { commandement: '2026-03-02' } })
    expect(seul).toMatchObject({ code: 'execution_engagee_sous_echeancier_du_juge', gravite: 'avertissement', bloquant: false, mesures: [commandement] })
    expect(seul?.message).toMatch(/vérifier sur la décision, dont le dossier ne porte ni la date ni les délais/)
    const avecSaisie = controlerExecutionSousEcheancierDuJuge({
      voiesExecution: voies({ caseEcheancier: true, saisies: ['attribution'] }),
      jalons: { commandement: '2026-03-02' },
    })
    expect(avecSaisie?.mesures).toEqual([commandement, 'Saisie attribution'])
    // Case décochée : rien à signaler.
    expect(controlerExecutionSousEcheancierDuJuge({ voiesExecution: voies({}), jalons: { commandement: '2026-03-02' } })).toBeNull()
    // executionEngagee et la phase suggérée sont inchangées.
    const dossier = creerDossierContentieux(saisie({ jalons: { commandement: '2026-03-02' }, voiesExecution: voies({ caseEcheancier: true }) }))
    expect(executionEngagee(dossier.voiesExecution)).toBe(false)
    expect(phaseSuggeree(dossier).phase).toBe('Exécution en cours')
    expect(controlerExecutionSousEcheancierDuJuge(dossier)?.mesures).toEqual([commandement])
  })
})

/**
 * Décision du 30/11/2026 (questions produit, F46) : fait daté « recevabilité du dossier de surendettement » et champ
 * « autorisation du juge ». Dès la recevabilité, avertissement non bloquant sur toute saisie en cours (comme J43), avec
 * deux limites : vente forcée déjà ordonnée (seul le juge de la saisie immobilière reporte l'adjudication, à la demande
 * de la commission) ; l'expulsion n'est pas visée. Suspension jusqu'au plan, aux mesures imposées ou au jugement de
 * rétablissement personnel, deux ans au plus (C. consom. art. L. 722-2 à L. 722-5, relus le 02/12/2026).
 */
describe('F46 — recevabilité du surendettement : suspension des saisies, signalée (C. consom. art. L. 722-2 à L. 722-5)', () => {
  const RECEVABLE_LE = '2026-03-10'
  const dossierAvec = (surcharge: SaisieVoiesExecution, faits: Record<string, unknown> = {}) => ({
    voiesExecution: voies(surcharge),
    surendettementRecevableLe: RECEVABLE_LE,
    ...faits,
  })

  describe('durée de la suspension', () => {
    it('deux ans au plus : la suspension court de la recevabilité jusqu’à son terme, borné à 24 mois', () => {
      expect(DUREE_MAX_SUSPENSION_SURENDETTEMENT_MOIS).toBe(24)
      expect(suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE }, '2026-03-09')).toMatchObject({ enCours: false, cause: 'pas_encore_recevable' })
      expect(suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE }, RECEVABLE_LE)).toEqual({
        recevableLe: RECEVABLE_LE,
        finLe: null,
        finAuPlusTardLe: '2028-03-10',
        enCours: true,
        cause: null,
      })
      // 🔵 le dernier jour des deux ans est encore couvert (lecture prudente : ne pas relancer un jour trop tôt)
      expect(suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE }, '2028-03-10')).toMatchObject({ enCours: true })
      expect(suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE }, '2028-03-11')).toMatchObject({ enCours: false, cause: 'deux_ans_ecoules' })
    })

    it('elle prend fin à la date saisie : plan, mesures imposées ou jugement de rétablissement personnel', () => {
      const faits = { surendettementRecevableLe: RECEVABLE_LE, surendettementFinSuspensionLe: '2026-09-15' }
      expect(suspensionSurendettement(faits, '2026-09-14')).toMatchObject({ enCours: true, finLe: '2026-09-15' })
      expect(suspensionSurendettement(faits, '2026-09-15')).toMatchObject({ enCours: false, cause: 'fin_saisie' })
    })

    it('sans date du jour, une recevabilité datée dans le futur est tenue pour acquise et le terme des deux ans n’est pas contrôlé', () => {
      // même règle que les autres faits datés (fait accompli) : seule la date du jour écarte un fait à venir
      expect(suspensionSurendettement({ surendettementRecevableLe: '2027-01-10' })).toMatchObject({ enCours: true, cause: null })
      expect(suspensionSurendettement({ surendettementRecevableLe: '2027-01-10' }, '2026-12-02')).toMatchObject({ enCours: false, cause: 'pas_encore_recevable' })
      expect(suspensionSurendettement({ surendettementRecevableLe: '2024-01-10' })).toMatchObject({ enCours: true, finAuPlusTardLe: '2026-01-10' })
      expect(suspensionSurendettement({ surendettementRecevableLe: '2024-01-10' }, '2026-12-02')).toMatchObject({ enCours: false, cause: 'deux_ans_ecoules' })
    })

    it('sans recevabilité datée : aucune suspension ; sans date du jour : les faits sont lus tels quels', () => {
      expect(suspensionSurendettement({}, '2026-06-01')).toBeNull()
      expect(suspensionSurendettement({ surendettementRecevableLe: null })).toBeNull()
      expect(suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE })).toMatchObject({ enCours: true })
      expect(suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE, surendettementFinSuspensionLe: '2026-09-15' })).toMatchObject({
        enCours: false,
        cause: 'fin_saisie',
      })
      expect(() => suspensionSurendettement({ surendettementRecevableLe: RECEVABLE_LE }, '01/06/2026')).toThrow(/AAAA-MM-JJ/)
    })
  })

  it('saisies cochées, saisie immobilière engagée, commandement : un avertissement, non bloquant, qui nomme chaque mesure et dit les deux limites', () => {
    const alerte = controlerExecutionSousSurendettement(
      {
        ...dossierAvec({ saisies: ['attribution', 'arretSalaire'], saisieImmobiliere: { engageeLe: '2026-02-02' } }),
        jalons: { commandement: '2026-01-20' },
      },
      '2026-06-01',
    )
    expect(alerte).toMatchObject({
      code: 'execution_engagee_sous_surendettement',
      gravite: 'avertissement',
      bloquant: false,
      fondement: 'C. consom. art. L. 722-2 à L. 722-5',
    })
    expect(alerte?.mesures).toEqual([
      "Commandement daté du 20/01/2026 : procédure d'exécution engagée",
      'Saisie attribution',
      'Saisie arrêt salaire',
      'Engagement de la saisie immobilière daté du 02/02/2026',
    ])
    expect(alerte?.message).toMatch(/^Dossier de surendettement déclaré recevable le 10\/03\/2026 et saisie en cours sur le même dossier : /)
    expect(alerte?.message).toContain("suspension et interdiction des procédures d'exécution diligentées à l'encontre des biens du débiteur (C. consom. art. L. 722-2)")
    expect(alerte?.message).toContain('deux ans au plus (art. L. 722-3 : au plus tard le 10/03/2028)')
    // limite 1 : vente forcée déjà ordonnée
    expect(alerte?.message).toContain(
      "si la vente forcée d'une saisie immobilière est déjà ordonnée, seul le juge chargé de la saisie immobilière peut reporter l'adjudication, saisi par la commission (art. L. 722-4)",
    )
    // limite 2 : l'expulsion
    expect(alerte?.message).toContain("l'expulsion n'est pas visée : sa suspension relève du juge (art. L. 722-6 et suivants)")
    expect(alerte?.message).not.toMatch(/Autorisation du juge/)
  })

  it('l’expulsion n’est pas une saisie visée : seule, elle ne déclenche rien ; avec une saisie, elle n’est pas nommée parmi les mesures', () => {
    expect(controlerExecutionSousSurendettement(dossierAvec({ expulsionLe: '2026-02-20' }), '2026-06-01')).toBeNull()
    const alerte = controlerExecutionSousSurendettement(dossierAvec({ expulsionLe: '2026-02-20', saisies: ['mobiliere'] }), '2026-06-01')
    expect(alerte?.mesures).toEqual(['Saisie mobilière'])
  })

  it('l’autorisation du juge des contentieux de la protection est rappelée dans le message', () => {
    const alerte = controlerExecutionSousSurendettement(
      dossierAvec({ saisies: ['attribution'] }, { surendettementAutorisationDuJuge: { decideLe: '2026-04-22', objet: 'Paiement des charges du 1er trimestre 2026' } }),
      '2026-06-01',
    )
    expect(alerte?.message).toContain(
      'Autorisation du juge des contentieux de la protection du 22/04/2026 (art. L. 722-5, al. 2) : Paiement des charges du 1er trimestre 2026',
    )
    expect(alerte?.message).toMatch(/elle porte sur les actes du débiteur : vérifier sa portée sur la décision/)
  })

  it('rien à signaler : pas de recevabilité, avant elle, après la fin de la suspension, sans saisie, hypothèque seule, case « Échéancier » seule', () => {
    expect(controlerExecutionSousSurendettement({ voiesExecution: voies({ saisies: ['attribution'] }) }, '2026-06-01')).toBeNull()
    expect(controlerExecutionSousSurendettement(dossierAvec({ saisies: ['attribution'] }), '2026-03-09')).toBeNull()
    expect(controlerExecutionSousSurendettement(dossierAvec({ saisies: ['attribution'] }), '2028-03-11')).toBeNull()
    expect(
      controlerExecutionSousSurendettement(dossierAvec({ saisies: ['attribution'] }, { surendettementFinSuspensionLe: '2026-09-15' }), '2026-09-15'),
    ).toBeNull()
    expect(controlerExecutionSousSurendettement(dossierAvec({}), '2026-06-01')).toBeNull()
    expect(controlerExecutionSousSurendettement(dossierAvec({ hypotheque: { inscriteLe: '2026-02-01' } }), '2026-06-01')).toBeNull()
    expect(controlerExecutionSousSurendettement(dossierAvec({ caseEcheancier: true }), '2026-06-01')).toBeNull()
    expect(controlerExecutionSousSurendettement({ surendettementRecevableLe: RECEVABLE_LE }, '2026-06-01')).toBeNull()
    expect(() => controlerExecutionSousSurendettement(dossierAvec({ saisies: ['attribution'] }), '01/06/2026')).toThrow(/AAAA-MM-JJ/)
  })

  it('🔴 à confirmer : une hypothèque inscrite pendant la suspension est signalée, sans blocage (L. 722-5, al. 1, in fine)', () => {
    const pendant = controlerHypothequeSousSurendettement(dossierAvec({ hypotheque: { inscriteLe: '2026-05-12', montantCentimes: 480_000 } }))
    expect(pendant).toMatchObject({
      code: 'hypotheque_inscrite_sous_surendettement',
      gravite: 'avertissement',
      bloquant: false,
      aConfirmer: true,
      fondement: 'C. consom. art. L. 722-5, al. 1',
    })
    expect(pendant?.message).toContain('« emportent aussi interdiction de prendre toute garantie ou sûreté »')
    expect(pendant?.message).toMatch(/portée sur l'hypothèque légale du syndicat à confirmer/)
    // inscrite avant la recevabilité, après la fin de la suspension, ou sans date : rien
    expect(controlerHypothequeSousSurendettement(dossierAvec({ hypotheque: { inscriteLe: '2026-03-09' } }))).toBeNull()
    expect(
      controlerHypothequeSousSurendettement(dossierAvec({ hypotheque: { inscriteLe: '2026-10-01' } }, { surendettementFinSuspensionLe: '2026-09-15' })),
    ).toBeNull()
    expect(controlerHypothequeSousSurendettement(dossierAvec({ hypotheque: { montantCentimes: 480_000 } }))).toBeNull()
    expect(controlerHypothequeSousSurendettement({ voiesExecution: voies({ hypotheque: { inscriteLe: '2026-05-12' } }) })).toBeNull()
  })

  it('signaler n’est pas refuser : le dossier se crée avec la recevabilité et la saisie ; J43 reste produit à part', () => {
    const dossier = creerDossierContentieux(
      saisie({ surendettementRecevableLe: RECEVABLE_LE, voiesExecution: voies({ caseEcheancier: true, saisies: ['attribution'] }) }),
    )
    expect(controlerExecutionSousSurendettement(dossier, '2026-06-01')?.mesures).toEqual(['Saisie attribution'])
    expect(controlerExecutionSousEcheancierDuJuge(dossier)?.mesures).toEqual(['Saisie attribution'])
    expect(phaseSuggeree(dossier).phase).toBe('Exécution en cours')
  })
})

/**
 * Décision du 30/11/2026 (questions produit, F48) : 0 € accepté pour les sommes estimées définitivement perdues, sans
 * alerte ; 0 € accepté aussi pour la mise à prix, avec une alerte non bloquante (CPCE art. L. 322-6, al. 1, relu le
 * 02/12/2026 : à défaut d'enchère, le créancier poursuivant est déclaré adjudicataire d'office à ce montant).
 */
describe('F48 — mise à prix ou sommes perdues à 0 €', () => {
  it('creerVoiesExecution est inchangé : 0 € accepté pour les deux montants, et pour la saisie engagée', () => {
    expect(voies({ venteLot: { miseAPrixCentimes: 0, sommesEstimeesPerduesCentimes: 0 } }).venteLot).toEqual({
      miseAPrixCentimes: 0,
      sommesEstimeesPerduesCentimes: 0,
    })
    const dossier = dossierVente({ engageeLe: '2026-05-04' }, DECISION_AG, { miseAPrixCentimes: 0, sommesEstimeesPerduesCentimes: 0 })
    expect(() => exigerAutorisationVente(dossier.voiesExecution, dossier.decision)).not.toThrow()
    expect(controlerAutorisationSaisieVente(dossier, CONTEXTE_AG).cause).toBe('admise')
  })

  it('sommes estimées définitivement perdues à 0 € : aucune alerte (cas normal quand la vente doit couvrir la dette)', () => {
    expect(controlerMontantsVenteLot(voies({ venteLot: { miseAPrixCentimes: 5_000_000, sommesEstimeesPerduesCentimes: 0 } }))).toEqual([])
  })

  it('mise à prix à 0 € : alerte non bloquante, avec le texte de la décision', () => {
    const alertes = controlerMontantsVenteLot(voies({ venteLot: { miseAPrixCentimes: 0, sommesEstimeesPerduesCentimes: 120_000 } }))
    expect(alertes).toEqual([
      {
        code: 'mise_a_prix_nulle',
        gravite: 'avertissement',
        bloquant: false,
        message:
          "Mise à prix nulle : sans enchère, le syndicat serait déclaré adjudicataire d'office à ce montant (CPCE art. L. 322-6, al. 1) et deviendrait propriétaire du lot ; vérifier.",
        fondement: 'CPCE art. L. 322-6, al. 1',
      },
    ])
  })

  it('rien à signaler : mise à prix positive, non saisie, aucune vente du lot, aucune voie d’exécution', () => {
    expect(controlerMontantsVenteLot(voies({ venteLot: VENTE }))).toEqual([])
    expect(controlerMontantsVenteLot(voies({ venteLot: { sommesEstimeesPerduesCentimes: 0 } }))).toEqual([])
    expect(controlerMontantsVenteLot(voies({}))).toEqual([])
    expect(controlerMontantsVenteLot(undefined)).toEqual([])
    expect(controlerMontantsVenteLot(null)).toEqual([])
  })
})

/**
 * Décision du 30/11/2026 (questions produit, F49) : champ facultatif « mise à prix fixée par le juge » (montant et date
 * de la décision). La mise à prix votée reste celle de l'autorisation (D. 1967 art. 11, I, 11°) ; la garantie de
 * l'enchérisseur se calcule sur la mise à prix de la vente, donc celle du juge si elle existe (lecture à confirmer).
 */
describe('F49 — mise à prix fixée par le juge (CPCE art. L. 322-6, al. 2)', () => {
  const AVEC_JUGE = { ...VENTE, miseAPrixJugeCentimes: 9_000_000, miseAPrixJugeLe: '2026-09-18' }

  it('le champ est facultatif : absent quand rien n’est saisi, la vente du lot garde sa forme', () => {
    expect(voies({ venteLot: VENTE }).venteLot).toEqual(VENTE)
    expect(voies({ venteLot: { ...VENTE, miseAPrixJugeCentimes: null, miseAPrixJugeLe: null } }).venteLot).toEqual(VENTE)
  })

  it('montant et date de la décision du juge sont gardés à côté de la mise à prix votée, inchangée', () => {
    expect(voies({ venteLot: AVEC_JUGE }).venteLot).toEqual({
      miseAPrixCentimes: 5_000_000,
      sommesEstimeesPerduesCentimes: 120_000,
      miseAPrixJugeCentimes: 9_000_000,
      miseAPrixJugeLe: '2026-09-18',
    })
    // le montant peut être connu avant la date de la décision ; la date seule n'a pas de sens
    expect(voies({ venteLot: { ...VENTE, miseAPrixJugeCentimes: 9_000_000 } }).venteLot).toEqual({ ...VENTE, miseAPrixJugeCentimes: 9_000_000 })
    expect(() => voies({ venteLot: { ...VENTE, miseAPrixJugeLe: '2026-09-18' } })).toThrow(/Mise à prix fixée par le juge.*montant attendu/)
    expect(() => voies({ venteLot: { ...VENTE, miseAPrixJugeCentimes: -5 } })).toThrow(/Mise à prix fixée par le juge/)
    expect(() => voies({ venteLot: { ...VENTE, miseAPrixJugeCentimes: 9_000_000, miseAPrixJugeLe: '18/09/2026' } })).toThrow(/AAAA-MM-JJ/)
  })

  it('la mise à prix de l’autorisation reste celle qui est votée : les contrôles de D. 1967 art. 11, I, 11° ne lisent pas celle du juge', () => {
    const sansVotee = dossierVente({ engageeLe: '2026-05-04' }, DECISION_AG, { sommesEstimeesPerduesCentimes: 120_000, miseAPrixJugeCentimes: 9_000_000 })
    expect(controlerAutorisationSaisieVente(sansVotee, CONTEXTE_AG)).toMatchObject({ autorise: false, cause: 'montants_manquants' })
    expect(() => exigerAutorisationVente(sansVotee.voiesExecution, sansVotee.decision)).toThrow(/sans mise à prix/)
    const complet = dossierVente({ engageeLe: '2026-05-04' }, DECISION_AG, AVEC_JUGE)
    expect(controlerAutorisationSaisieVente(complet, CONTEXTE_AG).cause).toBe('admise')
  })

  it('mise à prix de la vente : celle du juge si elle existe, sinon celle qui est votée', () => {
    expect(miseAPrixDeLaVente(voies({ venteLot: VENTE }).venteLot)).toEqual({ centimes: 5_000_000, source: 'votee' })
    expect(miseAPrixDeLaVente(voies({ venteLot: AVEC_JUGE }).venteLot)).toEqual({ centimes: 9_000_000, source: 'juge' })
    expect(miseAPrixDeLaVente(voies({ venteLot: { sommesEstimeesPerduesCentimes: 0 } }).venteLot)).toBeNull()
    expect(miseAPrixDeLaVente(null)).toBeNull()
  })

  it('garantie de l’enchérisseur : calculée sur la mise à prix de la vente ; sur celle du juge, la lecture reste « à confirmer »', () => {
    expect(garantieEnchereDeLaVente(voies({ venteLot: VENTE }).venteLot)).toEqual({
      garantieCentimes: 500_000,
      miseAPrixCentimes: 5_000_000,
      source: 'votee',
      aConfirmer: false,
    })
    expect(garantieEnchereDeLaVente(voies({ venteLot: AVEC_JUGE }).venteLot)).toEqual({
      garantieCentimes: 900_000,
      miseAPrixCentimes: 9_000_000,
      source: 'juge',
      aConfirmer: true,
    })
    // plancher de 3 000 € inchangé
    expect(garantieEnchereDeLaVente(voies({ venteLot: { ...VENTE, miseAPrixJugeCentimes: 1_000_000 } }).venteLot)?.garantieCentimes).toBe(
      GARANTIE_ENCHERE_MINIMUM_CENTIMES,
    )
    expect(garantieEnchereDeLaVente(null)).toBeNull()
  })

  it('l’alerte « mise à prix nulle » (F48) porte sur la mise à prix votée : c’est elle qui vaut pour l’adjudication d’office', () => {
    const voteeNulle = voies({ venteLot: { miseAPrixCentimes: 0, sommesEstimeesPerduesCentimes: 0, miseAPrixJugeCentimes: 9_000_000 } })
    expect(controlerMontantsVenteLot(voteeNulle).map((a) => a.code)).toEqual(['mise_a_prix_nulle'])
  })

  it('la date de la décision du juge est un constat : datée après aujourd’hui, elle est signalée', () => {
    const dossier = {
      dateOuverture: '2026-01-15',
      jalons: { jugement: '2026-03-01' },
      voiesExecution: voies({ venteLot: { ...VENTE, miseAPrixJugeCentimes: 9_000_000, miseAPrixJugeLe: '2027-02-01' } }),
    }
    expect(controlerDatesVoiesExecution(dossier, AUJOURDHUI)).toMatchObject([
      { code: 'date_non_plausible', champ: 'miseAPrixJugeLe', nature: 'future', message: "Mise à prix fixée par le juge datée du 01/02/2027, après aujourd'hui." },
    ])
  })
})

describe('voies d’exécution — garantie de l’enchérisseur et hypothèque', () => {
  it('garantie : 10 % de la mise à prix, au moins 3 000 € (CPCE R. 322-41), arrondie au centime supérieur', () => {
    expect(GARANTIE_ENCHERE_MINIMUM_CENTIMES).toBe(300_000)
    expect(garantieEnchereCentimes(10_000_000)).toBe(1_000_000)
    expect(garantieEnchereCentimes(1_000_000)).toBe(300_000)
    expect(garantieEnchereCentimes(3_000_005)).toBe(300_001)
    expect(() => garantieEnchereCentimes(-1)).toThrow(/Mise à prix/)
  })

  it('postes exigibles depuis plus de cinq ans à l’inscription : exclus de l’hypothèque (L. 1965 art. 19, al. 4)', () => {
    const postes = [
      { id: 'p-1', exigibilite: '2021-03-09' },
      { id: 'p-2', exigibilite: '2021-03-10' },
      { id: 'p-3', exigibilite: '2025-10-01' },
    ]
    expect(postesHorsInscriptionHypotheque('2026-03-10', postes)).toEqual(['p-1'])
  })

  it('cinq ans de date à date : une inscription un 29 février exclut le poste exigible le 28 février cinq ans plus tôt', () => {
    const postes = [
      { id: 'a', exigibilite: '2023-02-28' },
      { id: 'b', exigibilite: '2023-02-27' },
    ]
    expect(postesHorsInscriptionHypotheque('2028-02-28', postes)).toEqual(['b'])
    expect(postesHorsInscriptionHypotheque('2028-02-29', postes)).toEqual(['a', 'b'])
    expect(postesHorsInscriptionHypotheque('2029-02-28', [{ id: 'c', exigibilite: '2024-02-29' }])).toEqual([])
    expect(postesHorsInscriptionHypotheque('2029-03-01', [{ id: 'c', exigibilite: '2024-02-29' }])).toEqual(['c'])
  })

  it('refuse une date d’inscription ou une exigibilité invalide', () => {
    const postes = [{ id: 'p-1', exigibilite: '2021-03-09' }]
    expect(() => postesHorsInscriptionHypotheque('2026-02-30', postes)).toThrow(/inscription/)
    expect(() => postesHorsInscriptionHypotheque('2026-03-10', [{ id: 'p-4', exigibilite: 'x' }])).toThrow(/p-4/)
  })
})

describe('voies d’exécution — en-têtes : sources et points ouverts', () => {
  // Les lignes de commentaire sont recollées : une phrase de l'en-tête peut courir sur plusieurs lignes.
  const lire = (fichier: string) =>
    readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', fichier), 'utf8').replaceAll(
      /\r?\n\s*\*\s*/g,
      ' ',
    )
  const source = lire('contentieux-voies-execution.ts')

  it('cite les textes du bilan : art. 55, al. 1 et 3, art. 11, I, 11°, L. 322-6', () => {
    expect(source).toMatch(/D\. 1967 art\. 55, al\. 1/)
    expect(source).toMatch(/« à l'exception de la saisie en vue de la vente d'un lot »/)
    expect(source).toMatch(/D\. 1967 art\. 11, I, 11°/)
    expect(source).toMatch(/CPCE art\. L\. 322-6/)
    expect(source).toMatch(/manque dans Gestéam/)
  })

  it('la question 🔴 du zéro euro est fermée (F48) ; celles de la majorité, des montants de l’administrateur provisoire et du plafond de l’hypothèque aussi (J67)', () => {
    const nonEtabli = source.slice(source.indexOf('🔴 Non établi'), source.indexOf('Branchements à faire plus tard'))
    expect(nonEtabli).not.toMatch(/égales à 0 € sont-elles admises/)
    const decisions3011 = source.slice(source.indexOf('Décisions du 30/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions3011).toMatch(/F48 \(question 6 fermée\) : 0 € est accepté pour les sommes estimées définitivement perdues, sans alerte/)
    expect(decisions3011).toMatch(/0 € est accepté aussi pour la mise à prix, avec une alerte non bloquante/)
    expect(decisions3011).toMatch(/controlerMontantsVenteLot/)
    expect(decisions3011).toMatch(/CPCE art\. L\. 322-6 \(en vigueur depuis le 01\/06\/2012\)/)
    expect(decisions3011).toMatch(/aucun minimum/)
    expect(nonEtabli).not.toMatch(/ 1\. \(Frédéric ou le référent métier\) La décision qui autorise la saisie/)
    expect(nonEtabli).not.toMatch(/ 2\. \(Frédéric\) L'administrateur provisoire/)
    expect(nonEtabli).not.toMatch(/ 4\. \(Frédéric\) Quel plafond/)
    expect(source).not.toMatch(/🔴 [1249]\b/)
    expect(source).not.toMatch(/MAJORITE_A_CONFIRMER|majoriteADouter/)
  })

  it('rubrique « Décisions du 17/11/2026 » : J67, R43 à R47, avec les textes relus', () => {
    const decisions1711 = source.slice(source.indexOf('Décisions du 17/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions1711).toMatch(/J67, R43 \(question 9 fermée\) : /)
    expect(decisions1711).toMatch(/Cass\. com\., 17\/01\/2024, n° 22-20\.185/)
    expect(decisions1711).toMatch(/Cass\. 2e civ\., avis du 05\/03\/2026, n° 25-70\.021/)
    expect(decisions1711).toMatch(/J67, R44 \(question 1 fermée\) : /)
    expect(decisions1711).toMatch(/Cass\. 3e civ\., 15\/02\/2006, n° 04-20\.261/)
    expect(decisions1711).toMatch(/J67, R45 \(question 2 fermée\) : /)
    expect(decisions1711).toMatch(/règle de VitFix/)
    expect(decisions1711).toMatch(/J67, R46 \(question 4 fermée\) : /)
    expect(decisions1711).toMatch(/C\. civ\. art\. 2402, 3°/)
    expect(decisions1711).toMatch(/ventes de lots/)
    expect(decisions1711).toMatch(/J67, R47 : /)
    expect(decisions1711).toMatch(/controlerDecisionSouscriptionAssurance/)
    expect(decisions1711).toMatch(/lu(s)? (sur Légifrance )?le 17\/11\/2026/)
    const branchements = source.slice(source.indexOf('Branchements à faire plus tard'), source.indexOf('Référentiel des saisies (tenu à part du point 29)'))
    expect(branchements).toMatch(/hypothèque spéciale de C\. civ\. art\. 2402, 3° \(J67, R46\)/)
    expect(branchements).toMatch(/décision de souscription \(J67, R47\)/)
  })

  it('rubrique « Décisions du 03/11/2026 » : J33, J35 et J36 inscrites, J35 et J36 confirmées le 06/11/2026 ; questions 3 et 5 fermées', () => {
    const decisions = source.slice(source.indexOf('Décisions du 03/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions).toMatch(/J33/)
    expect(decisions).toMatch(/C\. civ\. art\. 1343-5/)
    expect(decisions).toMatch(/J35 \(confirmée le 06\/11\/2026\)/)
    expect(decisions).toMatch(/controlerAutorisationActionEnJustice/)
    expect(decisions).toMatch(/D\. 2025-1292, art\. 12/)
    expect(decisions).toMatch(/recharge normale des véhicules électriques \(CCH art\. R\. 113-8\)/)
    expect(decisions).toMatch(/29-1 A et 29-1 de la loi du 10 juillet 1965 ou du premier alinéa de CCH art\. L\. 615-6/)
    expect(source).not.toMatch(/04\/11\/2026/)
    expect(decisions).toMatch(/Contestation d'assemblée.*L\. 1965 art\. 42, al\. 2/)
    expect(decisions).not.toMatch(/les mesures conservatoires, les demandes qui relèvent des pouvoirs du juge des référés et la défense aux actions intentées contre le syndicat n'en demandent pas \(al\. 3\), ce que/)
    expect(decisions).toMatch(/J36 \(confirmée le 06\/11\/2026\)/)
    expect(decisions).toMatch(/audience d'orientation \(CPCE R\. 322-15\)/)
    expect(decisions).toMatch(/commandement de payer valant saisie \(CPCE R\. 321-1\)/)
    const nonEtabli = source.slice(source.indexOf('🔴 Non établi'))
    expect(nonEtabli).not.toMatch(/se saisit-elle sans que la case Saisie/)
    expect(nonEtabli).not.toMatch(/dates fixées à l'avance ou constats/)
    // questions 3 et 5 tranchées (J35, J36), puis 1, 2, 4 et 9 (J67) : retirées de la liste 🔴, sans renuméroter les autres
    expect(nonEtabli).not.toMatch(/3\. Tranchée le 03\/11\/2026/)
    expect(nonEtabli).not.toMatch(/5\. Tranchée le 03\/11\/2026/)
    expect(nonEtabli).not.toMatch(/ 6\. /)
    expect(nonEtabli).not.toMatch(/ 7\. /)
    const decisions3011 = source.slice(source.indexOf('Décisions du 30/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions3011).toMatch(/F49 \(question 7 fermée\) : champ facultatif « mise à prix fixée par le juge »/)
    expect(decisions3011).toMatch(/La mise à prix votée reste celle de l'autorisation \(D\. 1967 art\. 11, I, 11°/)
    expect(decisions3011).toMatch(/le poursuivant ne peut être déclaré adjudicataire que pour la mise à prix initiale/)
    expect(decisions3011).toMatch(/miseAPrixDeLaVente/)
    expect(decisions3011).toMatch(/garantieEnchereDeLaVente/)
    expect(decisions3011).toMatch(/CPCE R\. 322-41, relu sur Légifrance le 02\/12\/2026 : en vigueur depuis le 01\/06\/2012/)
    expect(decisions3011).not.toMatch(/R\. 322-41, non relu/)
    expect(decisions3011).toMatch(/🔴 lecture à confirmer par le référent métier/)
    expect(decisions3011).toMatch(/L'affichage des deux montants relève de l'écran \(non codé\)/)
    expect(nonEtabli).not.toMatch(/ 8\. /)
    expect(decisions3011).toMatch(/F50 \(question 8 fermée\) : les libellés de Gestéam restent à l'écran, avec la désignation du code à côté/)
    expect(decisions3011).toMatch(/Dans les courriers et les actes produits par VitFix, la désignation du code est employée \(designationSaisie\)/)
    expect(decisions3011).toMatch(/« La saisie et la cession des rémunérations »/)
    expect(decisions3011).toMatch(/aucun gabarit de courrier ni acte ne nomme une saisie/)
    const liste = source.slice(source.indexOf('🔴 Non établi'), source.indexOf('Branchements à faire plus tard'))
    expect(liste).toMatch(/toutes les questions numérotées sont fermées/)
    expect(liste).not.toMatch(/ \d\. \(/)
    expect(source).not.toMatch(/case « Échéancier » est conservée sans effet/)
  })

  it('rubrique « Décisions du 06/11/2026 » : J45 (contestation d’assemblée) et confirmation de J35 et J36 ; plus aucune marque « à confirmer » de ces décisions', () => {
    const decisions0611 = source.slice(source.indexOf('Décisions du 06/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions0611).toMatch(/J45 \(contestation d'assemblée, point 56, suite de J35\) : /)
    expect(decisions0611).toMatch(/action intentée contre le syndicat/)
    expect(decisions0611).toMatch(/s'y défend sans autorisation de l'assemblée \(D\. 1967 art\. 55, al\. 3\)/)
    expect(decisions0611).toMatch(/controlerAutorisationActionEnJustice rend la cause « non_requise »/)
    expect(decisions0611).toMatch(/J35 et J36 confirmées/)
    expect(decisions0611).toMatch(/mise à prix sans la case Saisie immobilière/)
    expect(decisions0611).toMatch(/audience d'orientation, CPCE R\. 322-15/)
    expect(decisions0611).toMatch(/commandement valant saisie, CPCE R\. 321-1/)
    // les marques tranchées disparaissent partout dans le module
    expect(source).not.toMatch(/interprétation à confirmer/)
    expect(source).not.toMatch(/à confirmer avec J35/)
    expect(source).not.toMatch(/J3[56], 🔵 à confirmer/)
    expect(source).not.toMatch(/décision J35, 🔵 à confirmer/)
    expect(source).not.toMatch(/Déduit \(🔵\), à confirmer/)
    // l'admission d'une action hors recouvrement reste à confirmer pour une autre raison : l'antériorité non contrôlée
    expect(source).toMatch(/Toute admission est à confirmer : l'antériorité de la décision à l'introduction de l'action n'est pas contrôlée/)
  })

  it('cite l’art. 62-7 (avis du conseil syndical, mode de financement) et le titre exécutoire de la saisie immobilière', () => {
    expect(source).toMatch(/D\. 1967 art\. 62-7/)
    expect(source).toMatch(/recueille, sauf urgence, l'avis du conseil syndical/)
    expect(source).not.toMatch(/décide seul/)
    expect(source).toMatch(/CPCE art\. L\. 311-2/)
    expect(source).toMatch(/en vigueur à la date de la décision/)
  })

  it('rubrique « Décisions du 06/11/2026 » : J43, art. 1343-5 relu sur Légifrance le 06/11/2026, gravité justifiée', () => {
    const decisions0611 = source.slice(source.indexOf('Décisions du 06/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions0611).toMatch(/J43 : /)
    expect(decisions0611).toMatch(/relu sur Légifrance le 06\/11\/2026/)
    expect(decisions0611).toMatch(/En vigueur au 06\/11\/2026/)
    expect(decisions0611).toMatch(/ordonnance n° 2016-131 du 10 février 2016, art\. 3/)
    expect(decisions0611).toContain("« La décision du juge suspend les procédures d'exécution qui auraient été engagées par le créancier. »")
    expect(decisions0611).toMatch(/controlerExecutionSousEcheancierDuJuge/)
    expect(decisions0611).toMatch(/Gravité : avertissement, non bloquant/)
    // Les raisons du choix de la gravité : plus qu'une information, pas un refus (renvoi à J2), la case ne date rien.
    expect(decisions0611).toMatch(/Plus qu'une information : la mesure engagée est suspendue par la décision du juge \(al\. 4\)/)
    expect(decisions0611).toMatch(/Pas un refus : la suspension est l'effet de cette décision, non d'un contrôle de VitFix/)
    expect(decisions0611).toMatch(/comme J2 : une donnée fausse vaut moins qu'une donnée incomplète et signalée/)
    expect(decisions0611).toMatch(/la case ne porte ni la date de la décision ni les délais accordés/)
    // Question 9 (suite de J43, jalon « Commandement ») : fermée par J67, R43, le commandement est signalé aussi.
    const nonEtabli = source.slice(source.indexOf('🔴 Non établi'), source.indexOf('Branchements à faire plus tard'))
    expect(nonEtabli).not.toMatch(/9\. \(Frédéric ou le référent métier, suite de J43\) Le jalon « Commandement » du dossier/)
    expect(source).not.toMatch(/VitFix : non, seules les mesures du bloc Voie d'exécution \(executionEngagee\)/)
  })

  it('J43 : l’alerte, produite par aucun flux existant, figure dans les « Branchements à faire plus tard »', () => {
    const branchements = source.slice(source.indexOf('Branchements à faire plus tard'), source.indexOf('Référentiel des saisies (tenu à part du point 29)'))
    expect(branchements).toMatch(/controlerExecutionSousEcheancierDuJuge \(J43\)/)
    expect(branchements).toMatch(/qu'aucun flux n'appelle encore : à produire dans le suivi « à faire » et la fiche du contentieux \(écran : Frédéric\)/)
  })

  it('rubrique « Décisions du 30/11/2026 » : F46, textes du surendettement relus sur Légifrance le 02/12/2026, gravité de l’avertissement', () => {
    const decisions3011 = source.slice(source.indexOf('Décisions du 30/11/2026'), source.indexOf('🔵 Déduit :'))
    expect(decisions3011).toMatch(/F46 : /)
    expect(decisions3011).toMatch(/controlerExecutionSousSurendettement/)
    expect(decisions3011).toMatch(/suspensionSurendettement/)
    expect(decisions3011).toMatch(/C\. consom\. art\. L\. 722-2 \(en vigueur depuis le 01\/07\/2016\)/)
    expect(decisions3011).toMatch(/L\. 722-3 \(en vigueur depuis le 01\/01\/2018\)/)
    expect(decisions3011).toMatch(/L\. 722-4/)
    expect(decisions3011).toMatch(/L\. 722-5 \(version en vigueur depuis le 20\/11\/2026, ordonnance n° 2025-1154, art\. 3\)/)
    // la version précédente visait déjà les découverts : l'ordonnance ne change que le renvoi
    expect(decisions3011).toMatch(/cette ordonnance n'y change que le renvoi aux découverts de l'art\. L\. 311-1 \(12° et 13° au lieu de 10° et 11°\)/)
    expect(decisions3011).toMatch(/version précédente, en vigueur du 01\/01\/2020 au 20\/11\/2026, relue le même jour/)
    expect(decisions3011).toMatch(/L\. 722-6 à L\. 722-9/)
    expect(decisions3011).toMatch(/relus sur Légifrance le 02\/12\/2026/)
    expect(decisions3011).toMatch(/avertissement non bloquant, comme J43/)
    expect(decisions3011).toMatch(/l'expulsion n'est pas nommée parmi les mesures/)
    expect(decisions3011).toMatch(/le dernier jour des deux ans est compté dans la suspension/)
    expect(decisions3011).toMatch(/🔴 À confirmer par le référent métier : L\. 722-5, al\. 1, se termine par « elles emportent aussi interdiction de prendre toute garantie ou sûreté »/)
    expect(decisions3011).toMatch(/controlerHypothequeSousSurendettement/)
  })

  it('l’en-tête de contentieux.ts renvoie au point 56', () => {
    const contentieux = lire('contentieux.ts')
    expect(contentieux).toMatch(/Point 56 du bilan Gestéam/)
    expect(contentieux).toMatch(/contentieux-voies-execution\.ts/)
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CONSIGNE_ECHEANCIER_IMPAYE,
  GROUPES_RELANCE,
  JALONS_PROCEDURE,
  SOURCES_ECHEANCIER,
  STADES_RELANCE,
  controlerChronologieContentieux,
  controlerPlausibiliteDatesContentieux,
  creerDossierContentieux,
  echeanceImpayeeASignaler,
  echeancierActif,
  echeancierDuContentieux,
  etapeRecouvrementContentieux,
  phaseSuggeree,
  relanceDepuisEtape,
  relanceDuContentieux,
  type SaisieContentieux,
} from '@/lib/administrateur-judiciaire/domain/contentieux'
import { creerVoiesExecution } from '@/lib/administrateur-judiciaire/domain/contentieux-voies-execution'
import {
  ORIGINES_ECHEANCIER,
  TOLERANCE_ECHEANCIER_IMPAYE_JOURS,
  controlerEcheancier,
  genererEcheancier,
  premiereEcheanceImpayee,
  suivreEcheancier,
} from '@/lib/administrateur-judiciaire/domain/decompte-contentieux'
import { DELAIS_SUIVI_CONTENTIEUX, depuisContentieux } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'

/**
 * Contentieux (cartographie Gestéam, tranches 20, 27 et 28) : dossier, intervenants (huissier, avocat, expert),
 * jalons de procédure datés, phase, lien avec le recouvrement et les stades / groupes de relance.
 * - Type et phase : référentiels Gestéam existants (TYPE_CONTENTIEUX, PHASE_CONTENTIEUX). La Particularité de Gestéam
 *   n'est pas reprise (décision J44 du 06/11/2026).
 * - La phase est SAISIE ; VitFix en SUGGÈRE une d'après les faits datés et signale l'écart, sans l'écraser.
 */

const saisie = (surcharge: Partial<SaisieContentieux> = {}): SaisieContentieux => ({
  coproprieteId: 'copro-1',
  type: 'Recouvrement de charges/loyer',
  phase: 'Ouverture',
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

describe('contentieux — référentiels et création', () => {
  it('reprend les huit jalons de procédure de la fiche Gestéam, dans l’ordre de la fiche', () => {
    expect(JALONS_PROCEDURE.map((j) => j.libelle)).toEqual([
      'Mise en demeure',
      'Commandement',
      'Référé',
      'Assignation',
      'Audience',
      'Ordonnance',
      'Jugement',
      'Signification',
    ])
  })

  it('reprend les stades et groupes de relance de Gestéam (tranche 27)', () => {
    expect(STADES_RELANCE.map((s) => `${s.code} ${s.libelle}`)).toEqual([
      '0 Compte à jour',
      '1 1re relance',
      '2 Mise en demeure',
      '3 Relance après mise en demeure',
      '9 Dossier contentieux',
    ])
    expect(GROUPES_RELANCE.map((g) => `${g.code} ${g.libelle}`)).toEqual([
      '0 Relance',
      '1 Prélèvement',
      '6 Protocole d’accord',
      '9 Contentieux',
    ])
  })

  it('crée un dossier valide', () => {
    expect(creerDossierContentieux(saisie({ objet: '  Charges  impayées ' })).objet).toBe('Charges impayées')
  })

  it('J44 : la Particularité du contentieux est supprimée : le dossier se crée sans elle et n’en porte aucune', async () => {
    const dossier = creerDossierContentieux(saisie())
    expect(dossier).not.toHaveProperty('particularite')
    const exportsDuModule = await import('@/lib/administrateur-judiciaire/domain/contentieux')
    expect(exportsDuModule).not.toHaveProperty('particulariteSuggeree')
  })

  it('refuse type ou phase inconnus, une date invalide, un montant non entier', () => {
    expect(() => creerDossierContentieux(saisie({ type: 'Litige' as never }))).toThrow(/type/i)
    expect(() => creerDossierContentieux(saisie({ phase: 'Audience' as never }))).toThrow(/phase/i)
    expect(() => creerDossierContentieux(saisie({ jalons: { jugement: '12/03/2026' } }))).toThrow(/date/i)
    expect(() => creerDossierContentieux(saisie({ montantDemandeCentimes: 12.5 }))).toThrow(/montant/i)
    expect(() => creerDossierContentieux(saisie({ jalons: { plaidoirie: '2026-03-12' } as never }))).toThrow(/jalon/i)
  })
})

describe('contentieux — chronologie de la procédure', () => {
  it('aucune anomalie pour une procédure dans l’ordre', () => {
    const dossier = creerDossierContentieux(
      saisie({
        jalons: {
          miseEnDemeure: '2026-02-01',
          assignation: '2026-04-10',
          audience: '2026-06-05',
          jugement: '2026-07-01',
          signification: '2026-07-20',
          commandement: '2026-08-10',
        },
      }),
    )
    expect(controlerChronologieContentieux(dossier)).toEqual([])
  })

  it('signale un jugement avant l’audience et une signification avant le jugement', () => {
    const dossier = creerDossierContentieux(
      saisie({ jalons: { audience: '2026-06-05', jugement: '2026-05-01', signification: '2026-04-20' } }),
    )
    expect(controlerChronologieContentieux(dossier).map((a) => a.jalon)).toEqual(['jugement', 'signification'])
  })

  it('signale une transmission à l’huissier avant l’ouverture du dossier', () => {
    const dossier = creerDossierContentieux(
      saisie({ intervenants: { ...saisie().intervenants, huissier: { nom: 'Étude', reference: null, transmisLe: '2026-01-02' } } }),
    )
    expect(controlerChronologieContentieux(dossier).map((a) => a.jalon)).toEqual(['huissier'])
  })
})

describe('contentieux — phase suggérée d’après les faits datés', () => {
  const avec = (surcharge: Partial<SaisieContentieux>) => creerDossierContentieux(saisie(surcharge))
  const transmis = (role: 'huissier' | 'avocat') => ({
    intervenants: { ...saisie().intervenants, [role]: { nom: 'X', reference: null, transmisLe: '2026-03-01' } },
  })

  it.each([
    [{}, 'Ouverture'],
    [{ jalons: { miseEnDemeure: '2026-02-01' } }, 'Mise en demeure'],
    [{ jalons: { miseEnDemeure: '2026-02-01' }, ...transmis('huissier') }, "Transmis à l'huissier"],
    [{ jalons: { miseEnDemeure: '2026-02-01' }, ...transmis('avocat') }, "Transmis à l'avocat"],
    [{ jalons: { assignation: '2026-04-10' } }, 'Procédure Judiciaire'],
    [{ jalons: { jugement: '2026-07-01', commandement: '2026-08-10' } }, 'Exécution en cours'],
    [{ dateCloture: '2026-09-01' }, 'Clos'],
  ] as const)('%o → %s', (surcharge, phase) => {
    expect(phaseSuggeree(avec(surcharge as Partial<SaisieContentieux>)).phase).toBe(phase)
  })

  it('signale l’écart avec la phase saisie, sans l’écraser', () => {
    const dossier = avec({ phase: 'Mise en demeure', jalons: { assignation: '2026-04-10' } })
    expect(phaseSuggeree(dossier)).toEqual({ phase: 'Procédure Judiciaire', ecart: true })
    expect(dossier.phase).toBe('Mise en demeure')
  })

  it('« Règlement amiable » ou « Déclaration Assurance » saisis restent valables tant qu’aucun fait postérieur n’existe', () => {
    expect(phaseSuggeree(avec({ phase: 'Règlement amiable', jalons: { miseEnDemeure: '2026-02-01' } }))).toEqual({
      phase: 'Règlement amiable',
      ecart: false,
    })
    expect(phaseSuggeree(avec({ phase: 'Déclaration Assurance', type: 'Garantie décennale' }))).toEqual({
      phase: 'Déclaration Assurance',
      ecart: false,
    })
  })

  /**
   * Décision du 30/11/2026 (questions produit, F47) : sur un dossier « Recouvrement de charges/loyer », « Couverture
   * impayés » cochée et « Déclaré le » daté font PROPOSER « Déclaration Assurance », si la phase déduite des autres faits
   * vient avant dans la liste Gestéam ; jamais à la place d'une phase plus avancée ; rien pour les autres types.
   */
  describe('F47 — « Déclaration Assurance » proposée d’après la déclaration à l’assureur impayés', () => {
    const declaree = { couverture: true, declareLe: '2026-03-10', sinistreId: null }

    it.each([
      ['Ouverture', {}],
      ['Mise en demeure', { jalons: { miseEnDemeure: '2026-02-01' } }],
      ["Transmis à l'huissier", { jalons: { miseEnDemeure: '2026-02-01' }, ...transmis('huissier') }],
      ["Transmis à l'avocat", { jalons: { miseEnDemeure: '2026-02-01' }, ...transmis('avocat') }],
    ] as const)('phase des autres faits « %s » : « Déclaration Assurance » est proposée', (phaseDesAutresFaits, surcharge) => {
      const sans = avec(surcharge as Partial<SaisieContentieux>)
      expect(phaseSuggeree(sans).phase).toBe(phaseDesAutresFaits)
      const dossier = avec({ ...(surcharge as Partial<SaisieContentieux>), assuranceImpayes: declaree })
      expect(phaseSuggeree(dossier)).toEqual({ phase: 'Déclaration Assurance', ecart: true })
      // suggestion seulement : la phase saisie reste celle du gestionnaire
      expect(dossier.phase).toBe('Ouverture')
    })

    it.each([
      ['Procédure Judiciaire', { jalons: { assignation: '2026-04-10' } }],
      ['Exécution en cours', { jalons: { jugement: '2026-07-01', commandement: '2026-08-10' } }],
      ['Clos', { dateCloture: '2026-09-01' }],
    ] as const)('jamais à la place d’une phase plus avancée (« %s »)', (phase, surcharge) => {
      expect(phaseSuggeree(avec({ ...(surcharge as Partial<SaisieContentieux>), assuranceImpayes: declaree })).phase).toBe(phase)
    })

    it('les trois conditions sont nécessaires : couverture cochée, « Déclaré le » daté, dossier de recouvrement', () => {
      expect(phaseSuggeree(avec({ assuranceImpayes: { couverture: false, declareLe: '2026-03-10', sinistreId: null } })).phase).toBe('Ouverture')
      expect(phaseSuggeree(avec({ assuranceImpayes: { couverture: true, declareLe: null, sinistreId: 'S-1' } })).phase).toBe('Ouverture')
      expect(phaseSuggeree(avec({ type: 'Garantie décennale', assuranceImpayes: declaree })).phase).toBe('Ouverture')
      expect(phaseSuggeree(avec({})).phase).toBe('Ouverture')
    })

    it('la phase saisie « Déclaration Assurance » concorde alors avec la suggestion (aucun écart)', () => {
      const dossier = avec({ phase: 'Déclaration Assurance', jalons: { miseEnDemeure: '2026-02-01' }, assuranceImpayes: declaree })
      expect(phaseSuggeree(dossier)).toEqual({ phase: 'Déclaration Assurance', ecart: false })
    })

    it('« Règlement amiable » reste non déductible ; saisi, il cède à la suggestion « Déclaration Assurance », qui vient après lui', () => {
      const dossier = avec({ phase: 'Règlement amiable', jalons: { miseEnDemeure: '2026-02-01' }, assuranceImpayes: declaree })
      expect(phaseSuggeree(dossier)).toEqual({ phase: 'Déclaration Assurance', ecart: true })
      expect(phaseSuggeree(avec({ jalons: { miseEnDemeure: '2026-02-01' } })).phase).not.toBe('Règlement amiable')
    })

    it('la tolérance d’une phase « Déclaration Assurance » saisie à la main reste, sans déclaration datée ni dossier de recouvrement', () => {
      expect(phaseSuggeree(avec({ phase: 'Déclaration Assurance', type: 'Garantie décennale' }))).toEqual({
        phase: 'Déclaration Assurance',
        ecart: false,
      })
      expect(phaseSuggeree(avec({ phase: 'Déclaration Assurance', jalons: { miseEnDemeure: '2026-02-01' } }))).toEqual({
        phase: 'Déclaration Assurance',
        ecart: false,
      })
    })

    it('une suggestion, pas une étape : l’étape de recouvrement et la relance ne lisent pas la déclaration à l’assureur', () => {
      const declare = avec({ assuranceImpayes: declaree })
      expect(etapeRecouvrementContentieux(declare)).toBe('amiable')
      expect(relanceDuContentieux(declare, null)).toEqual({ stade: '1', groupe: '0' })
      const enDemeure = avec({ jalons: { miseEnDemeure: '2026-02-01' }, assuranceImpayes: declaree })
      expect(etapeRecouvrementContentieux(enDemeure)).toBe('mise_en_demeure')
    })
  })
})

describe('contentieux — lien avec le recouvrement et les relances', () => {
  it('donne l’étape de recouvrement d’un dossier de charges', () => {
    const etape = (surcharge: Partial<SaisieContentieux>) => etapeRecouvrementContentieux(creerDossierContentieux(saisie(surcharge)))
    expect(etape({})).toBe('amiable')
    expect(etape({ jalons: { miseEnDemeure: '2026-02-01' } })).toBe('mise_en_demeure')
    expect(etape({ jalons: { assignation: '2026-04-10' } })).toBe('procedure')
    expect(etape({ dateCloture: '2026-09-01' })).toBe('solde')
  })

  it('n’en donne aucune pour un autre type de contentieux', () => {
    expect(etapeRecouvrementContentieux(creerDossierContentieux(saisie({ type: 'Garantie décennale' })))).toBeNull()
  })

  it('traduit l’étape en stade et groupe de relance', () => {
    expect(relanceDepuisEtape('amiable', false)).toEqual({ stade: '1', groupe: '0' })
    expect(relanceDepuisEtape('mise_en_demeure', false)).toEqual({ stade: '2', groupe: '0' })
    expect(relanceDepuisEtape('exigibilite', false)).toEqual({ stade: '3', groupe: '0' })
    expect(relanceDepuisEtape('procedure', false)).toEqual({ stade: '9', groupe: '9' })
    expect(relanceDepuisEtape('solde', false)).toEqual({ stade: '0', groupe: '0' })
  })

  it('un débiteur sous protocole d’accord (contentieux avec échéancier) passe au groupe 6', () => {
    expect(relanceDepuisEtape('procedure', true)).toEqual({ stade: '9', groupe: '6' })
  })

  it('J67, R40 : un échéancier amiable en cours ne bloque pas l’étape « exigibilite » (groupe 6, stade 3)', () => {
    expect(relanceDepuisEtape('exigibilite', true)).toEqual({ stade: '3', groupe: '6' })
  })
})

/**
 * Point 57 du bilan Gestéam : le groupe de relance 6 (protocole d'accord) se DÉDUIT de l'échéancier du débiteur
 * (decompte-contentieux.suivreEcheancier, ou case « Échéancier » : J33). La Particularité « avec / sans échéancier » de
 * Gestéam n'est pas reprise (J44). 🔵 Un échéancier reste actif tant qu'une échéance n'est pas soldée, échue ou non.
 */
describe('contentieux — échéancier actif et relance', () => {
  const echeances = genererEcheancier({ nombre: 3, tousLes: 1, unite: 'mois', premiereLe: '2026-04-05', montantCentimes: 100_000 })
  const suivi = (montantRegle: number, aujourdhui: string) =>
    suivreEcheancier(echeances, montantRegle > 0 ? [{ id: 'R1', date: '2026-04-05', montantCentimes: montantRegle }] : [], aujourdhui)
  const aVenir = suivi(0, '2026-03-01')
  const echueImpayee = suivi(100_000, '2026-05-10')
  const derniereImpayee = suivi(200_000, '2026-08-01')
  const partielle = suivi(250_000, '2026-08-01')
  const solde = suivi(300_000, '2026-08-01')
  const dossier = (surcharge: Partial<SaisieContentieux> = {}) => creerDossierContentieux(saisie(surcharge))

  it('les échéanciers de référence ont les statuts attendus', () => {
    const statuts = (s: ReturnType<typeof suivi>) => s.echeances.map((e) => e.statut)
    expect(statuts(aVenir)).toEqual(['a_venir', 'a_venir', 'a_venir'])
    expect(statuts(echueImpayee)).toEqual(['payee', 'impayee', 'a_venir'])
    expect(statuts(derniereImpayee)).toEqual(['payee', 'payee', 'impayee'])
    expect(statuts(partielle)).toEqual(['payee', 'payee', 'partielle'])
    expect(statuts(solde)).toEqual(['payee', 'payee', 'payee'])
  })

  it('un échéancier est actif tant qu’une échéance n’est pas soldée', () => {
    expect(echeancierActif(aVenir)).toBe(true)
    expect(echeancierActif(echueImpayee)).toBe(true)
    expect(echeancierActif(derniereImpayee)).toBe(true)
    expect(echeancierActif(partielle)).toBe(true)
    expect(echeancierActif(solde)).toBe(false)
  })

  it('aucun échéancier, ou un échéancier vide : inactif', () => {
    expect(echeancierActif(null)).toBe(false)
    expect(echeancierActif(undefined)).toBe(false)
    expect(echeancierActif(suivreEcheancier([], [], '2026-08-01'))).toBe(false)
  })

  it('relance du dossier : groupe 6 sous échéancier actif, sinon le groupe de l’étape', () => {
    const enProcedure = dossier({ jalons: { assignation: '2026-04-10' } })
    expect(relanceDuContentieux(enProcedure, null)).toEqual({ stade: '9', groupe: '9' })
    expect(relanceDuContentieux(enProcedure, aVenir)).toEqual({ stade: '9', groupe: '6' })
    expect(relanceDuContentieux(enProcedure, echueImpayee)).toEqual({ stade: '9', groupe: '6' })
    expect(relanceDuContentieux(enProcedure, solde)).toEqual({ stade: '9', groupe: '9' })
    expect(relanceDuContentieux(dossier(), aVenir)).toEqual({ stade: '1', groupe: '6' })
    expect(relanceDuContentieux(dossier({ dateCloture: '2026-09-01' }), aVenir)).toEqual({ stade: '0', groupe: '0' })
  })

  it('J44 : sans Particularité, la relance ne lit que l’échéancier (grille ou case « Échéancier »), comme avant', () => {
    const enProcedure = dossier({ jalons: { assignation: '2026-04-10' } })
    expect(relanceDuContentieux(enProcedure, null)).toEqual({ stade: '9', groupe: '9' })
    const caseCochee = dossier({ jalons: { assignation: '2026-04-10' }, voiesExecution: creerVoiesExecution({ caseEcheancier: true }) })
    expect(relanceDuContentieux(caseCochee, null)).toEqual({ stade: '9', groupe: '6' })
  })

  it('aucune relance pour un autre type de contentieux', () => {
    expect(relanceDuContentieux(dossier({ type: 'Garantie décennale' }), aVenir)).toBeNull()
  })

  it('F45 : le groupe 6 vaut pour toute origine d’échéancier actif ; l’origine n’est pas lue par la relance', () => {
    expect([...ORIGINES_ECHEANCIER]).toEqual(['amiable', 'accord_homologue', 'delais_grace', 'surendettement'])
    const juge = dossier({ jalons: { assignation: '2026-02-10', jugement: '2026-03-20' } })
    for (const origine of ORIGINES_ECHEANCIER) {
      // la décision qualifie la grille (contrôles propres à l'origine) ; la relance ne reçoit que la grille
      expect(controlerEcheancier(echeances, { origine, decideLe: '2026-03-20', contradictoire: true })).toEqual([])
      expect(relanceDuContentieux(juge, aVenir)).toEqual({ stade: '9', groupe: '6' })
      expect(echeancierDuContentieux(juge, aVenir)).toEqual({ actif: true, source: 'grille', grilleActive: true })
    }
  })

  /**
   * Décision J33 (03/11/2026) : la case « Échéancier » du bloc Voie d'exécution désigne l'échéancier fixé par
   * décision du juge (délais de grâce, C. civ. art. 1343-5). Cochée, elle rend l'échéancier actif, source « décision du
   * juge » ; la grille du bloc Échéancier reste lue comme avant.
   */
  describe('J33 — case « Échéancier » : échéancier fixé par décision du juge', () => {
    const avecCase = (surcharge: Partial<SaisieContentieux> = {}) =>
      dossier({ voiesExecution: creerVoiesExecution({ caseEcheancier: true }), ...surcharge })
    const enProcedure = { jalons: { assignation: '2026-02-10', jugement: '2026-03-20' } }

    it('sans case ni grille active : aucun échéancier ; grille seule : actif, source « grille »', () => {
      expect(echeancierDuContentieux(dossier(), null)).toEqual({ actif: false, source: null, grilleActive: false })
      expect(echeancierDuContentieux(dossier(), solde)).toEqual({ actif: false, source: null, grilleActive: false })
      expect(echeancierDuContentieux(dossier(), aVenir)).toEqual({ actif: true, source: 'grille', grilleActive: true })
      const caseDecochee = dossier({ voiesExecution: creerVoiesExecution({ caseEcheancier: false }) })
      expect(echeancierDuContentieux(caseDecochee, echueImpayee)).toEqual({ actif: true, source: 'grille', grilleActive: true })
    })

    it('case cochée : échéancier actif, source « décision du juge », avec ou sans grille', () => {
      expect(echeancierDuContentieux(avecCase(), null)).toEqual({ actif: true, source: 'decision_du_juge', grilleActive: false })
      expect(echeancierDuContentieux(avecCase(), aVenir)).toEqual({ actif: true, source: 'decision_du_juge', grilleActive: true })
      expect(SOURCES_ECHEANCIER.decision_du_juge).toMatch(/délais de grâce, C\. civ\. art\. 1343-5/)
    })

    it('🔵 conséquence sur la grille existante : cochée, la case garde l’échéancier actif même grille soldée', () => {
      expect(echeancierDuContentieux(avecCase(), solde)).toEqual({ actif: true, source: 'decision_du_juge', grilleActive: false })
      expect(echeancierActif(solde)).toBe(false)
    })

    it('la case donne le groupe 6, sans grille ou grille soldée, sans passer par une Particularité (J44)', () => {
      expect(relanceDuContentieux(avecCase(enProcedure), null)).toEqual({ stade: '9', groupe: '6' })
      expect(relanceDuContentieux(avecCase(enProcedure), solde)).toEqual({ stade: '9', groupe: '6' })
      expect(relanceDuContentieux(dossier(enProcedure), solde)).toEqual({ stade: '9', groupe: '9' })
    })

    it('la case n’est pas une mesure d’exécution : la phase suggérée n’en dépend pas', () => {
      expect(phaseSuggeree(avecCase(enProcedure))).toEqual(phaseSuggeree(dossier(enProcedure)))
    })
  })
})

/**
 * Décision du 30/11/2026 (questions produit, F44) : le débiteur reste au groupe 6 tant que le gestionnaire n'a pas dénoncé
 * l'échéancier ; l'alerte « échéancier impayé » reste produite dès le lendemain de l'échéance, avec un libellé complété ;
 * fait daté « échéancier dénoncé le » : à cette date, l'échéancier cesse d'être actif et le groupe redevient 0 ou 9 ;
 * délai de tolérance avant l'alerte : réglage du cabinet, 0 jour par défaut (ce n'est pas un délai légal).
 */
describe('F44 — échéance impayée, échéancier dénoncé, tolérance avant l’alerte', () => {
  const echeances = genererEcheancier({ nombre: 3, tousLes: 1, unite: 'mois', premiereLe: '2026-04-05', montantCentimes: 100_000 })
  const reglement = [{ id: 'R1', date: '2026-04-05', montantCentimes: 100_000 }]
  const suiviAu = (aujourdhui: string) => suivreEcheancier(echeances, reglement, aujourdhui)
  const dossier = (surcharge: Partial<SaisieContentieux> = {}) => creerDossierContentieux(saisie(surcharge))
  const DENONCE_LE = '2026-06-10'
  const VEILLE = '2026-06-09'

  it('une échéance échue et impayée laisse le débiteur au groupe 6 tant que l’échéancier n’est pas dénoncé', () => {
    const suivi = suiviAu('2026-05-10')
    expect(suivi.echeances.map((e) => e.statut)).toEqual(['payee', 'impayee', 'a_venir'])
    expect(echeancierActif(suivi)).toBe(true)
    expect(relanceDuContentieux(dossier({ jalons: { assignation: '2026-02-10' } }), suivi, '2026-05-10')).toEqual({ stade: '9', groupe: '6' })
    expect(relanceDuContentieux(dossier(), suivi, '2026-05-10')).toEqual({ stade: '1', groupe: '6' })
  })

  it('« échéancier dénoncé le » : la veille, l’échéancier est encore actif (groupe 6)', () => {
    const denonce = dossier({ jalons: { assignation: '2026-02-10' }, echeancierDenonceLe: DENONCE_LE })
    expect(echeancierDuContentieux(denonce, suiviAu(VEILLE), VEILLE)).toEqual({ actif: true, source: 'grille', grilleActive: true })
    expect(relanceDuContentieux(denonce, suiviAu(VEILLE), VEILLE)).toEqual({ stade: '9', groupe: '6' })
  })

  it('« échéancier dénoncé le » : le jour même, il cesse d’être actif ; le groupe redevient 9 en procédure, 0 avant', () => {
    const enProcedure = dossier({ jalons: { assignation: '2026-02-10' }, echeancierDenonceLe: DENONCE_LE })
    expect(echeancierDuContentieux(enProcedure, suiviAu(DENONCE_LE), DENONCE_LE)).toEqual({
      actif: false,
      source: null,
      grilleActive: true,
      denonceLe: DENONCE_LE,
    })
    expect(relanceDuContentieux(enProcedure, suiviAu(DENONCE_LE), DENONCE_LE)).toEqual({ stade: '9', groupe: '9' })
    const amiable = dossier({ echeancierDenonceLe: DENONCE_LE })
    expect(relanceDuContentieux(amiable, suiviAu(DENONCE_LE), DENONCE_LE)).toEqual({ stade: '1', groupe: '0' })
    const enDemeure = dossier({ jalons: { miseEnDemeure: '2026-02-01' }, echeancierDenonceLe: DENONCE_LE })
    expect(relanceDuContentieux(enDemeure, suiviAu('2026-07-01'), '2026-07-01')).toEqual({ stade: '2', groupe: '0' })
  })

  it('sans date du jour, un échéancier daté « dénoncé le » est lu comme dénoncé (fait accompli, comme les jalons)', () => {
    const denonce = dossier({ jalons: { assignation: '2026-02-10' }, echeancierDenonceLe: DENONCE_LE })
    expect(echeancierDuContentieux(denonce, suiviAu(VEILLE)).actif).toBe(false)
    expect(relanceDuContentieux(denonce, suiviAu(VEILLE))).toEqual({ stade: '9', groupe: '9' })
  })

  it('la dénonciation vaut aussi pour l’échéancier fixé par décision du juge (case « Échéancier », J33)', () => {
    const caseCochee = dossier({
      jalons: { assignation: '2026-02-10' },
      voiesExecution: creerVoiesExecution({ caseEcheancier: true }),
      echeancierDenonceLe: DENONCE_LE,
    })
    expect(echeancierDuContentieux(caseCochee, null, VEILLE)).toEqual({ actif: true, source: 'decision_du_juge', grilleActive: false })
    expect(echeancierDuContentieux(caseCochee, null, DENONCE_LE)).toEqual({ actif: false, source: null, grilleActive: false, denonceLe: DENONCE_LE })
    expect(relanceDuContentieux(caseCochee, null, DENONCE_LE)).toEqual({ stade: '9', groupe: '9' })
  })

  describe('un nouvel échéancier conclu après la dénonciation', () => {
    // dénonciation du premier échéancier le 01/03/2026 ; nouvel échéancier de six mois à partir du 05/10/2026
    const ANCIENNE_DENONCIATION = '2026-03-01'
    const nouvelles = genererEcheancier({ nombre: 6, tousLes: 1, unite: 'mois', premiereLe: '2026-10-05', montantCentimes: 50_000 })
    const nouveauAu = (aujourdhui: string, regleCentimes = 0) =>
      suivreEcheancier(nouvelles, regleCentimes > 0 ? [{ id: 'R9', date: '2026-10-05', montantCentimes: regleCentimes }] : [], aujourdhui)
    const enProcedure = () => dossier({ jalons: { assignation: '2026-02-10' }, echeancierDenonceLe: ANCIENNE_DENONCIATION })

    it('il est actif : groupe 6, pas le groupe 9 (la dénonciation ne vise que l’échéancier en cours à sa date)', () => {
      expect(echeancierDuContentieux(enProcedure(), nouveauAu('2026-09-20'), '2026-09-20')).toEqual({ actif: true, source: 'grille', grilleActive: true })
      expect(relanceDuContentieux(enProcedure(), nouveauAu('2026-09-20'), '2026-09-20')).toEqual({ stade: '9', groupe: '6' })
      // sans date du jour, même lecture : la dénonciation est accomplie, mais elle ne vise pas cette grille
      expect(relanceDuContentieux(enProcedure(), nouveauAu('2026-09-20'))).toEqual({ stade: '9', groupe: '6' })
      expect(relanceDuContentieux(dossier({ echeancierDenonceLe: ANCIENNE_DENONCIATION }), nouveauAu('2026-09-20'), '2026-09-20')).toEqual({ stade: '1', groupe: '6' })
    })

    it('son échéance impayée est signalée de nouveau, et le débiteur reste au groupe 6', () => {
      expect(echeanceImpayeeASignaler(enProcedure(), nouveauAu('2026-10-20'), '2026-10-20')).toMatchObject({ rang: 1, date: '2026-10-05' })
      expect(relanceDuContentieux(enProcedure(), nouveauAu('2026-10-20'), '2026-10-20')).toEqual({ stade: '9', groupe: '6' })
    })

    it('soldé, il n’est plus actif : le groupe de l’étape, sans date de dénonciation (elle visait le précédent)', () => {
      const solde = nouveauAu('2027-04-01', 300_000)
      expect(echeancierDuContentieux(enProcedure(), solde, '2027-04-01')).toEqual({ actif: false, source: null, grilleActive: false })
      expect(relanceDuContentieux(enProcedure(), solde, '2027-04-01')).toEqual({ stade: '9', groupe: '9' })
    })

    it('une grille dont une échéance tombe le jour de la dénonciation, ou avant : c’est l’échéancier dénoncé', () => {
      const leJourMeme = dossier({ jalons: { assignation: '2026-02-10' }, echeancierDenonceLe: '2026-10-05' })
      expect(echeancierDuContentieux(leJourMeme, nouveauAu('2026-10-20'), '2026-10-20')).toEqual({
        actif: false,
        source: null,
        grilleActive: true,
        denonceLe: '2026-10-05',
      })
      expect(relanceDuContentieux(leJourMeme, nouveauAu('2026-10-20'), '2026-10-20')).toEqual({ stade: '9', groupe: '9' })
      expect(echeanceImpayeeASignaler(leJourMeme, nouveauAu('2026-10-20'), '2026-10-20')).toBeNull()
    })

    it('case « Échéancier » dénoncée, puis nouvelle grille : la dénonciation couvre la case (sans date), pas la grille conclue après', () => {
      const caseDenoncee = dossier({
        jalons: { assignation: '2026-02-10' },
        voiesExecution: creerVoiesExecution({ caseEcheancier: true }),
        echeancierDenonceLe: ANCIENNE_DENONCIATION,
      })
      expect(echeancierDuContentieux(caseDenoncee, nouveauAu('2026-09-20'), '2026-09-20')).toEqual({ actif: true, source: 'grille', grilleActive: true })
      expect(echeancierDuContentieux(caseDenoncee, null, '2026-09-20')).toMatchObject({ actif: false, denonceLe: ANCIENNE_DENONCIATION })
    })

    it('suivi « à faire » : l’alerte « échéancier impayé » du nouvel échéancier reparaît malgré l’ancienne dénonciation', () => {
      const natures = depuisContentieux(
        [{ id: 'C1', mandatId: 'M1', libelle: 'Lot 12', dossier: enProcedure(), echeancier: nouveauAu('2026-10-20') }],
        '2026-10-20',
      ).map((e) => e.nature)
      expect(natures).toContain('echeancier_impaye')
    })
  })

  it('le fait daté est facultatif, contrôlé à la création, absent quand rien n’est saisi', () => {
    expect(dossier()).not.toHaveProperty('echeancierDenonceLe')
    expect(dossier({ echeancierDenonceLe: null })).not.toHaveProperty('echeancierDenonceLe')
    expect(dossier({ echeancierDenonceLe: DENONCE_LE }).echeancierDenonceLe).toBe(DENONCE_LE)
    expect(() => dossier({ echeancierDenonceLe: '10/06/2026' })).toThrow(/Date invalide pour echeancierDenonceLe/)
    expect(() => echeancierDuContentieux(dossier({ echeancierDenonceLe: DENONCE_LE }), null, '10/06/2026')).toThrow(/AAAA-MM-JJ/)
  })

  it('une dénonciation datée après aujourd’hui est signalée (un fait accompli ne se date pas à l’avance)', () => {
    const anomalies = controlerPlausibiliteDatesContentieux(dossier({ echeancierDenonceLe: '2027-01-15' }), '2026-12-02')
    expect(anomalies).toEqual([
      { champ: 'echeancierDenonceLe', nature: 'future', message: "Dénonciation de l'échéancier datée du 15/01/2027, après aujourd'hui." },
    ])
  })

  describe('alerte « échéancier impayé »', () => {
    it('sans tolérance (0 jour, valeur par défaut) : dès le lendemain de l’échéance, pas le jour même', () => {
      expect(TOLERANCE_ECHEANCIER_IMPAYE_JOURS).toBe(0)
      expect(echeanceImpayeeASignaler(dossier(), suiviAu('2026-05-05'), '2026-05-05')).toBeNull()
      expect(echeanceImpayeeASignaler(dossier(), suiviAu('2026-05-06'), '2026-05-06')).toMatchObject({ rang: 2, date: '2026-05-05' })
    })

    it('tolérance du cabinet : l’alerte attend n jours après l’échéance ; sa date reste celle de l’échéance', () => {
      expect(echeanceImpayeeASignaler(dossier(), suiviAu('2026-05-10'), '2026-05-10', 5)).toBeNull()
      expect(echeanceImpayeeASignaler(dossier(), suiviAu('2026-05-11'), '2026-05-11', 5)).toMatchObject({ rang: 2, date: '2026-05-05' })
      expect(premiereEcheanceImpayee(suiviAu('2026-05-11'), '2026-05-11', 5)).toMatchObject({ rang: 2, date: '2026-05-05' })
      expect(premiereEcheanceImpayee(null, '2026-05-11')).toBeNull()
    })

    it('refuse une tolérance qui n’est pas un nombre entier de jours positif ou nul', () => {
      expect(() => premiereEcheanceImpayee(suiviAu('2026-05-11'), '2026-05-11', -1)).toThrow(/tolérance/i)
      expect(() => premiereEcheanceImpayee(suiviAu('2026-05-11'), '2026-05-11', 1.5)).toThrow(/tolérance/i)
      expect(() => premiereEcheanceImpayee(suiviAu('2026-05-11'), '11/05/2026')).toThrow(/AAAA-MM-JJ/)
    })

    it('échéancier dénoncé : plus d’alerte « dénoncer ou non » à partir de la dénonciation', () => {
      const denonce = dossier({ echeancierDenonceLe: DENONCE_LE })
      expect(echeanceImpayeeASignaler(denonce, suiviAu(VEILLE), VEILLE)).toMatchObject({ rang: 2 })
      expect(echeanceImpayeeASignaler(denonce, suiviAu(DENONCE_LE), DENONCE_LE)).toBeNull()
    })

    it('suivi « à faire » : élément conservé, date inchangée, libellé complété par la consigne', () => {
      const AUJOURDHUI = '2026-05-20'
      const element = (surcharge: Partial<SaisieContentieux> = {}, delais?: Parameters<typeof depuisContentieux>[2]) =>
        depuisContentieux(
          [{ id: 'C1', mandatId: 'M1', libelle: 'Lot 12', dossier: dossier(surcharge), echeancier: suiviAu(AUJOURDHUI) }],
          AUJOURDHUI,
          delais,
        ).find((e) => e.nature === 'echeancier_impaye')
      expect(CONSIGNE_ECHEANCIER_IMPAYE).toBe("vérifier la clause de déchéance de l'accord ou la décision du juge, puis dénoncer l'échéancier ou non")
      expect(element()).toMatchObject({
        id: 'contentieux:C1:echeancier_impaye',
        date: '2026-05-05',
        libelle: `Lot 12 — échéancier impayé depuis le 05/05/2026 : ${CONSIGNE_ECHEANCIER_IMPAYE}`,
      })
      // réglage facultatif du cabinet : absent, 0 jour ; 30 jours, l'alerte attend encore
      expect(element({}, { ...DELAIS_SUIVI_CONTENTIEUX, joursToleranceEcheancier: 14 })).toMatchObject({ date: '2026-05-05' })
      expect(element({}, { ...DELAIS_SUIVI_CONTENTIEUX, joursToleranceEcheancier: 30 })).toBeUndefined()
      expect(() => element({}, { ...DELAIS_SUIVI_CONTENTIEUX, joursToleranceEcheancier: -2 })).toThrow(/tolérance/i)
      // dénoncé : l'élément disparaît
      expect(element({ echeancierDenonceLe: '2026-05-15' })).toBeUndefined()
    })
  })
})

/**
 * Décision du 30/11/2026 (questions produit, F46) : fait daté « recevabilité du dossier de surendettement » et champ
 * « autorisation du juge ». Les dettes nées avant ne sont plus relancées du tout (ni les échéances d'un autre échéancier,
 * ni la procédure) et le dossier ne repasse jamais au groupe 9 pour elles, jusqu'au plan, aux mesures imposées ou au
 * jugement de rétablissement personnel, deux ans au plus. Le texte laisse le choix entre le groupe 6 et un état
 * « suspendu : surendettement » : le groupe 6 est codé, la marque `gel` dit la cause (point à faire trancher).
 */
describe('F46 — recevabilité du surendettement : relances gelées, jamais le groupe 9', () => {
  const RECEVABLE_LE = '2026-03-10'
  const echeances = genererEcheancier({ nombre: 3, tousLes: 1, unite: 'mois', premiereLe: '2026-04-05', montantCentimes: 100_000 })
  const suiviAu = (aujourdhui: string) => suivreEcheancier(echeances, [], aujourdhui)
  const dossier = (surcharge: Partial<SaisieContentieux> = {}) => creerDossierContentieux(saisie(surcharge))
  const enProcedure = { jalons: { assignation: '2026-02-10' } }

  it('les faits sont facultatifs, contrôlés à la création, absents quand rien n’est saisi', () => {
    const sans = dossier()
    expect(sans).not.toHaveProperty('surendettementRecevableLe')
    expect(sans).not.toHaveProperty('surendettementFinSuspensionLe')
    expect(sans).not.toHaveProperty('surendettementAutorisationDuJuge')
    const avec = dossier({
      surendettementRecevableLe: RECEVABLE_LE,
      surendettementFinSuspensionLe: '2026-09-15',
      surendettementAutorisationDuJuge: { decideLe: '2026-04-22', objet: '  Paiement des  charges courantes ' },
    })
    expect(avec.surendettementRecevableLe).toBe(RECEVABLE_LE)
    expect(avec.surendettementFinSuspensionLe).toBe('2026-09-15')
    expect(avec.surendettementAutorisationDuJuge).toEqual({ decideLe: '2026-04-22', objet: 'Paiement des charges courantes' })
    expect(dossier({ surendettementRecevableLe: RECEVABLE_LE, surendettementAutorisationDuJuge: { decideLe: '2026-04-22' } }).surendettementAutorisationDuJuge).toEqual({
      decideLe: '2026-04-22',
      objet: null,
    })
    expect(dossier({ surendettementRecevableLe: null, surendettementAutorisationDuJuge: null })).not.toHaveProperty('surendettementRecevableLe')
  })

  it('refuse une date invalide, une fin de suspension ou une autorisation du juge sans recevabilité, ou datée avant elle', () => {
    expect(() => dossier({ surendettementRecevableLe: '10/03/2026' })).toThrow(/Date invalide pour surendettementRecevableLe/)
    expect(() => dossier({ surendettementFinSuspensionLe: '2026-09-15' })).toThrow(/sans recevabilité/)
    expect(() => dossier({ surendettementAutorisationDuJuge: { decideLe: '2026-04-22' } })).toThrow(/sans recevabilité/)
    expect(() => dossier({ surendettementRecevableLe: RECEVABLE_LE, surendettementFinSuspensionLe: '2026-03-01' })).toThrow(/avant la recevabilité/)
    expect(() => dossier({ surendettementRecevableLe: RECEVABLE_LE, surendettementAutorisationDuJuge: { decideLe: '2026-03-01' } })).toThrow(
      /avant la recevabilité/,
    )
    expect(() => dossier({ surendettementRecevableLe: RECEVABLE_LE, surendettementAutorisationDuJuge: { decideLe: '22/04/2026' } })).toThrow(/AAAA-MM-JJ/)
  })

  it('dès la recevabilité, un dossier en procédure ne reste pas au groupe 9 : groupe 6, relances gelées', () => {
    const recevable = dossier({ ...enProcedure, surendettementRecevableLe: RECEVABLE_LE })
    expect(relanceDuContentieux(recevable, null, '2026-03-09')).toEqual({ stade: '9', groupe: '9' })
    expect(relanceDuContentieux(recevable, null, RECEVABLE_LE)).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    expect(relanceDuContentieux(recevable, null, '2027-01-15')).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    // avant la procédure aussi : plus aucune relance des dettes nées avant
    expect(relanceDuContentieux(dossier({ surendettementRecevableLe: RECEVABLE_LE }), null, '2026-06-01')).toEqual({
      stade: '1',
      groupe: '6',
      gel: 'surendettement',
    })
  })

  it('ni l’échéance impayée d’un autre échéancier, ni sa dénonciation ne ramènent le dossier au groupe 9 pendant la suspension', () => {
    const recevable = dossier({ ...enProcedure, surendettementRecevableLe: RECEVABLE_LE, echeancierDenonceLe: '2026-06-10' })
    expect(echeancierDuContentieux(recevable, suiviAu('2026-06-15'), '2026-06-15').actif).toBe(false)
    expect(relanceDuContentieux(recevable, suiviAu('2026-06-15'), '2026-06-15')).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    // l'échéance impayée d'un échéancier d'une autre origine n'est plus signalée (« dénoncer ou non » : dette gelée)
    const sousEcheancier = dossier({ surendettementRecevableLe: RECEVABLE_LE })
    expect(echeanceImpayeeASignaler(sousEcheancier, suiviAu('2026-05-20'), '2026-05-20')).toBeNull()
    expect(echeanceImpayeeASignaler(dossier(), suiviAu('2026-05-20'), '2026-05-20')).toMatchObject({ rang: 1 })
  })

  it('la suspension prend fin au plan, aux mesures imposées ou au jugement (date saisie), deux ans au plus : la relance reprend', () => {
    const finSaisie = dossier({ ...enProcedure, surendettementRecevableLe: RECEVABLE_LE, surendettementFinSuspensionLe: '2026-09-15' })
    expect(relanceDuContentieux(finSaisie, null, '2026-09-14')).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    expect(relanceDuContentieux(finSaisie, null, '2026-09-15')).toEqual({ stade: '9', groupe: '9' })
    // le plan qui suit est un échéancier actif (origine « surendettement », F45) : groupe 6, sans gel
    const plan = suivreEcheancier(genererEcheancier({ nombre: 12, tousLes: 1, unite: 'mois', premiereLe: '2026-10-05', montantCentimes: 20_000 }), [], '2026-09-20')
    expect(relanceDuContentieux(finSaisie, plan, '2026-09-20')).toEqual({ stade: '9', groupe: '6' })
    const sansFin = dossier({ ...enProcedure, surendettementRecevableLe: RECEVABLE_LE })
    expect(relanceDuContentieux(sansFin, null, '2028-03-10')).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    expect(relanceDuContentieux(sansFin, null, '2028-03-11')).toEqual({ stade: '9', groupe: '9' })
  })

  it('sans date du jour, une recevabilité datée sans fin de suspension est lue comme en cours', () => {
    expect(relanceDuContentieux(dossier({ ...enProcedure, surendettementRecevableLe: RECEVABLE_LE }), null)).toEqual({
      stade: '9',
      groupe: '6',
      gel: 'surendettement',
    })
  })

  it('sans date du jour, tout fait daté est tenu pour accompli (même règle que la dénonciation) : la date du jour seule écarte un fait à venir et contrôle les deux ans', () => {
    const aVenir = dossier({ ...enProcedure, surendettementRecevableLe: '2027-01-10' })
    // sans date du jour : la recevabilité datée est lue comme acquise, même datée dans le futur (signalée par ailleurs)
    expect(relanceDuContentieux(aVenir, null)).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    // avec la date du jour : pas encore recevable, la relance suit l'étape
    expect(relanceDuContentieux(aVenir, null, '2026-12-02')).toEqual({ stade: '9', groupe: '9' })
    // le terme des deux ans ne se contrôle qu'avec la date du jour
    const ancien = dossier({ ...enProcedure, surendettementRecevableLe: '2024-01-10' })
    expect(relanceDuContentieux(ancien, null)).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    expect(relanceDuContentieux(ancien, null, '2026-12-02')).toEqual({ stade: '9', groupe: '9' })
  })

  describe('suivi « à faire » : les dettes gelées ne sont plus relancées', () => {
    // dossier fictif : recouvrement en procédure, commandement le 01/05/2026, recevabilité le 01/06/2026
    const gele = (surcharge: Partial<SaisieContentieux> = {}) =>
      dossier({ jalons: { assignation: '2026-02-10', commandement: '2026-05-01' }, surendettementRecevableLe: '2026-06-01', ...surcharge })
    const natures = (d: ReturnType<typeof dossier>, aujourdhui: string, soldeDuCentimes?: number) =>
      depuisContentieux([{ id: 'C1', mandatId: 'M1', libelle: 'Lot 12', dossier: d, soldeDuCentimes }], aujourdhui).map((e) => e.nature)

    it('avant la recevabilité : « suite au commandement » et « aucun règlement depuis » sont produits', () => {
      expect(natures(gele(), '2026-05-31')).toEqual(['suite_commandement', 'non_regle'])
    })

    it('tant que la suspension court : ni « suite au commandement », ni « aucun règlement depuis »', () => {
      expect(natures(gele(), '2026-06-01')).toEqual([])
      expect(natures(gele(), '2026-09-01')).toEqual([])
      expect(relanceDuContentieux(gele(), null, '2026-09-01')).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
    })

    it('à la fin de la suspension (date saisie, ou deux ans écoulés) : les deux relances reviennent', () => {
      expect(natures(gele({ surendettementFinSuspensionLe: '2026-10-01' }), '2026-09-30')).toEqual([])
      expect(natures(gele({ surendettementFinSuspensionLe: '2026-10-01' }), '2026-10-01')).toEqual(['suite_commandement', 'non_regle'])
      expect(natures(gele(), '2028-06-01')).toEqual([])
      expect(natures(gele(), '2028-06-02')).toEqual(['suite_commandement', 'non_regle'])
    })

    it('un dossier soldé reste « à clore » pendant la suspension : ce n’est pas une relance', () => {
      expect(natures(gele(), '2026-09-01', 0)).toEqual(['a_clore'])
    })

    it('un dossier sans recevabilité datée n’est pas touché', () => {
      expect(natures(dossier({ jalons: { assignation: '2026-02-10', commandement: '2026-05-01' } }), '2026-09-01')).toEqual(['suite_commandement', 'non_regle'])
    })
  })

  it('un dossier clos reste « Compte à jour », groupe 0 ; un autre type de contentieux n’a pas de relance', () => {
    expect(relanceDuContentieux(dossier({ dateCloture: '2026-05-01', surendettementRecevableLe: RECEVABLE_LE }), null, '2026-06-01')).toEqual({
      stade: '0',
      groupe: '0',
    })
    expect(relanceDuContentieux(dossier({ type: 'Garantie décennale', surendettementRecevableLe: RECEVABLE_LE }), null, '2026-06-01')).toBeNull()
  })

  it('l’autorisation du juge ne change pas la relance : elle porte sur les actes du débiteur', () => {
    const autorise = dossier({
      ...enProcedure,
      surendettementRecevableLe: RECEVABLE_LE,
      surendettementAutorisationDuJuge: { decideLe: '2026-04-22', objet: 'Paiement des charges' },
    })
    expect(relanceDuContentieux(autorise, null, '2026-06-01')).toEqual({ stade: '9', groupe: '6', gel: 'surendettement' })
  })

  it('des faits datés après aujourd’hui sont signalés (faits accomplis)', () => {
    const futur = dossier({
      surendettementRecevableLe: '2027-01-10',
      surendettementFinSuspensionLe: '2027-06-10',
      surendettementAutorisationDuJuge: { decideLe: '2027-02-01' },
    })
    expect(controlerPlausibiliteDatesContentieux(futur, '2026-12-02').map((a) => [a.champ, a.nature])).toEqual([
      ['surendettementRecevableLe', 'future'],
      ['surendettementFinSuspensionLe', 'future'],
      ['surendettementAutorisationDuJuge', 'future'],
    ])
  })
})

describe('contentieux — en-tête du point 57 : sources et points ouverts', () => {
  // Les lignes de commentaire sont recollées : une phrase de l'en-tête peut courir sur plusieurs lignes.
  const source = readFileSync(
    join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'contentieux.ts'),
    'utf8',
  ).replaceAll(/\r?\n\s*\*\s*/g, ' ')

  it('la recherche négative sur l’échéancier se limite à la loi n° 65-557 et au décret n° 67-223', () => {
    expect(source).not.toMatch(/seuls existent/)
    expect(source).toMatch(/aucun texte de la loi n° 65-557 ni du décret n° 67-223 ne fixe la forme ni la durée/)
    expect(source).toMatch(/C\. civ\. art\. 1305-2 à 1305-4/)
    expect(source).toMatch(/L\. 732-1/)
    expect(source).toMatch(/n° 89-462, art\. 24, V et VI/)
  })

  it('les échelonnements de la loi ne se limitent pas à l’art. 29-5, V : les annuités de l’art. 33 sont citées', () => {
    expect(source).not.toMatch(/ils ne prévoient que les échéanciers individualisés/)
    expect(source).toMatch(/loi art\. 29-5, V/)
    expect(source).toMatch(/annuités égales au dixième de sa part des travaux/)
    expect(source).toMatch(/première mutation entre vifs de son lot/)
    expect(source).toMatch(/Le paiement par annuités de la loi art\. 33 n'a pas d'origine dans ORIGINES_ECHEANCIER/)
  })

  it('J44 : la Particularité, critère de recherche observé dans Gestéam, n’est pas reprise ; sa question 🔴 disparaît', () => {
    expect(source).not.toMatch(/est saisie et sert de critère de recherche/)
    expect(source).toMatch(/tranches 20 § 3 et 28/)
    expect(source).not.toMatch(/Où se saisit la Particularité/)
    expect(source).not.toMatch(/particulariteSuggeree|ParticulariteContentieux|particularite:/)
  })

  it('J67, R40 : la marque « À valider » de l’exigibilité sous échéancier amiable est remplacée par la justification', () => {
    expect(source).not.toMatch(/le groupe 6 ne bloque donc pas l'étape « exigibilite »\. À valider\./)
    const r40 = source.slice(source.indexOf('J67, R40'))
    expect(r40).toMatch(/^J67, R40 \(décision du 17\/11\/2026\) : un échéancier amiable en cours ne bloque pas l'exigibilité/)
    expect(r40).toMatch(/L\. 1965 art\. 14-1/)
    expect(r40).toMatch(/C\. civ\. art\. 1305-2/)
    expect(r40).toMatch(/postes-creance\.avertissementsProcedure/)
    expect(r40).toMatch(/J3.*« restée infructueuse ».*point non tranché/)
  })

  it('rubrique « Décisions du 03/11/2026 » : J33 inscrite, art. 1343-5 relu', () => {
    const decisions = source.slice(source.indexOf('Décisions du 03/11/2026'), source.indexOf('Point 56 du bilan Gestéam'))
    expect(decisions).toMatch(/J33/)
    expect(decisions).toMatch(/C\. civ\. art\. 1343-5/)
    expect(decisions).toMatch(/relu sur Légifrance le 03\/11\/2026/)
    expect(decisions).toMatch(/« dans la limite de deux années »/)
    expect(source).not.toMatch(/désigne-t-elle les délais de grâce accordés par/)
  })

  it('rubrique « Décisions du 06/11/2026 » : J43 (exécution engagée sous échéancier du juge signalée) et J44 (Particularité supprimée)', () => {
    const decisions0611 = source.slice(source.indexOf('Décisions du 06/11/2026'), source.indexOf('Point 56 du bilan Gestéam'))
    expect(decisions0611).toMatch(/J43 : /)
    expect(decisions0611).toMatch(/controlerExecutionSousEcheancierDuJuge/)
    expect(decisions0611).toMatch(/C\. civ\. art\. 1343-5, al\. 4/)
    // La gravité et la relecture du 06/11/2026 sont justifiées dans l'en-tête de contentieux-voies-execution.ts, pas ici.
    expect(decisions0611).toMatch(/relu sur Légifrance le 06\/11\/2026 : en-tête de contentieux-voies-execution\.ts\)/)
    expect(decisions0611).not.toMatch(/en-tête de ce module/)
    expect(decisions0611).toMatch(/J44 : la « Particularité » du contentieux est supprimée/)
    expect(decisions0611).toMatch(/echeancierDuContentieux et relanceDuContentieux/)
    expect(source).not.toMatch(/faut-il signaler une mesure d'exécution engagée/)
    expect(source).not.toMatch(/La « Particularité » \(question 25\) reste ouverte/)
  })

  it('F44 : la marque 🔴 de l’échéance impayée est fermée par la décision du 30/11/2026 ; textes relus le 02/12/2026', () => {
    expect(source).not.toMatch(/Une échéance échue restée impayée laisse-t-elle le débiteur en groupe 6/)
    const f44 = source.slice(source.indexOf('Décision du 30/11/2026 (questions produit, F44)'), source.indexOf('Décision du 30/11/2026 (questions produit, F47)'))
    expect(f44).toContain("Décision du 30/11/2026 (questions produit, F44) : une échéance échue restée impayée laisse le débiteur au groupe 6 tant que le gestionnaire n'a pas dénoncé l'échéancier")
    expect(f44).toMatch(/echeancierActif est inchangé/)
    expect(f44).toMatch(/C\. civ\. art\. 1305-2/)
    expect(f44).toMatch(/art\. 1305-4/)
    expect(f44).toMatch(/relus sur Légifrance le 02\/12\/2026/)
    expect(f44).toMatch(/CONSIGNE_ECHEANCIER_IMPAYE/)
    expect(f44).toMatch(/« échéancier dénoncé le » \(`echeancierDenonceLe`\)/)
    expect(f44).toMatch(/le groupe redevient 0 « Relance » ou 9 « Contentieux » selon l'étape/)
    expect(f44).toMatch(/TOLERANCE_ECHEANCIER_IMPAYE_JOURS = 0 jour par défaut/)
    expect(f44).toMatch(/ce n'est pas un délai légal/)
    // la dénonciation ne vise que l'échéancier en cours à sa date : un nouvel échéancier conclu après elle est actif
    expect(f44).toMatch(/elle ne vise que l'échéancier en cours à sa date/)
    expect(f44).toMatch(/Une grille dont toutes les échéances tombent après elle est un nouvel échéancier/)
    expect(f44).toMatch(/un échéancier dénoncé avant sa première échéance est lu comme un nouvel échéancier \(défaut prudent : groupe 6\)/)
    expect(f44).not.toMatch(/suppose d'effacer cette date/)
  })

  it('F46 : la marque 🔴 de la recevabilité du surendettement est fermée par la décision du 30/11/2026 ; le choix « groupe 6 ou état suspendu » reste à trancher', () => {
    expect(source).not.toMatch(/faut-il, en plus de l'origine, un fait daté « recevabilité du surendettement » sur le contentieux/)
    const f46 = source.slice(source.indexOf('Décision du 30/11/2026 (questions produit, F46)'), source.indexOf('J67, R40 (décision du 17/11/2026)'))
    expect(f46).toContain('Décision du 30/11/2026 (questions produit, F46) : fait daté « recevabilité du dossier de surendettement »')
    expect(f46).toMatch(/`surendettementRecevableLe`/)
    expect(f46).toMatch(/`surendettementAutorisationDuJuge`/)
    expect(f46).toMatch(/Textes relus sur Légifrance le 02\/12\/2026/)
    expect(f46).toMatch(/C\. consom\. art\. L\. 722-2/)
    expect(f46).toMatch(/deux ans au plus \(art\. L\. 722-3/)
    expect(f46).toMatch(/art\. L\. 722-4/)
    expect(f46).toMatch(/art\. L\. 722-5, al\. 1 et 2, version en vigueur depuis le 20\/11\/2026/)
    expect(f46).toMatch(/relanceDuContentieux rend le groupe 6, avec la marque `gel: 'surendettement'`/)
    expect(f46).toMatch(/controlerExecutionSousSurendettement/)
    expect(f46).toMatch(/partagerDettesSurendettement/)
    expect(f46).toMatch(/🔴 À trancher par le référent métier : le texte de la décision laisse le choix entre le groupe 6 et un état « suspendu : surendettement » ; le groupe 6 est codé/)
    // le suivi « à faire » lit le gel : plus de « branchement à faire » sur ce point
    expect(f46).toMatch(/suivi-a-faire\.depuisContentieux ne produit plus « suite au commandement » ni « aucun règlement depuis »/)
    expect(f46).not.toMatch(/ne lisent pas encore ce gel/)
    expect(f46).toMatch(/le gel vaut pour le dossier entier/)
    expect(f46).toMatch(/partagerDettesSurendettement n'est pas encore branchée/)
    // art. L. 722-5 : la version précédente visait déjà les découverts ; l'ordonnance ne change que le renvoi
    expect(f46).toMatch(/l'ordonnance n° 2025-1154 n'y change que le renvoi aux découverts de l'art\. L\. 311-1/)
    expect(f46).not.toMatch(/y ajoute certains découverts/)
  })

  it('F47 : la marque 🔴 de la phase « Déclaration Assurance » est fermée par la décision du 30/11/2026', () => {
    expect(source).not.toMatch(/Faut-il que `phaseSuggeree` propose « Déclaration Assurance »/)
    expect(source).not.toMatch(/« Règlement amiable » et « Déclaration Assurance » ne se déduisent d'aucune date/)
    const f47 = source.slice(source.indexOf('Décision du 30/11/2026 (questions produit, F47)'))
    expect(f47).toContain('Décision du 30/11/2026 (questions produit, F47) : sur un dossier « Recouvrement de charges/loyer »')
    expect(f47).toMatch(/« Couverture impayés » cochée et « Déclaré le » daté/)
    expect(f47).toContain("Elle n'est jamais proposée à la place d'une phase plus avancée (Procédure Judiciaire, Exécution en cours, Clos)")
    expect(f47).toMatch(/« Règlement amiable » reste non déductible/)
    expect(f47).toMatch(/etapeRecouvrementContentieux et relanceDuContentieux ne la lisent pas/)
  })

  it('F45 : la marque 🔴 des origines est fermée par la décision du 30/11/2026 ; art. 29-5 et 33 relus le 02/12/2026', () => {
    expect(source).toMatch(/ORIGINES_ECHEANCIER/)
    expect(source).toMatch(/DecisionEcheancier\.origine/)
    expect(source).not.toMatch(/Quelles origines mettent le débiteur au groupe 6/)
    expect(source).not.toMatch(/faut-il l'ajouter, et met-il le débiteur au groupe 6/)
    expect(source).not.toMatch(/l'origine de l'échéancier \(non lue, 🔴 ci-dessous\)/)
    expect(source).not.toMatch(/distincts de l'échéancier amiable du bloc Échéancier/)
    const f45 = source.slice(source.indexOf('Décision du 30/11/2026 (questions produit, F45)'), source.indexOf('Un dossier de surendettement déclaré recevable'))
    expect(f45).toContain("Décision du 30/11/2026 (questions produit, F45) : le groupe 6 vaut pour toute origine d'échéancier actif")
    expect(f45).toMatch(/\(amiable, accord_homologue, delais_grace, surendettement\), liste inchangée/)
    expect(f45).toMatch(/echeancierActif, echeancierDuContentieux et relanceDuContentieux ne lisent donc pas l'origine/)
    expect(f45).toMatch(/l'afficher à côté du groupe relève de l'écran \(non codé\)/)
    expect(f45).toMatch(/« dès lors qu'ils ne compromettent pas la réalisation du plan d'apurement » \(L\. 1965 art\. 29-5, V, relu sur Légifrance le 02\/12\/2026/)
    expect(f45).toMatch(/entrent dans l'origine « amiable », avec la mention facultative « art\. 29-5, V »/)
    expect(f45).toMatch(/J67, R42/)
    expect(f45).toMatch(/annuites-travaux-art-33\.ts/)
    expect(f45).toMatch(/une annuité pas encore échue n'est pas due ; une annuité échue et impayée est un impayé ordinaire/)
    expect(f45).toMatch(/Art\. 33 relu sur Légifrance le 02\/12\/2026/)
  })
})

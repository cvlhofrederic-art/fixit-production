import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { analyserReleve, avecSoldeOuverture } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { vueComptesBancaires } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque, Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { lignesAvantOuverture, soldeCompteBancaireCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import { avecSoldeComptaCourant } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { motifPeriodeArretee } from '@/lib/administrateur-judiciaire/domain/periode-arretee'
import type { ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'
import {
  couvertureSoldeOuverture,
  lireSaisieSoldeOuverture,
  memeSoldeOuverture,
  refusArreteAvantOuverture,
  refusChangementSoldeOuverture,
  refusDeclotureUnParUn,
  retraitSoldeOuvertureIllisible,
  soldeOuvertureChange,
  soldeOuvertureEnregistre,
  soldeOuvertureIllisible,
  UN_PAR_UN as UN_PAR_UN_DOMAINE,
  verifierChangementSoldeOuverture,
} from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'

/**
 * Solde d'ouverture d'un compte bancaire (PR 799, point 2, choix A validé par le référent métier, décision du
 * 26/11/2026) : montant signé et date, saisis sur le compte. Règles pures : saisie, lecture d'une ligne de la base,
 * changement refusé quand un arrêté clôturé couvre la date.
 * Réponses du référent métier du 28/11/2026 (PR 848) :
 * - point 2, choix B : le solde vaut à la FIN du jour indiqué, ses mouvements compris (montant et date se recopient tels
 *   quels depuis le relevé). Seules les lignes datées APRÈS ce jour s'y ajoutent ;
 * - point 3, choix A : les lignes datées de ce jour ou d'avant restent importées, hors du solde, et sont signalées ;
 * - point 4, choix A : un solde d'ouverture daté après un arrêté du compte est refusé ;
 * - point 5, choix A : un arrêté daté avant le solde d'ouverture est refusé (« solde inconnu avant le JJ/MM/AAAA ») ;
 * - point 8, choix A : un solde d'ouverture enregistré sans date ou mal formé est reconnu, pour être signalé ;
 * - point 9, choix B : enregistrer « Modifier » avec les deux champs vides retire aussi un solde d'ouverture illisible.
 * Réponse du référent métier du 01/12/2026 (PR 848, point 5 de la page de validation, choix B) : avec plusieurs arrêtés
 * clôturés, les deux refus du solde d'ouverture reprennent la phrase du refus d'import de la PR 847 (« un par un, du
 * plus récent au plus ancien… Un abandon est définitif : l'arrêté abandonné est à refaire. »).
 */

const AUJOURDHUI = '2026-06-04'

/** Phrase du refus d'import de la PR 847, reprise par les deux refus du solde d'ouverture quand plusieurs arrêtés clôturés sont à déclôturer. */
const UN_PAR_UN =
  'un par un, du plus récent au plus ancien, en abandonnant chaque arrêté déclôturé avant de déclôturer le précédent. Un abandon est définitif : l’arrêté abandonné est à refaire.'

const ecriture = (compte: string, montant: number, sens: 'debit' | 'credit', date: Date): Pick<Ecriture, 'compte' | 'montant' | 'sens' | 'date'> => ({
  compte,
  montant,
  sens,
  date,
})

describe('saisie du solde d’ouverture (lireSaisieSoldeOuverture)', () => {
  it('montant et date vides, absents ou faits d’espaces : aucun solde d’ouverture (le compte part de zéro)', () => {
    expect(lireSaisieSoldeOuverture({ montant: '', au: '' }, AUJOURDHUI)).toBeNull()
    expect(lireSaisieSoldeOuverture({ montant: '  ', au: null }, AUJOURDHUI)).toBeNull()
    expect(lireSaisieSoldeOuverture(null, AUJOURDHUI)).toBeNull()
  })

  it('montant en euros lu en centimes entiers signés ; négatif : découvert ; zéro admis', () => {
    expect(lireSaisieSoldeOuverture({ montant: '1 234,56', au: '2026-05-01' }, AUJOURDHUI)).toEqual({ centimes: 123_456, au: '2026-05-01' })
    expect(lireSaisieSoldeOuverture({ montant: '-35,5', au: '2026-01-01' }, AUJOURDHUI)).toEqual({ centimes: -3_550, au: '2026-01-01' })
    expect(lireSaisieSoldeOuverture({ montant: '0', au: '2026-06-04' }, AUJOURDHUI)).toEqual({ centimes: 0, au: '2026-06-04' })
  })

  it('montant sans date, ou date sans montant : refusé', () => {
    expect(() => lireSaisieSoldeOuverture({ montant: '100', au: '' }, AUJOURDHUI)).toThrow('Solde d’ouverture : date à saisir (champ « au »), ou vider le montant.')
    expect(() => lireSaisieSoldeOuverture({ montant: '', au: '2026-05-01' }, AUJOURDHUI)).toThrow('Solde d’ouverture : montant à saisir, ou vider la date.')
  })

  it('montant illisible ou à plus de deux décimales : refusé', () => {
    for (const montant of ['abc', '12,345', '1,2,3'])
      expect(() => lireSaisieSoldeOuverture({ montant, au: '2026-05-01' }, AUJOURDHUI)).toThrow(
        'Solde d’ouverture illisible : montant en euros attendu (ex. 1\u00a0234,56 ; négatif pour un découvert).',
      )
  })

  it('date invalide, future ou d’une année improbable : refusée', () => {
    expect(() => lireSaisieSoldeOuverture({ montant: '100', au: '2026-02-30' }, AUJOURDHUI)).toThrow('Date du solde d’ouverture invalide : JJ/MM/AAAA attendu.')
    // Apostrophe courbe dans tout le refus (réponses du référent métier du 14/12/2026, #997 · c1, choix B).
    expect(() => lireSaisieSoldeOuverture({ montant: '100', au: '2026-06-05' }, AUJOURDHUI)).toThrow('Solde d’ouverture daté du 05/06/2026, après aujourd’hui.')
    expect(() => lireSaisieSoldeOuverture({ montant: '100', au: '0026-05-01' }, AUJOURDHUI)).toThrow(/année improbable/)
  })
})

describe('solde d’ouverture lu sur une ligne de la base (soldeOuvertureEnregistre)', () => {
  it('centimes entiers et date valide : lu ; champs absents, à null ou sans cette forme : aucun', () => {
    expect(soldeOuvertureEnregistre({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' })).toEqual({ centimes: 100_000, au: '2026-05-01' })
    expect(soldeOuvertureEnregistre({})).toBeNull()
    expect(soldeOuvertureEnregistre({ soldeOuvertureCentimes: null, soldeOuvertureAu: null })).toBeNull()
    expect(soldeOuvertureEnregistre({ soldeOuvertureCentimes: 12.5, soldeOuvertureAu: '2026-05-01' })).toBeNull()
    expect(soldeOuvertureEnregistre({ soldeOuvertureCentimes: 100, soldeOuvertureAu: '01/05/2026' })).toBeNull()
    expect(soldeOuvertureEnregistre({ soldeOuvertureCentimes: 100 })).toBeNull()
  })

  it('memeSoldeOuverture : même montant et même date, ou aucun des deux côtés', () => {
    expect(memeSoldeOuverture(null, null)).toBe(true)
    expect(memeSoldeOuverture({ centimes: 1, au: '2026-05-01' }, { centimes: 1, au: '2026-05-01' })).toBe(true)
    expect(memeSoldeOuverture({ centimes: 1, au: '2026-05-01' }, { centimes: 2, au: '2026-05-01' })).toBe(false)
    expect(memeSoldeOuverture({ centimes: 1, au: '2026-05-01' }, { centimes: 1, au: '2026-05-02' })).toBe(false)
    expect(memeSoldeOuverture({ centimes: 0, au: '2026-05-01' }, null)).toBe(false)
  })

  it('solde d’ouverture illisible (point 8) : un champ présent sans former un solde d’ouverture ; absents ou à null : aucun, rien à signaler', () => {
    expect(soldeOuvertureIllisible({})).toBe(false)
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: null, soldeOuvertureAu: null })).toBe(false)
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' })).toBe(false)
    // Sans date, ou date sans montant.
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: 100_000 })).toBe(true)
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: null })).toBe(true)
    expect(soldeOuvertureIllisible({ soldeOuvertureAu: '2026-05-01' })).toBe(true)
    // Mal formé : centimes non entiers, montant en texte, date au format français, date vide.
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: 12.5, soldeOuvertureAu: '2026-05-01' })).toBe(true)
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: '1000', soldeOuvertureAu: '2026-05-01' })).toBe(true)
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: 100, soldeOuvertureAu: '01/05/2026' })).toBe(true)
    expect(soldeOuvertureIllisible({ soldeOuvertureCentimes: 100, soldeOuvertureAu: '' })).toBe(true)
  })
})

describe('solde d’un compte bancaire avec son solde d’ouverture (soldeCompteBancaireCentimes)', () => {
  const ecritures = [
    ecriture('512-B1', 200, 'debit', new Date(2026, 3, 20)),
    ecriture('512-B1', 450, 'debit', new Date(2026, 4, 1)),
    ecriture('512-B1', 120.5, 'credit', new Date(2026, 4, 20)),
    ecriture('512-B1', 99, 'debit', new Date(2026, 5, 2)),
    ecriture('512-B2', 999, 'debit', new Date(2026, 4, 2)),
    ecriture('512', 77, 'debit', new Date(2026, 4, 2)),
    ecriture('471', 120.5, 'debit', new Date(2026, 4, 20)),
  ]
  const ouverture = { centimes: 100_000, au: '2026-05-01' }

  it('sans solde d’ouverture : somme des lignes du sous-compte, comme avant ; null sans aucune ligne', () => {
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', null)).toBe(62_850)
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', null, '2026-05-31')).toBe(52_950)
    expect(soldeCompteBancaireCentimes(ecritures, 'B3', null)).toBeNull()
  })

  it('avec solde d’ouverture (fin de journée) : ce solde plus les lignes datées APRÈS son jour ; celles de son jour ou d’avant n’y entrent pas', () => {
    // 1 000,00 − 120,50 + 99,00 ; les 200,00 du 20/04 et les 450,00 du 01/05 (le jour même : le solde vaut à la fin du jour) sont déjà dans le solde d'ouverture.
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', ouverture)).toBe(97_850)
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', ouverture, '2026-05-31')).toBe(87_950)
    // Le jour même : le solde d'ouverture, tel quel.
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', ouverture, '2026-05-01')).toBe(100_000)
    // Le lendemain d'une ligne : elle s'ajoute.
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', { centimes: 100_000, au: '2026-04-30' }, '2026-05-01')).toBe(145_000)
  })

  it('à une date antérieure au solde d’ouverture : celui-ci n’entre pas encore dans le solde (lignes importées seulement)', () => {
    expect(soldeCompteBancaireCentimes(ecritures, 'B1', ouverture, '2026-04-30')).toBe(20_000)
    expect(soldeCompteBancaireCentimes(ecritures, 'B3', ouverture, '2026-04-30')).toBeNull()
  })

  it('compte sans aucune ligne : le solde est le solde d’ouverture, jamais « inconnu » ; découvert et zéro compris', () => {
    expect(soldeCompteBancaireCentimes(ecritures, 'B3', ouverture)).toBe(100_000)
    expect(soldeCompteBancaireCentimes([], 'B3', { centimes: -2_500, au: '2026-05-01' })).toBe(-2_500)
    expect(soldeCompteBancaireCentimes([], 'B3', { centimes: 0, au: '2026-05-01' })).toBe(0)
  })

  it('lignes datées du jour du solde d’ouverture ou d’avant : comptées pour l’avertissement (jour même compris, autres comptes exclus)', () => {
    expect(lignesAvantOuverture(ecritures, 'B1', ouverture)).toBe(2)
    expect(lignesAvantOuverture(ecritures, 'B1', { centimes: 0, au: '2026-04-30' })).toBe(1)
    expect(lignesAvantOuverture(ecritures, 'B1', { centimes: 0, au: '2026-04-19' })).toBe(0)
    expect(lignesAvantOuverture(ecritures, 'B1', { centimes: 0, au: '2026-06-03' })).toBe(4)
    expect(lignesAvantOuverture(ecritures, 'B1', null)).toBe(0)
    expect(lignesAvantOuverture(ecritures, 'B3', ouverture)).toBe(0)
  })

  it('arrêté en cours : solde compta de l’instant avec le solde d’ouverture du compte ; arrêté clôturé : figé', () => {
    const arrete: ArreteRapprochement = {
      id: 'A1',
      banqueId: 'B1',
      dateArrete: '2026-05-31',
      soldeBanqueCentimes: 87_950,
      soldeComptaCentimes: 0,
      statut: 'En cours',
      elements: [],
    }
    expect(avecSoldeComptaCourant(arrete, ecritures, ouverture).soldeComptaCentimes).toBe(87_950)
    expect(avecSoldeComptaCourant(arrete, ecritures).soldeComptaCentimes).toBe(52_950)
    expect(avecSoldeComptaCourant({ ...arrete, statut: 'Clôturé' }, ecritures, ouverture).soldeComptaCentimes).toBe(0)
    // Arrêté du jour même du solde d'ouverture : son solde compta est ce solde, les lignes de ce jour y sont déjà.
    expect(avecSoldeComptaCourant({ ...arrete, dateArrete: '2026-05-01' }, ecritures, ouverture).soldeComptaCentimes).toBe(100_000)
  })
})

describe('arrêté daté avant le solde d’ouverture (refusArreteAvantOuverture, point 5)', () => {
  const ouverture = { centimes: 100_000, au: '2026-05-01' }

  it('arrêté daté avant le jour du solde d’ouverture : refusé, « solde inconnu avant le JJ/MM/AAAA »', () => {
    expect(refusArreteAvantOuverture('2026-04-30', ouverture)).toBe(
      'Arrêté daté du 30/04/2026 : solde inconnu avant le 01/05/2026, date du solde d’ouverture du compte.',
    )
    expect(refusArreteAvantOuverture('2025-12-31', ouverture)).toContain('solde inconnu avant le 01/05/2026')
  })

  it('arrêté du jour même (solde de fin de journée) ou d’après, compte sans solde d’ouverture : aucun refus', () => {
    expect(refusArreteAvantOuverture('2026-05-01', ouverture)).toBeNull()
    expect(refusArreteAvantOuverture('2026-05-31', ouverture)).toBeNull()
    expect(refusArreteAvantOuverture('2026-04-30', null)).toBeNull()
  })
})

describe('changement du solde d’ouverture (verifierChangementSoldeOuverture)', () => {
  const avant = { centimes: 100_000, au: '2026-05-01' }
  const arrete = (dateArrete: string, statut: 'En cours' | 'Clôturé') => ({ dateArrete, statut })

  it('aucun changement : jamais refusé, même sur un compte clôturé ou sous un arrêté clôturé', () => {
    expect(() =>
      verifierChangementSoldeOuverture({ avant, apres: { ...avant }, compteActif: false, arretes: [arrete('2026-05-31', 'Clôturé')] }),
    ).not.toThrow()
    expect(() => verifierChangementSoldeOuverture({ avant: null, apres: null, compteActif: false, arretes: [arrete('2026-05-31', 'Clôturé')] })).not.toThrow()
  })

  it('compte clôturé : saisie, modification et suppression refusées', () => {
    for (const [a, b] of [
      [null, avant],
      [avant, { centimes: 1, au: '2026-05-01' }],
      [avant, null],
    ] as const)
      expect(() => verifierChangementSoldeOuverture({ avant: a, apres: b, compteActif: false, arretes: [] })).toThrow(
        'Compte bancaire clôturé : son solde d’ouverture ne se modifie plus.',
      )
  })

  it('arrêté clôturé daté du jour du solde d’ouverture ou d’après : modification et suppression refusées, déclôturer d’abord', () => {
    const arretes = [arrete('2026-05-31', 'Clôturé')]
    const refus = 'Solde d’ouverture non modifié : l’arrêté clôturé du 31/05/2026 couvre sa date. Déclôturer d’abord cet arrêté.'
    expect(() => verifierChangementSoldeOuverture({ avant, apres: { centimes: 1, au: '2026-05-01' }, compteActif: true, arretes })).toThrow(refus)
    expect(() => verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes })).toThrow(refus)
    // Première saisie sous un arrêté déjà clôturé : son solde compta figé ne la contient pas.
    expect(() => verifierChangementSoldeOuverture({ avant: null, apres: avant, compteActif: true, arretes })).toThrow(refus)
    // Arrêté daté du jour même du solde d'ouverture : couvert (son solde compta figé est ce solde, ou a été calculé sans lui).
    expect(() => verifierChangementSoldeOuverture({ avant: null, apres: avant, compteActif: true, arretes: [arrete('2026-05-01', 'Clôturé')] })).toThrow(
      /arrêté clôturé du 01\/05\/2026/,
    )
  })

  it('date déplacée : l’ancienne date et la nouvelle comptent toutes deux', () => {
    const arretes = [arrete('2026-05-31', 'Clôturé')]
    // Ancienne date couverte, nouvelle date avancée, toujours couverte : le solde figé contenait l'ancien solde d'ouverture.
    expect(() => verifierChangementSoldeOuverture({ avant, apres: { centimes: 100_000, au: '2026-05-15' }, compteActif: true, arretes })).toThrow(
      /Déclôturer d’abord/,
    )
    // Ancienne date postérieure à l'arrêté (enregistrée avant la règle du point 4), nouvelle date couverte.
    expect(() =>
      verifierChangementSoldeOuverture({ avant: { centimes: 100_000, au: '2026-06-01' }, apres: avant, compteActif: true, arretes }),
    ).toThrow(/Déclôturer d’abord/)
  })

  describe('solde d’ouverture daté après un arrêté du compte (point 4) : refusé', () => {
    const REGLE = 'Un solde d’ouverture se date avant le premier arrêté du compte, ou le même jour.'
    const juin = { centimes: 52_950, au: '2026-06-01' }
    /** Refus attendu, message ENTIER (toThrow avec un texte n'en vérifierait qu'une partie) : la règle, puis la marche à suivre. */
    const refusEntier = (arreteNomme: string, marche: string) =>
      new Error(`Solde d’ouverture refusé : daté du 01/06/2026, après le premier arrêté du compte (${arreteNomme}). ${REGLE} ${marche}`)

    it('après un arrêté clôturé : première saisie et déplacement de la date refusés, avec la date de cet arrêté et la marche à suivre', () => {
      const arretes = [arrete('2026-04-30', 'Clôturé')]
      const refus = refusEntier('30/04/2026, clôturé', 'Le dater au plus tard du 30/04/2026, après avoir déclôturé cet arrêté.')
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: juin, compteActif: true, arretes })).toThrow(refus)
      expect(() => verifierChangementSoldeOuverture({ avant: { centimes: 20_000, au: '2026-04-01' }, apres: juin, compteActif: true, arretes })).toThrow(refus)
    })

    it('ce refus passe avant « Déclôturer d’abord » : déclôturer ne suffirait pas, la date elle-même est refusée', () => {
      // Ancienne date couverte par l'arrêté clôturé du 31/05, nouvelle date postérieure à cet arrêté.
      expect(() =>
        verifierChangementSoldeOuverture({ avant, apres: { centimes: 100_000, au: '2026-06-01' }, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé')] }),
      ).toThrow(refusEntier('31/05/2026, clôturé', 'Le dater au plus tard du 31/05/2026, après avoir déclôturé cet arrêté.'))
    })

    it('après un arrêté en cours : refusé aussi (il serait daté avant le solde d’ouverture, ce que le point 5 refuse) ; l’abandonner est une issue', () => {
      // Premier arrêté en cours : c'est le seul arrêté du compte. Le clôturer ne changerait rien ; l'abandonner, si.
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: juin, compteActif: true, arretes: [arrete('2026-05-31', 'En cours')] })).toThrow(
        refusEntier('31/05/2026, en cours', 'Le dater au plus tard du 31/05/2026, ou abandonner d’abord cet arrêté en cours.'),
      )
    })

    it('plusieurs arrêtés : le refus nomme le premier arrêté du compte ; tous les arrêtés clôturés couvriraient la nouvelle date, à déclôturer un par un', () => {
      // Réponse du référent métier du 01/12/2026 (point 5, choix B) : la phrase de la PR 847, mot pour mot.
      const clotures = [arrete('2026-04-30', 'Clôturé'), arrete('2026-03-31', 'Clôturé')]
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: juin, compteActif: true, arretes: clotures })).toThrow(
        refusEntier('31/03/2026, clôturé', `Le dater au plus tard du 31/03/2026, après avoir déclôturé les arrêtés clôturés du compte ${UN_PAR_UN}`),
      )
      // L'arrêté en cours n'est pas le premier : l'abandonner ne suffit pas, mais c'est un préalable (voir le cas suivant).
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: juin, compteActif: true, arretes: [arrete('2026-05-31', 'En cours'), ...clotures] })).toThrow(
        refusEntier(
          '31/03/2026, clôturé',
          `Le dater au plus tard du 31/03/2026, après avoir abandonné l’arrêté en cours du 31/05/2026, puis déclôturé les arrêtés clôturés du compte ${UN_PAR_UN}`,
        ),
      )
    })

    it('premier arrêté clôturé et arrêté en cours sur le compte : le refus dit d’abandonner l’arrêté en cours avant de déclôturer (la déclôture est refusée tant qu’il existe)', () => {
      // Retour de relecture du 28/11/2026 : sans cet abandon, « Déclôturer » répond « Déclôture refusée : un arrêté est en cours sur ce compte. »
      const arretes = [arrete('2026-04-30', 'Clôturé'), arrete('2026-06-03', 'En cours')]
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: juin, compteActif: true, arretes })).toThrow(
        refusEntier(
          '30/04/2026, clôturé',
          'Le dater au plus tard du 30/04/2026, après avoir abandonné l’arrêté en cours du 03/06/2026, puis déclôturé celui du 30/04/2026.',
        ),
      )
    })

    it('la marche à suivre du refus mène au but : daté au plus tard du premier arrêté, le solde d’ouverture passe, ou reçoit « Déclôturer d’abord »', () => {
      const mars = { centimes: 52_950, au: '2026-03-31' }
      // Premier arrêté en cours : la date conseillée est admise ; l'arrêté abandonné (hors des arrêtés qui comptent), toute date l'est.
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: { ...juin, au: '2026-05-31' }, compteActif: true, arretes: [arrete('2026-05-31', 'En cours')] })).not.toThrow()
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: juin, compteActif: true, arretes: [] })).not.toThrow()
      // Premier arrêté clôturé : à la date conseillée, le refus voisin demande la déclôture, que le message annonçait.
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: mars, compteActif: true, arretes: [arrete('2026-03-31', 'Clôturé')] })).toThrow(/Déclôturer d’abord cet arrêté/)
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: mars, compteActif: true, arretes: [arrete('2026-03-31', 'En cours')] })).not.toThrow()
    })

    it('le jour même du premier arrêté : pas « après » (solde de fin de journée) ; en cours, il se recalcule ; clôturé, il couvre la date', () => {
      const jourMeme = { centimes: 52_950, au: '2026-05-31' }
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: jourMeme, compteActif: true, arretes: [arrete('2026-05-31', 'En cours')] })).not.toThrow()
      expect(() => verifierChangementSoldeOuverture({ avant: null, apres: jourMeme, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé')] })).toThrow(
        'Solde d’ouverture non modifié : l’arrêté clôturé du 31/05/2026 couvre sa date. Déclôturer d’abord cet arrêté.',
      )
    })

    it('solde d’ouverture déjà daté après un arrêté (enregistré avant cette règle) : inchangé ou retiré, admis ; autre montant à la même date, refusé', () => {
      const arretes = [arrete('2026-04-30', 'Clôturé')]
      expect(() => verifierChangementSoldeOuverture({ avant: juin, apres: { ...juin }, compteActif: true, arretes })).not.toThrow()
      expect(() => verifierChangementSoldeOuverture({ avant: juin, apres: null, compteActif: true, arretes })).not.toThrow()
      expect(() => verifierChangementSoldeOuverture({ avant: juin, apres: { centimes: 1, au: '2026-06-01' }, compteActif: true, arretes })).toThrow(/Solde d’ouverture refusé/)
    })
  })

  it('plusieurs arrêtés clôturés couvrent la date : le message les compte et nomme le dernier, seul à pouvoir être déclôturé', () => {
    const arretes = [arrete('2026-05-10', 'Clôturé'), arrete('2026-05-31', 'Clôturé'), arrete('2026-04-30', 'Clôturé')]
    // Message ENTIER ; réponse du référent métier du 01/12/2026 (point 5, choix B) : la phrase de la PR 847, mot pour mot.
    expect(() => verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes })).toThrow(
      new Error(
        `Solde d’ouverture non modifié : 2 arrêtés clôturés couvrent sa date. Les déclôturer d’abord, en commençant par celui du 31/05/2026, ${UN_PAR_UN}`,
      ),
    )
  })

  it('un seul arrêté clôturé, à déclôturer ou couvrant la date : la phrase « un par un… » n’est pas dite (rien à enchaîner)', () => {
    const messages = [
      () => verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé')] }),
      () => verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé'), arrete('2026-06-30', 'En cours')] }),
      () => verifierChangementSoldeOuverture({ avant: null, apres: { centimes: 1, au: '2026-06-01' }, compteActif: true, arretes: [arrete('2026-04-30', 'Clôturé')] }),
      () => verifierChangementSoldeOuverture({ avant: null, apres: { centimes: 1, au: '2026-06-01' }, compteActif: true, arretes: [arrete('2026-04-30', 'Clôturé'), arrete('2026-06-03', 'En cours')] }),
    ]
    for (const refuser of messages) {
      expect(refuser).toThrow(/^Solde d’ouverture /)
      expect(refuser).not.toThrow(/un par un|Un abandon est définitif/)
    }
  })

  it('refusDeclotureUnParUn (q858b-02, décision du 02/12/2026) : reconnaît les deux refus qui disent de déclôturer un par un, et eux seuls', () => {
    const message = (apres: { centimes: number; au: string } | null, arretes: Pick<ArreteRapprochement, 'dateArrete' | 'statut'>[]): string => {
      try {
        verifierChangementSoldeOuverture({ avant: apres === null ? avant : null, apres, compteActif: true, arretes })
      } catch (erreur) {
        return erreur instanceof Error ? erreur.message : String(erreur)
      }
      throw new Error('Refus attendu.')
    }
    const deux = [arrete('2026-04-30', 'Clôturé'), arrete('2026-05-31', 'Clôturé')]
    const juin = { centimes: 1, au: '2026-06-01' }
    const enCours = arrete('2026-06-03', 'En cours')
    expect(refusDeclotureUnParUn(message(juin, deux))).toBe(true)
    expect(refusDeclotureUnParUn(message(juin, [...deux, enCours]))).toBe(true)
    expect(refusDeclotureUnParUn(message({ ...juin, au: '2026-03-31' }, deux))).toBe(true)
    expect(refusDeclotureUnParUn(message({ ...juin, au: '2026-03-31' }, [...deux, enCours]))).toBe(true)
    // Un seul arrêté clôturé, arrêté en cours seul, compte clôturé, saisie illisible : refus ordinaires.
    expect(refusDeclotureUnParUn(message(juin, [deux[0]]))).toBe(false)
    expect(refusDeclotureUnParUn(message({ ...juin, au: '2026-03-31' }, [deux[0], enCours]))).toBe(false)
    expect(refusDeclotureUnParUn(message(juin, [arrete('2026-05-31', 'En cours')]))).toBe(false)
    expect(refusDeclotureUnParUn('Compte bancaire clôturé : son solde d’ouverture ne se modifie plus.')).toBe(false)
    expect(refusDeclotureUnParUn('')).toBe(false)
  })

  it('refusChangementSoldeOuverture : le refus en texte, ou null ; verifierChangementSoldeOuverture lève le même', () => {
    const changement = (arretes: Pick<ArreteRapprochement, 'dateArrete' | 'statut'>[], compteActif = true) => ({ avant: null, apres: avant, compteActif, arretes })
    expect(refusChangementSoldeOuverture(changement([]))).toBeNull()
    expect(refusChangementSoldeOuverture(changement([arrete('2026-05-31', 'En cours')]))).toBeNull()
    for (const refuse of [changement([], false), changement([arrete('2026-05-31', 'Clôturé')]), changement([arrete('2026-01-31', 'En cours')])]) {
      const refus = refusChangementSoldeOuverture(refuse)
      expect(refus).toMatch(/olde d’ouverture/)
      expect(() => verifierChangementSoldeOuverture(refuse)).toThrow(new Error(refus ?? ''))
    }
  })

  it('la phrase reprise est celle du refus d’import de la PR 847, mot pour mot', () => {
    const motif = motifPeriodeArretee({ lignes: 2, dateArrete: '2026-05-31', arreteEnCours: null, arretesConcernes: 2, plusAncienArrete: '2026-04-30' })
    expect(motif).toContain(`déclôturer ces arrêtés ${UN_PAR_UN}`)
    expect(motif.endsWith(UN_PAR_UN)).toBe(true)
  })

  it('arrêté en cours sur le compte : le refus dit de l’abandonner avant de déclôturer (la déclôture est refusée tant qu’il existe)', () => {
    const enCours = arrete('2026-06-30', 'En cours')
    expect(() =>
      verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé'), enCours] }),
    ).toThrow(
      'Solde d’ouverture non modifié : l’arrêté clôturé du 31/05/2026 couvre sa date. Déclôturer d’abord cet arrêté (après avoir abandonné l’arrêté en cours du 30/06/2026).',
    )
    const plusieurs = [arrete('2026-05-10', 'Clôturé'), enCours, arrete('2026-05-31', 'Clôturé')]
    expect(() => verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes: plusieurs })).toThrow(
      new Error(
        `Solde d’ouverture non modifié : 2 arrêtés clôturés couvrent sa date. Les déclôturer d’abord, en commençant par celui du 31/05/2026 (après avoir abandonné l’arrêté en cours du 30/06/2026), ${UN_PAR_UN}`,
      ),
    )
  })

  it('arrêté en cours daté du jour du solde d’ouverture ou d’après, sans arrêté clôturé : aucun refus (l’arrêté en cours se recalcule)', () => {
    const arretes = [arrete('2026-05-31', 'En cours')]
    expect(() => verifierChangementSoldeOuverture({ avant, apres: null, compteActif: true, arretes })).not.toThrow()
    expect(() => verifierChangementSoldeOuverture({ avant: null, apres: avant, compteActif: true, arretes })).not.toThrow()
    expect(() => verifierChangementSoldeOuverture({ avant, apres: { centimes: 1, au: '2026-05-01' }, compteActif: true, arretes })).not.toThrow()
  })
})

describe('arrêtés clôturés qui couvrent seuls la date d’un solde d’ouverture (couvertureSoldeOuverture, réponses du référent métier du 07/12/2026, #958 · c3 B)', () => {
  const avril = { centimes: 125_000, au: '2026-04-30' }
  const arrete = (dateArrete: string, statut: 'En cours' | 'Clôturé') => ({ dateArrete, statut })

  it('arrêtés clôturés datés du jour du solde d’ouverture ou d’après, sans arrêté daté avant lui : leurs dates, du plus récent au plus ancien', () => {
    expect(couvertureSoldeOuverture(avril, [arrete('2026-05-05', 'Clôturé')])).toEqual({ clotures: ['2026-05-05'], enCours: null })
    // Le jour même : il couvre la date (solde de fin de journée).
    expect(couvertureSoldeOuverture(avril, [arrete('2026-04-30', 'Clôturé')])).toEqual({ clotures: ['2026-04-30'], enCours: null })
    // Plusieurs, et l'arrêté en cours à abandonner avant toute déclôture.
    expect(couvertureSoldeOuverture(avril, [arrete('2026-05-05', 'Clôturé'), arrete('2026-06-02', 'En cours'), arrete('2026-05-31', 'Clôturé')])).toEqual({
      clotures: ['2026-05-31', '2026-05-05'],
      enCours: '2026-06-02',
    })
  })

  it('aucun arrêté clôturé, ou un arrêté du compte daté avant le solde d’ouverture (sa date même est refusée) : null', () => {
    expect(couvertureSoldeOuverture(avril, [])).toBeNull()
    expect(couvertureSoldeOuverture(avril, [arrete('2026-05-31', 'En cours')])).toBeNull()
    expect(couvertureSoldeOuverture(avril, [arrete('2026-04-15', 'Clôturé')])).toBeNull()
    expect(couvertureSoldeOuverture(avril, [arrete('2026-04-15', 'Clôturé'), arrete('2026-05-31', 'Clôturé')])).toBeNull()
    expect(couvertureSoldeOuverture(avril, [arrete('2026-04-15', 'En cours')])).toBeNull()
  })

  it('d’accord avec le refus de l’enregistrement : non null, c’est le refus « Déclôturer d’abord » ; null, aucun refus ou celui de la date', () => {
    const cas = [
      [],
      [arrete('2026-05-05', 'Clôturé')],
      [arrete('2026-04-30', 'Clôturé'), arrete('2026-05-31', 'En cours')],
      [arrete('2026-05-05', 'Clôturé'), arrete('2026-05-31', 'Clôturé')],
      [arrete('2026-04-15', 'Clôturé')],
      [arrete('2026-04-15', 'En cours')],
      [arrete('2026-05-31', 'En cours')],
    ]
    for (const arretes of cas) {
      const refus = refusChangementSoldeOuverture({ avant: null, apres: avril, compteActif: true, arretes })
      if (couvertureSoldeOuverture(avril, arretes)) expect(refus).toMatch(/^Solde d’ouverture non modifié : .* couvre(nt)? sa date\. /)
      else expect(refus === null || refus.startsWith('Solde d’ouverture refusé')).toBe(true)
    }
  })

  it('UN_PAR_UN, exporté pour la proposition : la phrase des deux refus, mot pour mot', () => {
    expect(UN_PAR_UN_DOMAINE).toBe(UN_PAR_UN)
  })
})

describe('retrait d’un solde d’ouverture illisible (décision du 28/11/2026, #848 · 9, choix B)', () => {
  const lisible = { centimes: 100_000, au: '2026-05-01' }
  const arrete = (dateArrete: string, statut: 'En cours' | 'Clôturé') => ({ dateArrete, statut })
  const REFUS = 'Solde d’ouverture non modifié : l’arrêté clôturé du 31/05/2026 couvre sa date. Déclôturer d’abord cet arrêté.'

  it('soldeOuvertureChange : vider les deux champs d’un solde d’ouverture illisible le change (retrait) ; sans illisible, rien ne change', () => {
    expect(soldeOuvertureChange({ avant: null, avantIllisible: true, apres: null })).toBe(true)
    expect(soldeOuvertureChange({ avant: null, avantIllisible: false, apres: null })).toBe(false)
    expect(soldeOuvertureChange({ avant: null, apres: null })).toBe(false)
    expect(soldeOuvertureChange({ avant: null, avantIllisible: true, apres: lisible })).toBe(true)
    expect(soldeOuvertureChange({ avant: lisible, apres: { ...lisible } })).toBe(false)
    expect(soldeOuvertureChange({ avant: lisible, apres: null })).toBe(true)
  })

  it('retraitSoldeOuvertureIllisible : vrai pour les deux champs vidés sur un solde d’ouverture illisible seulement (aucun arrêté à lire)', () => {
    expect(retraitSoldeOuvertureIllisible({ avant: null, avantIllisible: true, apres: null })).toBe(true)
    expect(retraitSoldeOuvertureIllisible({ avant: null, avantIllisible: true, apres: lisible })).toBe(false)
    expect(retraitSoldeOuvertureIllisible({ avant: null, avantIllisible: false, apres: null })).toBe(false)
    expect(retraitSoldeOuvertureIllisible({ avant: null, apres: null })).toBe(false)
    expect(retraitSoldeOuvertureIllisible({ avant: lisible, avantIllisible: false, apres: null })).toBe(false)
  })

  it('compte actif : retrait admis, même sous un arrêté clôturé ou en cours (il n’entrait dans aucun solde, ni dans un solde compta figé)', () => {
    for (const arretes of [[], [arrete('2026-05-31', 'Clôturé')], [arrete('2026-04-30', 'Clôturé'), arrete('2026-05-31', 'En cours')]])
      expect(refusChangementSoldeOuverture({ avant: null, avantIllisible: true, apres: null, compteActif: true, arretes })).toBeNull()
  })

  it('compte clôturé : retrait refusé, comme tout changement de son solde d’ouverture', () => {
    expect(() => verifierChangementSoldeOuverture({ avant: null, avantIllisible: true, apres: null, compteActif: false, arretes: [] })).toThrow(
      'Compte bancaire clôturé : son solde d’ouverture ne se modifie plus.',
    )
  })

  it('remplacé par un solde d’ouverture lisible : les règles d’une première saisie, inchangées', () => {
    expect(refusChangementSoldeOuverture({ avant: null, avantIllisible: true, apres: lisible, compteActif: true, arretes: [] })).toBeNull()
    expect(
      refusChangementSoldeOuverture({ avant: null, avantIllisible: true, apres: lisible, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé')] }),
    ).toBe(REFUS)
  })

  it('solde d’ouverture lisible : le retirer reste refusé sous un arrêté clôturé qui couvre sa date (protection gardée)', () => {
    expect(refusChangementSoldeOuverture({ avant: lisible, avantIllisible: false, apres: null, compteActif: true, arretes: [arrete('2026-05-31', 'Clôturé')] })).toBe(
      REFUS,
    )
  })
})

describe('vue « Comptes bancaires du mandat » avec un solde d’ouverture', () => {
  const compte = (surcharge: Partial<Banque>): Banque => ({
    id: 'B1',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
    createdBy: null,
    updatedBy: null,
    coproprieteId: 'C1',
    nature: 'courant',
    libelle: 'Compte principal',
    iban: null,
    actif: true,
    ...surcharge,
  })
  const ecritures = [ecriture('512-B1', 200, 'debit', new Date(2026, 3, 20)), ecriture('512-B1', 450, 'debit', new Date(2026, 4, 10))]
  const vue = (comptes: Banque[]) =>
    vueComptesBancaires({ comptes, ecritures, reglagesCabinet: null, choixMandat: null, fondement: 'art. 46 — carence', aujourdhui: AUJOURDHUI })

  it('solde affiché : solde d’ouverture plus les lignes datées après son jour ; lignes de ce jour ou d’avant comptées à part', () => {
    const [affiche] = vue([compte({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' })]).comptes
    expect(affiche).toMatchObject({ soldeCentimes: 145_000, soldeOuverture: { centimes: 100_000, au: '2026-05-01' }, lignesAvantOuverture: 1 })
    // Solde d'ouverture daté du jour d'une ligne (10/05) : elle y est déjà, le solde affiché est le solde d'ouverture.
    const [jourMeme] = vue([compte({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-10' })]).comptes
    expect(jourMeme).toMatchObject({ soldeCentimes: 100_000, lignesAvantOuverture: 2, soldeOuvertureIllisible: false })
  })

  it('sans solde d’ouverture : solde des lignes importées, comme avant ; aucune ligne : solde inconnu', () => {
    expect(vue([compte({})]).comptes[0]).toMatchObject({ soldeCentimes: 65_000, soldeOuverture: null, lignesAvantOuverture: 0, soldeOuvertureIllisible: false })
    expect(vue([compte({ id: 'B2' })]).comptes[0].soldeCentimes).toBeNull()
  })

  it('solde d’ouverture enregistré sans date ou mal formé (point 8) : hors du solde, comme avant, mais marqué pour être signalé', () => {
    for (const illisible of [{ soldeOuvertureCentimes: 100_000 }, { soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '01/05/2026' }, { soldeOuvertureAu: '2026-05-01' }])
      expect(vue([compte(illisible)]).comptes[0]).toMatchObject({ soldeCentimes: 65_000, soldeOuverture: null, lignesAvantOuverture: 0, soldeOuvertureIllisible: true })
  })

  it('compte clôturé : son solde d’ouverture reste dans son solde', () => {
    expect(vue([compte({ actif: false, soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' })]).comptes[0].soldeCentimes).toBe(145_000)
  })

  it('comptes repris : seuls ceux sans solde d’ouverture gardent un solde inconnu ; le contrôle « à solder » lit le solde des autres (décision du 28/11/2026, point 6)', () => {
    const repris = (id: string, surcharge: Partial<Banque> = {}) => compte({ id, nature: 'repris_ancien_gestionnaire', ...surcharge })
    const ouvert = { soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' }
    const rendue = vueComptesBancaires({
      comptes: [repris('B1', ouvert), repris('B2'), repris('B3', { actif: false }), repris('B4', { actif: false, ...ouvert }), compte({ id: 'B5', ...ouvert })],
      ecritures,
      reglagesCabinet: { modeParDefaut: 'compte_separe_syndicat' },
      choixMandat: null,
      fondement: 'art. 46 — carence',
      aujourdhui: AUJOURDHUI,
    })
    expect(rendue.reprisSansSoldeConnu).toBe(1)
    // Rappel réactivé : le seul compte repris actif au solde d'ouverture saisi (1 450,00 €) le déclenche, une fois ; ni le
    // compte repris sans solde d'ouverture, ni les comptes repris clôturés, ni le compte courant
    // (rappel-compte-repris-vue.test.ts).
    expect(rendue.controle?.anomalies.map((anomalie) => anomalie.code)).toEqual(['compte_repris_a_solder'])
    // Le contrôle tourne : aucun compte repris au solde connu n'est laissé sans rappel.
    expect(rendue.reprisRappelNonLance).toBe(0)
  })
})

describe('analyse d’un relevé : lignes datées du jour du solde d’ouverture du compte choisi, ou d’avant (point 3)', () => {
  const CSV = ['Date;Libellé;Montant', '28/04/2026;VIR AVRIL;200,00', '30/04/2026;PRLV AVRIL;-50,00', '01/05/2026;VIR MAI;450,00'].join('\n')
  // L'avertissement est ajouté à l'affichage (décision du 02/12/2026, correctif) : il suit le solde d'ouverture du compte.
  const analyser = (soldeOuverture: { centimes: number; au: string } | null) =>
    avecSoldeOuverture(analyserReleve({ texte: CSV, compte: { id: 'B1', iban: null }, lignesBanque: [], personnes: [] }), soldeOuverture, null)

  it('avertissement, sans rien écarter : ces lignes n’entreront pas dans le solde du compte ; le jour même compte', () => {
    const analyse = analyser({ centimes: 100_000, au: '2026-04-30' })
    expect(analyse.retenues).toHaveLength(3)
    expect(analyse.avertissements).toEqual([
      '2 lignes datées au plus tard du 30/04/2026, date du solde d’ouverture du compte : tenues pour déjà comprises dans ce solde, elles n’entreront pas dans le solde du compte.',
    ])
    expect(analyser({ centimes: 100_000, au: '2026-05-01' }).avertissements).toEqual([
      '3 lignes datées au plus tard du 01/05/2026, date du solde d’ouverture du compte : tenues pour déjà comprises dans ce solde, elles n’entreront pas dans le solde du compte.',
    ])
    expect(analyser({ centimes: 100_000, au: '2026-04-28' }).avertissements).toEqual([
      '1 ligne datée au plus tard du 28/04/2026, date du solde d’ouverture du compte : tenue pour déjà comprise dans ce solde, elle n’entrera pas dans le solde du compte.',
    ])
  })

  it('toutes les lignes après la date, ou compte sans solde d’ouverture : aucun avertissement', () => {
    expect(analyser({ centimes: 100_000, au: '2026-04-27' }).avertissements).toEqual([])
    expect(analyser(null).avertissements).toEqual([])
    expect(analyserReleve({ texte: CSV, compte: { id: 'B1', iban: null }, lignesBanque: [], personnes: [] }).avertissements).toEqual([])
  })
})

import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { comptesLisibles, type EcritureSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import {
  propositionSoldeOuverture,
  type EntreePropositionSoldeOuverture,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/solde-ouverture-propose'
import type { Banque } from '@/lib/administrateur-judiciaire/db/schema'
import { ancienSoldePremierReleve, type ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import type { StatutArrete } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'

/**
 * Solde d'ouverture proposé depuis le premier relevé importé (décision du 28/11/2026, #858 · 8, choix A du référent
 * métier) : sans solde d'ouverture, le premier arrêté ne tombe pas juste, l'écart étant l'ancien solde du premier relevé
 * importé. L'écran propose ce montant et la date de cet ancien solde, recopiés tels quels (#848 · 2, choix B : solde de
 * fin de journée) ; l'utilisateur le voit et le confirme. Rien n'est proposé quand un solde d'ouverture lisible existe,
 * quand le premier relevé n'a pas d'ancien solde lisible, ni quand l'enregistrement de ce solde serait refusé ou
 * aussitôt signalé (arrêtés du compte, compte clôturé puis recréé au même IBAN). Un relevé annulé ne compte plus.
 * Fonctions pures, données fictives.
 */

const IBAN = 'FR7612345000100001234567849'
const AUJOURDHUI = '2026-06-04'

const releve = (id: string, dateOuverture: string, dateCloture: string, soldeOuvertureMineur: number, surcharge: Partial<ReleveImporte> = {}): ReleveImporte => ({
  id,
  coproprieteId: 'C2',
  banqueId: 'B2',
  format: 'camt053',
  rang: 1,
  decimales: 2,
  nombreMouvements: 0,
  nombreMouvementsRepris: 0,
  dateImport: '2026-06-01',
  compte: { iban: IBAN, rib: null, autreIdentifiant: null, titulaire: null },
  devise: 'EUR',
  identifiant: id,
  numeroSequence: null,
  dateOuverture,
  dateCloture,
  soldeOuvertureMineur,
  soldeClotureMineur: soldeOuvertureMineur,
  totalCreditsMineur: 0,
  totalDebitsMineur: 0,
  ...surcharge,
})

const ANNULE = { annulation: { le: '2026-06-02', motif: 'autre' as const, precision: 'Relevé d’essai', lignes: 0, aVentiler: 0 } }

/** Relevés du compte B2, enregistrés le plus récent d'abord : le premier est celui de l'ancien solde le plus ancien. */
const MAI = releve('R-MAI', '2026-05-05', '2026-05-31', 47_294)
const AVRIL = releve('R-AVRIL', '2026-04-30', '2026-05-05', 125_000)

describe('ancien solde du premier relevé importé d’un compte (ancienSoldePremierReleve)', () => {
  it('premier relevé : celui dont l’ancien solde est le plus ancien, quel que soit l’ordre de l’import ; montant et date tels quels', () => {
    expect(ancienSoldePremierReleve([MAI, AVRIL], 'B2')).toEqual({ centimes: 125_000, au: '2026-04-30', releve: AVRIL })
    // Découvert : montant négatif, tel quel.
    expect(ancienSoldePremierReleve([releve('R1', '2026-04-30', '2026-05-05', -35_050)], 'B2')).toMatchObject({ centimes: -35_050 })
  })

  it('aucun relevé du compte : rien ; les relevés des autres comptes ne comptent pas', () => {
    expect(ancienSoldePremierReleve([], 'B2')).toBeNull()
    expect(ancienSoldePremierReleve([{ ...AVRIL, banqueId: 'B1' }], 'B2')).toBeNull()
    expect(ancienSoldePremierReleve([{ ...AVRIL, banqueId: 'B1' }, MAI], 'B2')).toMatchObject({ au: '2026-05-05' })
  })

  it('relevé annulé : il ne compte plus, le premier relevé en place prend sa place', () => {
    expect(ancienSoldePremierReleve([MAI, { ...AVRIL, ...ANNULE }], 'B2')).toEqual({ centimes: 47_294, au: '2026-05-05', releve: MAI })
    expect(ancienSoldePremierReleve([{ ...AVRIL, ...ANNULE }], 'B2')).toBeNull()
  })

  it('premier relevé sans ancien solde lisible (autre devise, autres décimales, montant illisible) : rien, sans passer au relevé suivant', () => {
    for (const illisible of [{ devise: 'USD' }, { decimales: 3 }, { soldeOuvertureMineur: 12.5 }, { soldeOuvertureMineur: Number.NaN }])
      expect(ancienSoldePremierReleve([MAI, { ...AVRIL, ...illisible }], 'B2')).toBeNull()
  })

  it('date d’ancien solde illisible sur un relevé du compte : le premier relevé ne se reconnaît pas, rien', () => {
    expect(ancienSoldePremierReleve([MAI, { ...AVRIL, dateOuverture: '30/04/2026' }], 'B2')).toBeNull()
  })

  it('deux relevés à la même date d’ancien solde : proposé s’ils ont le même ancien solde, rien sinon', () => {
    const jumeau = releve('R-AVRIL-BIS', '2026-04-30', '2026-05-02', 125_000)
    expect(ancienSoldePremierReleve([MAI, AVRIL, jumeau], 'B2')).toEqual({ centimes: 125_000, au: '2026-04-30', releve: AVRIL })
    expect(ancienSoldePremierReleve([MAI, AVRIL, { ...jumeau, soldeOuvertureMineur: 100_000 }], 'B2')).toBeNull()
  })
})

const banque = (id: string, surcharge: Partial<Banque> = {}): Banque => ({
  id,
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  coproprieteId: 'C2',
  nature: 'courant',
  libelle: 'Compte principal',
  iban: IBAN,
  actif: true,
  ...surcharge,
})

const ecriture = (banqueId: string, jour: string, montant: number): EcritureSolde => {
  const [annee, mois, date] = jour.split('-').map(Number)
  return { compte: `512-${banqueId}`, date: new Date(annee, mois - 1, date), montant: Math.abs(montant), sens: montant >= 0 ? 'debit' : 'credit' }
}

const arrete = (dateArrete: string, statut: StatutArrete) => ({ dateArrete, statut })

/** Sans autre précision : compte B2 actif sans solde d'ouverture, relevés d'avril et de mai, aucun arrêté, au 04/06/2026. */
function proposer(suite: Partial<EntreePropositionSoldeOuverture> & { banques?: readonly Banque[] } = {}) {
  const { banques = [banque('B2')], ...reste } = suite
  const ecritures = reste.ecritures ?? []
  const comptes = comptesLisibles(banques, ecritures)
  return propositionSoldeOuverture({
    compte: comptes.find((compte) => compte.id === 'B2') ?? null,
    iban: IBAN,
    comptes,
    ecritures,
    releves: [MAI, AVRIL],
    arretes: [],
    aujourdhui: AUJOURDHUI,
    ...reste,
  })
}

const TITRE = 'Solde d’ouverture proposé : 1 250,00 € au 30/04/2026'
const TEXTE =
  'Ancien solde du premier relevé importé sur ce compte (relevé du 30/04/2026 au 05/05/2026). « Reprendre ce solde » remplit les deux champs ; il n’est gardé qu’après « Enregistrer ».'

/** Première phrase du texte : d'où vient le solde proposé. */
const ORIGINE = 'Ancien solde du premier relevé importé sur ce compte (relevé du 30/04/2026 au 05/05/2026).'
/**
 * Phrase qui remplace celle du bouton sous un arrêté clôturé qui couvre la date de l'ancien solde : celle de la simulation
 * validée (réponses du référent métier du 07/12/2026, #958 · c3 B), espace insécable avant le deux-points.
 */
const DECLOTURER = (jour: string, suite = '') =>
  `L’arrêté clôturé du ${jour} couvre sa date : pour reprendre ce solde, déclôturer d’abord cet arrêté${suite}.`

describe('solde d’ouverture proposé dans « Modifier » (propositionSoldeOuverture)', () => {
  it('compte sans solde d’ouverture : l’ancien solde du premier relevé importé, sa date, et les textes affichés', () => {
    expect(proposer()).toEqual({ centimes: 125_000, au: '2026-04-30', titre: TITRE, texte: TEXTE, reprenable: true })
    expect(TEXTE.startsWith(`${ORIGINE} `)).toBe(true)
  })

  it('solde d’ouverture lisible déjà saisi : rien ; illisible (hors de tout solde) : proposé', () => {
    expect(proposer({ banques: [banque('B2', { soldeOuvertureCentimes: 0, soldeOuvertureAu: '2026-04-01' })] })).toBeNull()
    expect(proposer({ banques: [banque('B2', { soldeOuvertureCentimes: 100_000 })] })).toMatchObject({ centimes: 125_000, au: '2026-04-30' })
  })

  it('nouveau compte, compte clôturé, aucun relevé en place, ou arrêtés du compte pas encore connus : rien', () => {
    expect(proposer({ compte: null })).toBeNull()
    expect(proposer({ banques: [banque('B2', { actif: false })] })).toBeNull()
    expect(proposer({ releves: [] })).toBeNull()
    expect(proposer({ releves: [{ ...AVRIL, ...ANNULE }] })).toBeNull()
    expect(proposer({ arretes: null })).toBeNull()
  })

  it('premier relevé annulé : l’ancien solde du relevé suivant', () => {
    expect(proposer({ releves: [MAI, { ...AVRIL, ...ANNULE }] })).toMatchObject({ centimes: 47_294, au: '2026-05-05' })
  })

  it('daté au plus tard du premier arrêté du compte : proposé ; un arrêté daté avant lui le ferait refuser : rien', () => {
    expect(proposer({ arretes: [arrete('2026-04-30', 'En cours')] })).toMatchObject({ au: '2026-04-30' })
    expect(proposer({ arretes: [arrete('2026-05-31', 'En cours')] })).toMatchObject({ au: '2026-04-30' })
    expect(proposer({ arretes: [arrete('2026-04-15', 'En cours')] })).toBeNull()
    expect(proposer({ arretes: [arrete('2026-04-15', 'Clôturé')] })).toBeNull()
  })

  it('arrêté clôturé daté du jour de l’ancien solde ou d’après : proposé quand même, sans bouton, avec la phrase qui dit de le déclôturer d’abord (réponses du référent métier du 07/12/2026, #958 · c3 B)', () => {
    expect(proposer({ arretes: [arrete('2026-05-05', 'Clôturé')] })).toEqual({
      centimes: 125_000,
      au: '2026-04-30',
      titre: TITRE,
      texte: `${ORIGINE} ${DECLOTURER('05/05/2026')}`,
      reprenable: false,
    })
    // Le jour même de l'ancien solde : l'arrêté couvre sa date (solde de fin de journée).
    expect(proposer({ arretes: [arrete('2026-04-30', 'Clôturé')] })).toMatchObject({ texte: `${ORIGINE} ${DECLOTURER('30/04/2026')}`, reprenable: false })
  })

  it('arrêté clôturé daté avant l’ancien solde : rien (la date même serait refusée), comme avant', () => {
    expect(proposer({ arretes: [arrete('2026-04-15', 'Clôturé'), arrete('2026-05-05', 'Clôturé')] })).toBeNull()
  })

  it('arrêté en cours en plus, ou plusieurs arrêtés clôturés : la phrase le dit, comme le refus d’« Enregistrer »', () => {
    expect(proposer({ arretes: [arrete('2026-05-05', 'Clôturé'), arrete('2026-05-31', 'En cours')] })).toMatchObject({
      texte: `${ORIGINE} ${DECLOTURER('05/05/2026', ' (après avoir abandonné l’arrêté en cours du 31/05/2026)')}`,
      reprenable: false,
    })
    expect(proposer({ arretes: [arrete('2026-05-05', 'Clôturé'), arrete('2026-05-31', 'Clôturé')] })).toMatchObject({
      texte:
        `${ORIGINE} 2 arrêtés clôturés couvrent sa date : pour reprendre ce solde, les déclôturer d’abord, en commençant par celui du 31/05/2026, ` +
        'un par un, du plus récent au plus ancien, en abandonnant chaque arrêté déclôturé avant de déclôturer le précédent. Un abandon est définitif : l’arrêté abandonné est à refaire.',
      reprenable: false,
    })
  })

  it('arrêté clôturé, mais compte clôturé, premier relevé sans ancien solde lisible ou daté après aujourd’hui : rien, comme sans arrêté', () => {
    const cloture = [arrete('2026-05-05', 'Clôturé')]
    expect(proposer({ arretes: cloture, banques: [banque('B2', { actif: false })] })).toBeNull()
    expect(proposer({ arretes: cloture, releves: [MAI, { ...AVRIL, devise: 'USD' }] })).toBeNull()
    expect(proposer({ arretes: [arrete('2026-10-31', 'Clôturé')], releves: [releve('R-OCT', '2026-09-30', '2026-10-05', 125_000)] })).toBeNull()
  })

  it('ancien solde daté après aujourd’hui ou d’une année improbable : rien (la saisie le refuserait)', () => {
    expect(proposer({ releves: [releve('R-OCT', '2026-09-30', '2026-10-05', 125_000)] })).toBeNull()
    expect(proposer({ releves: [releve('R-ANCIEN', '1850-04-30', '1850-05-05', 125_000)] })).toBeNull()
  })

  it('compte clôturé puis recréé au même IBAN : proposé s’il est daté du dernier jour connu du compte clôturé ou d’après, rien avant (#934 · c2)', () => {
    const cloture = banque('B1', { actif: false })
    // Dernier jour connu du compte clôturé : 20/04/2026, avant l'ancien solde du 30/04/2026.
    expect(proposer({ banques: [cloture, banque('B2')], ecritures: [ecriture('B1', '2026-04-20', 500)] })).toMatchObject({ au: '2026-04-30' })
    expect(proposer({ banques: [cloture, banque('B2')], ecritures: [ecriture('B1', '2026-04-30', 500)] })).toMatchObject({ au: '2026-04-30' })
    // Dernier jour connu du compte clôturé : 02/05/2026, après lui : l'avertissement #934 · c2 le dirait à remplacer.
    expect(proposer({ banques: [cloture, banque('B2')], ecritures: [ecriture('B1', '2026-05-02', 500)] })).toBeNull()
  })

  /**
   * Arrêté clôturé qui couvre l'ancien solde, sur un compte recréé au même IBAN (#958 · c3 B croisé avec #934 · c2 A et
   * #958 · c4 A) : sous l'arrêté clôturé, l'avertissement du compte recréé se tait, mais la phrase dit de déclôturer pour
   * reprendre ce solde. Elle n'est dite que si, l'arrêté déclôturé (il repasse « En cours »), le solde est bien proposé
   * avec son bouton ; sinon, rien, comme sans arrêté clôturé.
   */
  it('compte recréé au même IBAN et arrêté clôturé qui couvre l’ancien solde : rien si, l’arrêté déclôturé, l’avertissement le dirait à remplacer', () => {
    const banques = [banque('B1', { actif: false }), banque('B2')]
    const ligneApres = [ecriture('B1', '2026-05-02', 500)]
    // Un arrêté clôturé au 05/05/2026 : déclôturé, il est en cours au 05/05/2026, et l'avertissement dit de remplacer ce solde.
    expect(proposer({ banques, ecritures: ligneApres, arretes: [arrete('2026-05-05', 'En cours')] })).toBeNull()
    expect(proposer({ banques, ecritures: ligneApres, arretes: [arrete('2026-05-05', 'Clôturé')] })).toBeNull()
    // Arrêté en cours en plus (à abandonner d'abord), ou plusieurs arrêtés clôturés (déclôturés un par un) : de même.
    expect(proposer({ banques, ecritures: ligneApres, arretes: [arrete('2026-05-05', 'Clôturé'), arrete('2026-05-31', 'En cours')] })).toBeNull()
    expect(proposer({ banques, ecritures: ligneApres, arretes: [arrete('2026-05-05', 'Clôturé'), arrete('2026-05-31', 'Clôturé')] })).toBeNull()
  })

  it('compte recréé au même IBAN et arrêté clôturé qui couvre l’ancien solde : proposé sans bouton si, l’arrêté déclôturé, il le serait avec', () => {
    const banques = [banque('B1', { actif: false }), banque('B2')]
    const sansBouton = { au: '2026-04-30', texte: `${ORIGINE} ${DECLOTURER('05/05/2026')}`, reprenable: false }
    // Dernier jour connu du compte clôturé avant l'ancien solde : rien à remplacer.
    expect(proposer({ banques, ecritures: [ecriture('B1', '2026-04-20', 500)], arretes: [arrete('2026-05-05', 'Clôturé')] })).toMatchObject(sansBouton)
    // Arrêté au 01/05/2026, avant le dernier jour connu du compte clôturé (02/05/2026) : en cours, l'avertissement se tait
    // (son conseil serait refusé) et le solde est proposé avec son bouton ; clôturé, il l'est donc sans bouton.
    const ligneApres = [ecriture('B1', '2026-05-02', 500)]
    expect(proposer({ banques, ecritures: ligneApres, arretes: [arrete('2026-05-01', 'En cours')] })).toMatchObject({ reprenable: true })
    expect(proposer({ banques, ecritures: ligneApres, arretes: [arrete('2026-05-01', 'Clôturé')] })).toMatchObject({
      texte: `${ORIGINE} ${DECLOTURER('01/05/2026')}`,
      reprenable: false,
    })
  })
})

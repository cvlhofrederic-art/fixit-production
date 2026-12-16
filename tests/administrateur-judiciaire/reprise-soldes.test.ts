import { describe, expect, it } from 'vitest'
import { creerCompteCoproprietaire } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { imputerEncaissement, type Encaissement, type PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import type { RepriseSoldeCompte } from '@/lib/administrateur-judiciaire/domain/migration-d2'
import { postesDesComptes, soldesDesComptes, type DonneesPostes } from '@/lib/administrateur-judiciaire/domain/postes-comptes'
import {
  appelsCouvertsParLeReleve,
  detteAEcrire,
  listerReprisesAVerifier,
  posteDeLaReprise,
} from '@/lib/administrateur-judiciaire/domain/reprise-soldes'

/**
 * Reprise des soldes des comptes copropriétaires D2 (décision du 24/11/2026, #825, question 1 : « une PR « reprise des
 * soldes » qui écrit chaque solde repris comme une dette servie en premier »), fonctions pures : dette à écrire, poste de
 * la dette reprise, imputation qui la sert en premier, postes et soldes du compte. Montants en centimes entiers. Données
 * fictives.
 */

const RELEVE: RepriseSoldeCompte = { coproprietaireId: 'f-1', soldeDuCentimes: 12_300, statutFiche: 'Impayé', releveLe: '2026-11-01' }

describe('dette à écrire pour un compte repris', () => {
  it('solde dû : la dette du montant relevé, écrite le jour donné', () => {
    expect(detteAEcrire(RELEVE, '2026-12-16')).toEqual({ ecriteLe: '2026-12-16', montantCentimes: 12_300 })
    // Écrite le jour même du relevé (reprise de la fiche) : admis.
    expect(detteAEcrire(RELEVE, '2026-11-01')).toEqual({ ecriteLe: '2026-11-01', montantCentimes: 12_300 })
  })

  it('rien à écrire : pas de reprise, solde nul, solde créditeur (avance, à valider), dette déjà écrite (jamais deux fois)', () => {
    expect(detteAEcrire(undefined, '2026-12-16')).toBeNull()
    expect(detteAEcrire(null, '2026-12-16')).toBeNull()
    expect(detteAEcrire({ ...RELEVE, soldeDuCentimes: 0 }, '2026-12-16')).toBeNull()
    expect(detteAEcrire({ ...RELEVE, soldeDuCentimes: -2_550 }, '2026-12-16')).toBeNull()
    expect(detteAEcrire({ ...RELEVE, dette: { ecriteLe: '2026-12-01', montantCentimes: 12_300 } }, '2026-12-16')).toBeNull()
  })

  it('refuse un jour invalide, ou antérieur au relevé', () => {
    expect(() => detteAEcrire(RELEVE, '16/12/2026')).toThrow(/invalide/)
    expect(() => detteAEcrire(RELEVE, '2026-10-31')).toThrow(/31\/10\/2026.*avant le relevé du 01\/11\/2026/)
  })
})

describe('poste de la dette reprise', () => {
  const compte = { ...creerCompteCoproprietaire({ id: 'c-1', coproprieteId: 'C1', serie: '1', libelle: 'Copropriétaire 1 (fictif)' }), reprise: RELEVE }

  it('aucun poste tant que la dette n’est pas écrite', () => {
    expect(posteDeLaReprise(compte)).toBeNull()
    expect(posteDeLaReprise({ ...compte, reprise: null })).toBeNull()
  })

  it('dette écrite : un poste sans appel, exigible au jour du relevé, au 45000 du compte, servi en premier', () => {
    expect(posteDeLaReprise({ ...compte, reprise: { ...RELEVE, dette: { ecriteLe: '2026-12-16', montantCentimes: 12_300 } } })).toEqual({
      id: 'reprise:c-1',
      compteId: 'c-1',
      appelId: null,
      typeAppel: null,
      libelle: "Solde repris de l'ancienne fiche (relevé du 01/11/2026)",
      exigibilite: '2026-11-01',
      montantCentimes: 12_300,
      regleCentimes: 0,
      contentieux: false,
      planCompte: '45000',
      repriseDeSolde: true,
    })
  })
})

const poste = (id: string, exigibilite: string, montantCentimes: number, surcharge: Partial<PosteDette> = {}): PosteDette => ({
  id,
  compteId: 'c-1',
  appelId: `appel-${id}`,
  typeAppel: 'Budget',
  libelle: 'APPEL DE PROVISIONS',
  exigibilite,
  montantCentimes,
  regleCentimes: 0,
  contentieux: false,
  ...surcharge,
})
const reprise = (montantCentimes: number, exigibilite = '2026-11-01'): PosteDette =>
  poste('reprise:c-1', exigibilite, montantCentimes, { appelId: null, typeAppel: null, libelle: 'Solde repris', planCompte: '45000', repriseDeSolde: true })
const encaissement = (montantCentimes: number, surcharge: Partial<Encaissement> = {}): Encaissement => ({
  id: 'e-1',
  compteId: 'c-1',
  date: '2027-01-15',
  montantCentimes,
  ...surcharge,
})

describe('imputation : la dette reprise est servie en premier (décision du 24/11/2026)', () => {
  it('avant les appels échus, même plus anciens que le relevé (ordre codé, à valider ; la base refuse l’encaissement dans ce cas) ; le reste suit l’ordre légal', () => {
    const postes = [poste('t4', '2026-10-01', 20_000), reprise(12_300), poste('t1', '2027-01-01', 20_000)]
    expect(imputerEncaissement(encaissement(40_000), postes).lignes).toEqual([
      { posteId: 'reprise:c-1', montantCentimes: 12_300 },
      { posteId: 't4', montantCentimes: 20_000 },
      { posteId: 't1', montantCentimes: 7_700 },
    ])
  })

  it('toujours échue, quelle que soit la date de l’encaissement (une date antérieure au relevé est refusée par la base)', () => {
    const postes = [poste('t4', '2026-10-01', 20_000), reprise(12_300)]
    const resultat = imputerEncaissement(encaissement(15_000, { date: '2026-10-20' }), postes)
    expect(resultat.lignes).toEqual([
      { posteId: 'reprise:c-1', montantCentimes: 12_300 },
      { posteId: 't4', montantCentimes: 2_700 },
    ])
  })

  it('la désignation du débiteur passe avant elle (C. civ. art. 1342-10, al. 1)', () => {
    const postes = [reprise(12_300), poste('t4', '2026-10-01', 20_000)]
    expect(imputerEncaissement(encaissement(25_000, { postesDesignes: ['t4'] }), postes).lignes).toEqual([
      { posteId: 't4', montantCentimes: 20_000 },
      { posteId: 'reprise:c-1', montantCentimes: 5_000 },
    ])
  })

  it('déjà réglée en partie : le reste dû seulement ; soldée : les appels ensuite', () => {
    expect(imputerEncaissement(encaissement(10_000), [reprise(12_300), poste('t4', '2026-10-01', 20_000)].map((p, i) => (i === 0 ? { ...p, regleCentimes: 12_000 } : p))).lignes).toEqual([
      { posteId: 'reprise:c-1', montantCentimes: 300 },
      { posteId: 't4', montantCentimes: 9_700 },
    ])
  })
})

describe('postes et soldes du compte avec une dette reprise écrite', () => {
  const sansReprise = creerCompteCoproprietaire({ id: 'c-2', coproprieteId: 'C1', serie: '2', libelle: 'Copropriétaire 2 (fictif)' })
  const avecDette = {
    ...creerCompteCoproprietaire({ id: 'c-1', coproprieteId: 'C1', serie: '1', libelle: 'Copropriétaire 1 (fictif)' }),
    reprise: { ...RELEVE, dette: { ecriteLe: '2026-12-16', montantCentimes: 12_300 } },
  }
  const nonEcrite = { ...creerCompteCoproprietaire({ id: 'c-3', coproprieteId: 'C1', serie: '3', libelle: 'Copropriétaire 3 (fictif)' }), reprise: { ...RELEVE, coproprietaireId: 'f-3' } }
  const credit = { ...creerCompteCoproprietaire({ id: 'c-4', coproprieteId: 'C1', serie: '4', libelle: 'Copropriétaire 4 (fictif)' }), reprise: { ...RELEVE, coproprietaireId: 'f-4', soldeDuCentimes: -2_550 } }
  const donnees = (encaissements: DonneesPostes['encaissements'] = []): DonneesPostes => ({
    echeances: [],
    cles: [],
    positions: [],
    comptes: [sansReprise, avecDette, nonEcrite, credit],
    pieces: [],
    encaissements,
  })
  const paye = (montantCentimes: number, resteAImputerCentimes = 0): DonneesPostes['encaissements'][number] => ({
    id: 'e-1',
    compteId: 'c-1',
    traitementId: 'p-1',
    imputation: {
      lignes: [{ posteId: 'reprise:c-1', montantCentimes, appelId: null, typeAppel: null, planCompte: '45000' }],
      resteAImputerCentimes,
      designationsIgnorees: [],
      designationPartielleRefusee: false,
      imputerSurAVenir: false,
    },
  })

  it('seule la dette écrite fait un poste ; son réglé se relit des encaissements', () => {
    expect(postesDesComptes(donnees())).toMatchObject({ postes: [{ id: 'reprise:c-1', compteId: 'c-1', regleCentimes: 0 }], ecarts: [] })
    expect(postesDesComptes(donnees([paye(5_000)])).postes).toMatchObject([{ id: 'reprise:c-1', regleCentimes: 5_000 }])
  })

  it('réglée : rien n’y est plus imputé (jamais servie deux fois) ; réglée au-delà de la dette : écart du compte', () => {
    const reglee = postesDesComptes(donnees([paye(12_300)])).postes
    expect(reglee).toMatchObject([{ id: 'reprise:c-1', montantCentimes: 12_300, regleCentimes: 12_300 }])
    expect(imputerEncaissement(encaissement(1_000, { id: 'e-3' }), reglee)).toMatchObject({ lignes: [], resteAImputerCentimes: 1_000 })
    const { postes, ecarts } = postesDesComptes(donnees([paye(12_300), { ...paye(100), id: 'e-2' }]))
    expect(postes).toEqual([])
    expect(ecarts).toHaveLength(1)
    expect(ecarts[0]).toMatchObject({ compteId: 'c-1' })
    expect(ecarts[0].message).toMatch(/Poste reprise:c-1 : réglé de 12400 centimes pour 12300 centimes/)
  })

  it('solde : la dette reprise est comptée à part de l’appelé ; un solde repris non écrit, ou créditeur, n’est pas compté', () => {
    const d = donnees([paye(5_000, 1_000)])
    expect(soldesDesComptes(postesDesComptes(d).postes, d)).toEqual([
      { compteId: 'c-1', appeleCentimes: 0, repriseCentimes: 12_300, regleCentimes: 5_000, resteDuCentimes: 7_300, creditAImputerCentimes: 1_000, soldeCentimes: 6_300 },
    ])
  })
})

describe('À valider — comptes repris dont le solde lu n’est pas sûr', () => {
  const compte = (n: string, reprise?: RepriseSoldeCompte | null) => ({
    ...creerCompteCoproprietaire({ id: `c-${n}`, coproprieteId: 'C1', serie: n, libelle: `Copropriétaire ${n} (fictif)` }),
    ...(reprise === undefined ? {} : { reprise }),
  })
  const DETTE = { ecriteLe: '2026-12-16', montantCentimes: 12_300 }
  /** Poste d'un appel D2 : « <échéance>:<lot> », comme postesDepuisAvis. */
  const appel = (compteId: string, id: string, exigibilite: string, libelle: string): PosteDette => ({
    ...poste(id, exigibilite, 20_000, { libelle, appelId: id.split(':')[0] }),
    compteId,
  })

  it('appels D2 couverts par le relevé : ceux du compte exigibles au jour du relevé ou avant, jamais la dette reprise elle-même', () => {
    const postes = [
      appel('c-1', 't4:L1', '2026-10-01', 'Provisions T4 2026'),
      appel('c-1', 't4b:L1', '2026-11-01', 'Provisions complémentaires'),
      appel('c-1', 't1:L1', '2027-01-01', 'Provisions T1 2027'),
      appel('c-2', 't4:L2', '2026-10-01', 'Provisions T4 2026'),
      { ...reprise(12_300), compteId: 'c-1' },
    ]
    expect(appelsCouvertsParLeReleve('c-1', RELEVE, postes).map((p) => p.id)).toEqual(['t4:L1', 't4b:L1'])
    expect(appelsCouvertsParLeReleve('c-1', { ...RELEVE, releveLe: '2026-09-30' }, postes)).toEqual([])
  })

  it('dû non écrit, avance non écrite, appel D2 couvert par le relevé (quel que soit le solde repris) : à vérifier, dans l’ordre des séries', () => {
    const comptes = [
      compte('7', { ...RELEVE, coproprietaireId: 'f-7', soldeDuCentimes: 0 }),
      compte('6', { ...RELEVE, coproprietaireId: 'f-6', dette: DETTE }),
      compte('5', { ...RELEVE, coproprietaireId: 'f-5', dette: DETTE }),
      compte('4', { ...RELEVE, coproprietaireId: 'f-4', soldeDuCentimes: 0 }),
      compte('3', { ...RELEVE, coproprietaireId: 'f-3', soldeDuCentimes: -15_000 }),
      compte('2', RELEVE),
      compte('1'),
      compte('0', null),
    ]
    const postes = [
      appel('c-5', 'T4:L5', '2026-10-01', 'Provisions T4 2026'),
      appel('c-5', 'T4:L5b', '2026-10-01', 'Provisions T4 2026'),
      appel('c-6', 'T1:L6', '2027-01-01', 'Provisions T1 2027'),
      appel('c-7', 'TR:L7', '2026-11-01', 'Provisions travaux'),
    ]
    const aVerifier = listerReprisesAVerifier(comptes, postes)
    // Série complétée à cinq chiffres par creerCompteCoproprietaire.
    expect(aVerifier.map((r) => [r.compteId, r.serie])).toEqual([
      ['c-2', '00002'],
      ['c-3', '00003'],
      ['c-5', '00005'],
      ['c-7', '00007'],
    ])
    expect(aVerifier[0].message).toMatch(/123,00\s€ dû.*relevé du 01\/11\/2026.*dette non écrite/)
    expect(aVerifier[1].message).toMatch(/créditeur de 150,00\s€ \(avance\).*non écrit.*#825, question 4/)
    // Un appel par lot : nommé une seule fois.
    expect(aVerifier[2].message).toMatch(/relevé de l'ancienne fiche \(01\/11\/2026\) ou avant.*: Provisions T4 2026 \(exigible le 01\/10\/2026\)\./)
    expect(aVerifier[2].message.match(/Provisions T4 2026/g)).toHaveLength(1)
    // Le jour même du relevé compte aussi.
    expect(aVerifier[3].message).toMatch(/Provisions travaux \(exigible le 01\/11\/2026\)/)
  })
})

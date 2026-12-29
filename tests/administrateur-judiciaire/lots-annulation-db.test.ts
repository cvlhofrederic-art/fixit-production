import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ecrireAppelDeFonds, enregistrerNouvelAppel, ouvrirExercice } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { annulerRattachement, lireAnnulationsPossibles, rattacherCoproprietaire } from '@/lib/administrateur-judiciaire/db/lots'
import { migrerFichesCoproprietaires } from '@/lib/administrateur-judiciaire/db/migration-d2'
import { repoComptesCoproprietaires, repoIdentites, repoPositions } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type ChampsSuivi, type Copropriete, type Lot, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { MESSAGE_RATTACHEMENT_ABSENT } from '@/lib/administrateur-judiciaire/domain/annulation-rattachement'
import { creerIdentite } from '@/lib/administrateur-judiciaire/domain/identites-positions'

/**
 * Annulation d'un rattachement fait par erreur à l'écran « Lots & copropriétaires » (décision du 22/12/2026, point
 * 1043 · Q26, choix A), dans la base locale (db/lots.ts). Une transaction relit toute la base, refuse ou retire ; le
 * journal garde le rattachement et son annulation ; la série donnée n'est jamais redonnée. Règles et phrases des refus :
 * rattachement-annulation.test.ts. Données fictives : syndicat « ACAC », lots 1 à 3.
 */

const SUIVI: ChampsSuivi = { createdAt: '2026-11-20T09:00:00.000Z', updatedAt: '2026-11-20T09:00:00.000Z', createdBy: null, updatedBy: null }
const copro = (id: string, code: string) =>
  ({ id, code, nom: `Résidence ${code} (fictive)`, adresse: '1 rue de l’Exemple, 75000 Paris', nbLots: 3, budget: 0, depense: 0, impayes: 0, fondsTravaux: 0, ...SUIVI }) as Copropriete
const mandat = (id: string, coproprieteId: string) =>
  ({
    id,
    coproprieteId,
    fondement: 'L. 1965 art. 29-1',
    motif: 'Essai',
    tribunal: 'TJ Fictif',
    rg: '26/00001',
    ordonnance: new Date(2026, 2, 12),
    dureeMois: 12,
    echeance: new Date(2027, 2, 12),
    statut: 'Actif',
    pill: 'ok',
    notifOrdonnance: '',
    ...SUIVI,
  }) as Mandat
const lot = (id: string, coproprieteId: string, numero: string, numerateur: number): Lot => ({ id, coproprieteId, numero, tantiemes: { numerateur, denominateur: 1000 }, ...SUIVI })

const JOUR = { aujourdhui: '2026-12-19' }
const rattacher = (lotId: string, identiteId: string, dateEntree = '2026-12-01') => rattacherCoproprietaire('C1', { lotId, identiteId, dateEntree }, { actor: 'saisie', ...JOUR })
const annuler = (positionId: string, coproprieteId = 'C1') => annulerRattachement(coproprieteId, positionId, { actor: 'correction' })
const annulables = async () => (await lireAnnulationsPossibles('C1')).possibles.map((a) => a.positionId)
/** Motif donné à la ligne de chaque lot dont le rattachement ne s'annule plus (décision du 28/12/2026, point 1110-7). */
const motifs = async () => Object.fromEntries([...(await lireAnnulationsPossibles('C1')).motifs].map(([lotId, motif]) => [lotId, motif.replaceAll('\u00A0', ' ')]))
const actions = async (entiteId: string) => (await ajDb.activityLog.where('entiteId').equals(entiteId).toArray()).sort((a, b) => a.quand.localeCompare(b.quand)).map((e) => `${e.entite} ${e.action} ${e.qui}`)
const refus = async (promesse: Promise<unknown>): Promise<string> => {
  try {
    await promesse
  } catch (erreur) {
    return (erreur as Error).message.replaceAll('\u00A0', ' ')
  }
  throw new Error('Refus attendu : la promesse a réussi.')
}
/** Contenu de toutes les tables, journal compris. */
const contenu = async () => Object.fromEntries(await Promise.all(ajDb.tables.map(async (table) => [table.name, await table.toArray()] as const)))
/**
 * L'annulation est refusée avec ce motif, n'est pas proposée à l'écran, et rien n'est écrit. La ligne du lot donne le même
 * motif, sauf pour une position qui ne vient pas d'un rattachement de l'écran (`surLaLigne` null).
 */
const refuseSansRienEcrire = async (positionId: string, motif: string, surLaLigne: string | null = motif) => {
  const avant = await contenu()
  expect(await annulables()).not.toContain(positionId)
  expect((await motifs())[(await ajDb.positions.get(positionId))?.lotId ?? ''] ?? null).toBe(surLaLigne)
  expect(await refus(annuler(positionId))).toBe(motif)
  expect(await contenu()).toEqual(avant)
}
/** Ancienne fiche copropriétaire du lot, à reprendre. */
const fiche = (id: string, lotId: string, solde = 0) => ajDb.coproprietaires.add({ id, lotId, nom: `Personne ${id}`, tel: '', mail: '', solde, statut: 'À jour', ...SUIVI })
/** Ligne posée telle quelle dans une table, comme par un autre écran. */
const poser = (table: string, ligne: object) => ajDb.table(table).add({ id: `x-${table}`, coproprieteId: 'C1', ...SUIVI, ...ligne })

beforeEach(async () => {
  await viderBaseLocale()
  await ajDb.coproprietes.bulkAdd([copro('C1', 'ACAC'), copro('C2', 'BOUL')])
  await ajDb.mandats.bulkAdd([mandat('M1', 'C1'), mandat('M2', 'C2')])
  await ajDb.lots.bulkAdd([lot('L1', 'C1', '1', 450), lot('L2', 'C1', '2', 350), lot('L3', 'C1', '3', 200), lot('L9', 'C2', '1', 1000)])
  for (const n of ['1', '2', '3']) {
    const { id: _i, ...identite } = creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
    await repoIdentites.create(identite, { id: `i${n}` })
  }
})

describe('annulerRattachement', () => {
  it('rattacher, annuler, rattacher : position et compte retirés, personne gardée, série jamais redonnée, journal complet', async () => {
    const premier = await rattacher('L3', 'i3')
    expect(premier.compte.serie).toBe('00001')
    expect(premier.position.rattachement).toEqual({ compteCree: true })
    expect(await lireAnnulationsPossibles('C1')).toEqual({
      possibles: [{ positionId: premier.position.id, lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01', serie: '00001', compteCree: true, compteRetire: true }],
      motifs: new Map(),
    })

    const { position, compte, compteRetire } = await annuler(premier.position.id)
    expect({ position, compte, compteRetire }).toEqual({ position: premier.position, compte: premier.compte, compteRetire: true })
    expect(await ajDb.positions.count()).toBe(0)
    expect(await ajDb.comptesCoproprietaires.count()).toBe(0)
    expect(await ajDb.identites.count()).toBe(3)
    expect(await lireAnnulationsPossibles('C1')).toEqual({ possibles: [], motifs: new Map() })

    const second = await rattacher('L3', 'i3')
    expect(second.compte.serie).toBe('00002')
    expect(await annulables()).toEqual([second.position.id])

    // Le rattachement et son annulation : qui, quoi, et la ligne telle qu'elle était.
    expect(await actions(premier.position.id)).toEqual(['positions create saisie', 'positions remove correction'])
    expect(await actions(premier.compte.id)).toEqual(['comptesCoproprietaires create saisie', 'comptesCoproprietaires remove correction'])
    const retraits = await ajDb.activityLog.filter((e) => e.action === 'remove').toArray()
    expect(retraits.map((e) => e.avant)).toEqual(expect.arrayContaining([premier.position, premier.compte]))
    // Et une troisième fois : le numéro avance toujours.
    await annuler(second.position.id)
    expect((await rattacher('L3', 'i2')).compte.serie).toBe('00003')
  })

  it('compte repris : la position seule est retirée ; le compte reste et sert au rattachement suivant', async () => {
    const lot1 = await rattacher('L1', 'i1')
    const lot3 = await rattacher('L3', 'i1')
    expect(lot3.position.rattachement).toEqual({ compteCree: false })
    expect((await lireAnnulationsPossibles('C1')).possibles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lotId: 'L3', serie: '00001', compteCree: false, compteRetire: false }),
        // Le lot 1 a créé le compte, que le lot 3 utilise : il resterait.
        expect.objectContaining({ lotId: 'L1', serie: '00001', compteCree: true, compteRetire: false }),
      ]),
    )
    expect((await annuler(lot3.position.id)).compteRetire).toBe(false)
    expect(await ajDb.positions.toArray()).toEqual([lot1.position])
    expect(await ajDb.comptesCoproprietaires.toArray()).toEqual([lot1.compte])
    expect((await rattacher('L3', 'i1')).compte.id).toBe(lot1.compte.id)
  })

  it('compte créé par ce rattachement mais repris par un autre lot : il reste', async () => {
    const lot1 = await rattacher('L1', 'i1')
    const lot3 = await rattacher('L3', 'i1')
    expect((await annuler(lot1.position.id)).compteRetire).toBe(false)
    expect(await ajDb.comptesCoproprietaires.toArray()).toEqual([lot1.compte])
    expect(await ajDb.positions.toArray()).toEqual([lot3.position])
  })

  it('deux onglets annulent ensemble : une seule annulation passe, la seconde est refusée', async () => {
    const { position, compte } = await rattacher('L3', 'i3')
    const [a, b] = await Promise.allSettled([annuler(position.id), annuler(position.id)])
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected'])
    const refusee = [a, b].find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect((refusee.reason as Error).message).toBe(MESSAGE_RATTACHEMENT_ABSENT)
    expect(await actions(position.id)).toHaveLength(2)
    expect(await actions(compte.id)).toHaveLength(2)
  })

  it('un onglet resté sur l’ancienne liste n’annule pas le nouveau rattachement du même lot', async () => {
    const ancien = await rattacher('L3', 'i3')
    await annuler(ancien.position.id)
    const nouveau = await rattacher('L3', 'i2')
    expect(await refus(annuler(ancien.position.id))).toBe('Ce rattachement n’existe plus : il a déjà été annulé.')
    expect(await ajDb.positions.toArray()).toEqual([nouveau.position])
  })

  it('un onglet rattache un autre lot sur le compte pendant l’annulation : le compte ne disparaît jamais sous une position', async () => {
    const { position } = await rattacher('L1', 'i1')
    await Promise.allSettled([rattacher('L3', 'i1'), annuler(position.id)])
    const [restante] = await ajDb.positions.toArray()
    expect(restante.lotId).toBe('L3')
    expect(await ajDb.comptesCoproprietaires.get(restante.compteId ?? '')).toBeDefined()
  })

  it('position d’un autre syndicat : refus', async () => {
    const { position } = await rattacher('L3', 'i3')
    expect(await refus(annuler(position.id, 'C2'))).toBe('Lot introuvable dans ce syndicat.')
    expect(await lireAnnulationsPossibles('C2')).toEqual({ possibles: [], motifs: new Map() })
  })

  it('après l’annulation, la fiche importée pour ce lot est reprise, avec une série neuve', async () => {
    const { position } = await rattacher('L3', 'i3')
    await fiche('f3', 'L3')
    expect((await migrerFichesCoproprietaires(JOUR)).creees).toEqual([])
    await annuler(position.id)
    expect((await migrerFichesCoproprietaires(JOUR)).creees).toEqual(['f3'])
    expect((await ajDb.comptesCoproprietaires.toArray()).map((c) => c.serie)).toEqual(['00002'])
  })
})

describe('refus : rien n’est écrit, l’action n’est pas proposée', () => {
  it('position venue de la reprise des fiches, ou rattachée avant la marque', async () => {
    const motif = 'Ce copropriétaire ne vient pas d’un rattachement fait à cet écran : il ne se retire pas ici.'
    await fiche('f1', 'L1')
    await migrerFichesCoproprietaires(JOUR)
    await refuseSansRienEcrire('pos-f1', motif, null)
    const { position } = await rattacher('L3', 'i3')
    await ajDb.positions.update(position.id, { rattachement: undefined })
    await refuseSansRienEcrire(position.id, motif, null)
  })

  it('appel écrit', async () => {
    const { position } = await rattacher('L1', 'i1')
    await rattacher('L2', 'i2')
    await rattacher('L3', 'i3')
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    await enregistrerNouvelAppel('C1', { libelle: 'Provisions T1 2027', nature: 'budget', exigibilite: '2027-01-01', montantCentimes: 100_001, cleId: null })
    // Prévu, pas encore écrit : rien ne s'appuie sur la position.
    expect(await annulables()).toHaveLength(3)
    expect(await motifs()).toEqual({})
    await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
    expect(await annulables()).toEqual([])
    expect(Object.keys(await motifs()).sort((a, b) => a.localeCompare(b))).toEqual(['L1', 'L2', 'L3'])
    await refuseSansRienEcrire(position.id, 'Un appel déjà écrit, exigible le 01/01/2027, porte sur ce lot.')
    // La pièce seule suffit : elle nomme le compte par sa série.
    await ajDb.echeancesAppel.clear()
    await refuseSansRienEcrire(position.id, 'Une écriture porte déjà sur le compte 00001.')
  })

  it('même série mouvementée dans un autre syndicat : pas de refus', async () => {
    const { position } = await rattacher('L3', 'i3')
    await poser('traitements', { coproprieteId: 'C2', numero: 1, traitement: { mouvements: [{ compte: 'BOUL.45000.00001.0' }] } })
    expect(await annulables()).toEqual([position.id])
  })

  it('dette reprise de l’ancienne fiche sur le compte repris', async () => {
    await fiche('f1', 'L1', -250)
    await migrerFichesCoproprietaires(JOUR)
    const { position, compteCree } = await rattacher('L3', 'id-f1')
    expect(compteCree).toBe(false)
    await refuseSansRienEcrire(position.id, 'Le compte 00001 porte un solde repris de l’ancienne fiche.')
  })

  it.each([
    ['impayes', { coproprietaireId: 'f1', montant: 100, statut: 'relance1:2026-12-05' }, 'Une relance porte déjà sur le compte 00001.'],
    ['ecritures', { compte: '450-f1', debit: 0, credit: 100 }, 'Une écriture porte déjà sur le compte 00001.'],
  ])('%s, sur l’ancienne fiche du compte repris', async (table, ligne, motif) => {
    await fiche('f1', 'L1')
    await migrerFichesCoproprietaires(JOUR)
    const { position } = await rattacher('L3', 'id-f1')
    expect(await annulables()).toEqual([position.id])
    await poser(table, ligne)
    await refuseSansRienEcrire(position.id, motif)
  })

  it('encaissement sur le compte', async () => {
    const { position, compte } = await rattacher('L3', 'i3')
    await poser('encaissements', { compteId: compte.id, montantCentimes: 100 })
    await refuseSansRienEcrire(position.id, 'Un encaissement porte déjà sur le compte 00001.')
  })

  it('courrier à la personne dans ce syndicat ; pas dans un autre', async () => {
    const { position } = await rattacher('L3', 'i3')
    await poser('courriers', { personneId: 'i3', coproprieteId: 'C2' })
    expect(await annulables()).toEqual([position.id])
    await ajDb.courriers.update('x-courriers', { coproprieteId: 'C1' })
    await refuseSansRienEcrire(position.id, 'Un courrier vise déjà cette personne.')
  })

  it('compte absent de la base : la ligne du lot le dit, rien n’est écrit', async () => {
    const { position, compte } = await rattacher('L3', 'i3')
    await ajDb.comptesCoproprietaires.delete(compte.id)
    await refuseSansRienEcrire(position.id, 'Compte copropriétaire introuvable.')
  })

  it('position ou compte modifié depuis, par l’écriture ordinaire de la base', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T10:00:00.000Z') })
    try {
      const { position, compte } = await rattacher('L3', 'i3')
      expect(await annulables()).toEqual([position.id])
      vi.setSystemTime(new Date('2026-12-19T10:00:01.000Z'))
      await repoComptesCoproprietaires.update(compte.id, { reglement: null })
      await refuseSansRienEcrire(position.id, 'Le compte 00001 a été modifié depuis ce rattachement.')
      await repoPositions.update(position.id, { dateEntree: '2026-12-02' })
      await refuseSansRienEcrire(position.id, 'Ce rattachement a été modifié depuis son enregistrement.')
    } finally {
      vi.useRealTimers()
    }
  })

  // Tables lues autrement : positions et comptes (relus par le plan), identités et fiches (elles restent), journal
  // (historique, gardé). Toute autre table, présente ou à venir, est couverte sans liste à tenir.
  const LUES_AUTREMENT = ['positions', 'comptesCoproprietaires', 'identites', 'coproprietaires', 'activityLog']
  it.each(ajDb.tables.map((t) => t.name).filter((nom) => !LUES_AUTREMENT.includes(nom)))('table « %s » : une ligne qui cite la position ou le compte fait refuser', async (table) => {
    const { position, compte } = await rattacher('L3', 'i3')
    for (const id of [position.id, compte.id]) {
      const cle = await poser(table, { code: 'X', numero: 'X-1', serie: 1, traitement: { mouvements: [] }, lots: [], fiche: { liens: [{ cible: id }] } })
      expect(await annulables(), id).toEqual([])
      await refus(annuler(position.id))
      expect(await ajDb.positions.count()).toBe(1)
      await ajDb.table(table).delete(cle as never)
      expect(await annulables()).toEqual([position.id])
    }
  })
})

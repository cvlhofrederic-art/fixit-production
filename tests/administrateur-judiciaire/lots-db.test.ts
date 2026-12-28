import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { ecrireAppelDeFonds, enregistrerNouvelAppel, ouvrirExercice } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { changerSuiviEcheances } from '@/lib/administrateur-judiciaire/db/echeances-appel'
import { lireEtatDesComptes } from '@/lib/administrateur-judiciaire/db/encaissements'
import {
  enregistrerCle,
  enregistrerLot,
  lireCompteDuRattachement,
  lireEcartsCleGenerale,
  lireIdentitesDuCabinet,
  rattacherCoproprietaire,
} from '@/lib/administrateur-judiciaire/db/lots'
import { migrerFichesCoproprietaires, planDeReprise } from '@/lib/administrateur-judiciaire/db/migration-d2'
import { repoComptesCoproprietaires, repoIdentites, repoPositions } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type ChampsSuivi, type Copropriete, type Lot, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { controlerDroitsLot, creerCompteCoproprietaire, creerIdentite, creerPosition, positionsEnPlace } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { MOTIF_LOT_DEJA_RATTACHE } from '@/lib/administrateur-judiciaire/domain/migration-d2'
import { MESSAGE_CLE_VERROUILLEE, type SaisieCle } from '@/lib/administrateur-judiciaire/domain/saisie-cles'

/**
 * Écritures de l'écran « Lots & copropriétaires » en données réelles (db/lots.ts, décision du 18/12/2026), dans la base
 * locale, hors du store : lot, clé de répartition, rattachement minimal d'un lot à un copropriétaire. Chaque écriture
 * relit et contrôle DANS sa transaction (unicité du numéro, verrou de la clé) et laisse une ligne au journal d'activité.
 * Données fictives : syndicat « ACAC », lots 1 à 3 (450, 350 et 200 millièmes).
 */

const SUIVI: ChampsSuivi = { createdAt: '2026-11-20T09:00:00.000Z', updatedAt: '2026-11-20T09:00:00.000Z', createdBy: null, updatedBy: null }

const copro = (id: string, code: string): Copropriete => ({
  id,
  code,
  nom: `Résidence ${code} (fictive)`,
  adresse: '1 rue de l’Exemple, 75000 Paris',
  nbLots: 3,
  budget: 0,
  depense: 0,
  impayes: 0,
  fondsTravaux: 0,
  ...SUIVI,
})

const mandat = (id: string, coproprieteId: string): Mandat => ({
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
})

const lot = (id: string, coproprieteId: string, numero: string, numerateur: number): Lot => ({
  id,
  coproprieteId,
  numero,
  tantiemes: { numerateur, denominateur: 1000 },
  ...SUIVI,
})

const QP = (numerateur: number) => ({ numerateur, denominateur: 1000 })
/** Jour de la saisie des rattachements (une date d'entrée postérieure est refusée). */
const JOUR = { aujourdhui: '2026-12-19' }
const APPEL = { libelle: 'Provisions T1 2027', nature: 'budget' as const, exigibilite: '2027-01-01', montantCentimes: 100_001, cleId: null }

async function personne(n: string): Promise<void> {
  const { id: _i, ...identite } = creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
  await repoIdentites.create(identite, { id: `i${n}` })
}

/** Personnes, comptes et positions fictifs : un compte par lot, sauf le lot 3 si `sansLot3` (la personne 3 existe quand même). */
async function d2({ sansLot3 = false } = {}): Promise<void> {
  for (const n of ['1', '2', '3']) {
    await personne(n)
    if (sansLot3 && n === '3') continue
    const { id: _c, ...compte } = creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: 'C1', serie: n, libelle: `Copropriétaire ${n} (fictif)` })
    await repoComptesCoproprietaires.create(compte, { id: `c${n}` })
    const { id: _p, ...position } = creerPosition({
      id: `p${n}`,
      identiteId: `i${n}`,
      lotId: `L${n}`,
      compteId: `c${n}`,
      qualite: 'Copropriétaire',
      part: { numerateur: 1, denominateur: 1 },
      statut: 'En place',
      dateEntree: '2020-01-01',
      dateSortie: null,
    })
    await repoPositions.create(position, { id: `p${n}` })
  }
}

const ASCENSEUR_800: SaisieCle = {
  code: '002',
  libelle: 'Ascenseur',
  baseDeclaree: null,
  lots: [
    { lotId: 'L1', tantiemes: 450 },
    { lotId: 'L2', tantiemes: 350 },
  ],
}

const journal = (entite: string) => ajDb.activityLog.where('entite').equals(entite).toArray()
const refus = async (promesse: Promise<unknown>): Promise<string> => {
  try {
    await promesse
  } catch (erreur) {
    return erreur instanceof Error ? erreur.message : String(erreur)
  }
  throw new Error('Refus attendu : la promesse a réussi.')
}

beforeEach(async () => {
  await viderBaseLocale()
  await ajDb.coproprietes.bulkAdd([copro('C1', 'ACAC'), copro('C2', 'BOUL')])
  await ajDb.mandats.bulkAdd([mandat('M1', 'C1'), mandat('M2', 'C2')])
  await ajDb.lots.bulkAdd([lot('L1', 'C1', '1', 450), lot('L2', 'C1', '2', 350), lot('L3', 'C1', '3', 200), lot('L9', 'C2', '1', 1000)])
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], lots: [], coproprietaires: [] })
  await useDonneesStore.getState().loadAll()
})

describe('enregistrerLot', () => {
  it('crée le lot, rafraîchit le store et écrit une ligne au journal', async () => {
    const cree = await enregistrerLot('C1', { numero: ' 4 ', tantiemes: QP(120), type: 'Cave', usageEtatDescriptif: 'habitation' }, { actor: 'test' })
    expect(cree).toMatchObject({ coproprieteId: 'C1', numero: '4', tantiemes: QP(120), type: 'Cave', usageEtatDescriptif: 'habitation', createdBy: 'test' })
    expect(await ajDb.lots.get(cree.id)).toEqual(cree)
    expect(useDonneesStore.getState().lots.find((l) => l.id === cree.id)).toEqual(cree)
    const lignes = (await journal('lots')).filter((e) => e.entiteId === cree.id)
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({ action: 'create', qui: 'test', avant: null })
  })

  it('sans nature ni usage : les champs ne sont pas écrits', async () => {
    const cree = await enregistrerLot('C1', { numero: '4', tantiemes: QP(120) })
    expect('type' in cree).toBe(false)
    expect('usageEtatDescriptif' in cree).toBe(false)
  })

  it('corrige un lot : la base, le store et le journal suivent ; aucune clé n’est touchée', async () => {
    await d2()
    const { cle } = await enregistrerNouvelAppel('C1', APPEL)
    const corrige = await enregistrerLot('C1', { numero: '1 bis', tantiemes: QP(440), type: 'Appartement' }, { id: 'L1' })
    expect(corrige).toMatchObject({ id: 'L1', numero: '1 bis', tantiemes: QP(440), type: 'Appartement' })
    expect(useDonneesStore.getState().lots.find((l) => l.id === 'L1')?.numero).toBe('1 bis')
    expect((await journal('lots')).filter((e) => e.entiteId === 'L1').map((e) => e.action)).toEqual(['update'])
    expect(await ajDb.clesRepartition.get(cle.id)).toEqual(cle)
  })

  it('efface la nature et l’usage quand la correction les vide', async () => {
    await enregistrerLot('C1', { numero: '1', tantiemes: QP(450), type: 'Cave', usageEtatDescriptif: 'mixte' }, { id: 'L1' })
    const vide = await enregistrerLot('C1', { numero: '1', tantiemes: QP(450), type: null, usageEtatDescriptif: null }, { id: 'L1' })
    expect(vide.type).toBeUndefined()
    expect(vide.usageEtatDescriptif).toBeUndefined()
  })

  it('refuse un numéro déjà pris après normalisation : rien n’est écrit', async () => {
    await enregistrerLot('C1', { numero: 'A1', tantiemes: QP(10) })
    const avant = { lots: await ajDb.lots.count(), journal: await ajDb.activityLog.count() }
    expect(await refus(enregistrerLot('C1', { numero: 'a1', tantiemes: QP(10) }))).toContain('existe déjà dans ce syndicat')
    expect({ lots: await ajDb.lots.count(), journal: await ajDb.activityLog.count() }).toEqual(avant)
  })

  it('le même numéro dans un autre syndicat est accepté', async () => {
    expect((await enregistrerLot('C2', { numero: '2', tantiemes: QP(10) })).coproprieteId).toBe('C2')
  })

  it('corriger un lot sans changer son numéro ne le prend pas pour son propre doublon', async () => {
    expect((await enregistrerLot('C1', { numero: '1', tantiemes: QP(451) }, { id: 'L1' })).tantiemes.numerateur).toBe(451)
  })

  it('refuse de corriger le lot d’un autre syndicat, ou un lot inconnu', async () => {
    expect(await refus(enregistrerLot('C1', { numero: '7', tantiemes: QP(10) }, { id: 'L9' }))).toBe('Lot introuvable dans ce syndicat.')
    expect((await ajDb.lots.get('L9'))?.numero).toBe('1')
  })

  it('refuse un syndicat inconnu', async () => {
    expect(await refus(enregistrerLot('C-inconnu', { numero: '1', tantiemes: QP(10) }))).toBe('Copropriété introuvable.')
  })

  it('deux créations du même numéro lancées ensemble : une seule passe', async () => {
    const resultats = await Promise.allSettled([
      enregistrerLot('C1', { numero: '12', tantiemes: QP(10) }),
      enregistrerLot('C1', { numero: ' 12', tantiemes: QP(10) }),
    ])
    expect(resultats.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect((await ajDb.lots.where('coproprieteId').equals('C1').toArray()).filter((l) => l.numero.trim() === '12')).toHaveLength(1)
  })
})

describe('enregistrerCle', () => {
  const ASCENSEUR: SaisieCle = {
    code: '002',
    libelle: 'Ascenseur',
    baseDeclaree: 100,
    lots: [
      { lotId: 'L3', tantiemes: 60 },
      { lotId: 'L1', tantiemes: 40 },
    ],
  }
  const generale = (lots: SaisieCle['lots'], surcharge: Partial<SaisieCle> = {}): SaisieCle => ({ code: '001', libelle: 'Charges communes générales', baseDeclaree: null, lots, ...surcharge })

  it('crée la clé, ses lots par numéro, et écrit une ligne au journal', async () => {
    const cle = await enregistrerCle('C1', ASCENSEUR, { actor: 'test' })
    expect(cle).toMatchObject({ coproprieteId: 'C1', code: '002', libelle: 'Ascenseur', baseDeclaree: 100, totalTantiemes: 100, createdBy: 'test' })
    expect(cle.lots).toEqual([
      { lotId: 'L1', tantiemes: 40 },
      { lotId: 'L3', tantiemes: 60 },
    ])
    expect(await ajDb.clesRepartition.get(cle.id)).toEqual(cle)
    expect((await journal('clesRepartition')).map((e) => [e.entiteId, e.action])).toEqual([[cle.id, 'create']])
  })

  it('refuse un code déjà pris, et le lot d’un autre syndicat : rien n’est écrit', async () => {
    await enregistrerCle('C1', ASCENSEUR)
    expect(await refus(enregistrerCle('C1', ASCENSEUR))).toBe('La clé «\u00A0002\u00A0» existe déjà dans ce syndicat.')
    expect(await refus(enregistrerCle('C1', { ...ASCENSEUR, code: '003', lots: [{ lotId: 'L9', tantiemes: 10 }] }))).toContain('n’appartient pas à ce syndicat')
    expect(await ajDb.clesRepartition.count()).toBe(1)
  })

  it('« Nouvel appel » puis correction d’un tantième avant « Écrire l’appel » : acceptée', async () => {
    await d2()
    const { cle } = await enregistrerNouvelAppel('C1', APPEL)
    const lots = [
      { lotId: 'L1', tantiemes: 440 },
      { lotId: 'L2', tantiemes: 360 },
      { lotId: 'L3', tantiemes: 200 },
    ]
    const corrigee = await enregistrerCle('C1', generale(lots), { id: cle.id })
    expect(corrigee.lots).toEqual(lots)
    expect((await journal('clesRepartition')).filter((e) => e.entiteId === cle.id).map((e) => e.action).sort()).toEqual(['create', 'update'])
  })

  it('après « Écrire l’appel » : correction des lots refusée, table inchangée ; libellé et base déclarée acceptés', async () => {
    await d2()
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    const { cle } = await enregistrerNouvelAppel('C1', APPEL)
    await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
    const avant = await ajDb.clesRepartition.toArray()
    const lots = cle.lots.map((l) => (l.lotId === 'L1' ? { ...l, tantiemes: 451 } : l))
    expect(await refus(enregistrerCle('C1', generale(lots), { id: cle.id }))).toBe(MESSAGE_CLE_VERROUILLEE)
    expect(await ajDb.clesRepartition.toArray()).toEqual(avant)
    const renommee = await enregistrerCle('C1', generale(cle.lots, { libelle: 'Charges générales', baseDeclaree: 1000 }), { id: cle.id })
    expect(renommee).toMatchObject({ libelle: 'Charges générales', baseDeclaree: 1000, lots: cle.lots, totalTantiemes: 1000 })
  })

  it('après une annulation avant tout appel : correction acceptée', async () => {
    await d2()
    const { cle, echeance } = await enregistrerNouvelAppel('C1', APPEL)
    await changerSuiviEcheances('C1', { operation: 'annulerAvantAppel', id: echeance.id })
    const lots = cle.lots.map((l) => (l.lotId === 'L1' ? { ...l, tantiemes: 451 } : l))
    expect((await enregistrerCle('C1', generale(lots), { id: cle.id })).totalTantiemes).toBe(1001)
  })

  it('après une correction permise puis l’appel écrit : aucun compte « en écart »', async () => {
    await d2()
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    const { cle } = await enregistrerNouvelAppel('C1', APPEL)
    const lots = [
      { lotId: 'L3', tantiemes: 200 },
      { lotId: 'L2', tantiemes: 360 },
      { lotId: 'L1', tantiemes: 440 },
    ]
    const corrigee = await enregistrerCle('C1', generale(lots), { id: cle.id })
    // L'ordre d'origine des lots est gardé : le départage des restes ne bouge pas.
    expect(corrigee.lots.map((l) => l.lotId)).toEqual(['L1', 'L2', 'L3'])
    await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
    const etat = await lireEtatDesComptes('C1')
    expect(etat.ecarts).toEqual([])
    expect(etat.soldes).toHaveLength(3)
  })

  it('refuse de corriger la clé d’un autre syndicat', async () => {
    const cle = await enregistrerCle('C1', ASCENSEUR)
    expect(await refus(enregistrerCle('C2', { ...ASCENSEUR, lots: [{ lotId: 'L9', tantiemes: 10 }] }, { id: cle.id }))).toBe('Clé de répartition introuvable dans ce syndicat.')
  })
})

describe('rattacherCoproprietaire', () => {
  it('crée le compte et la position, écrit le journal, et débloque l’appel', async () => {
    await d2({ sansLot3: true })
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    await enregistrerNouvelAppel('C1', APPEL)
    expect(await refus(ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' }))).toBe("Appel non écrit : 1 anomalie(s) à lever d'abord.")

    expect(await lireCompteDuRattachement('C1', 'L3', 'i3')).toEqual({ existant: null, serie: '00003' })
    const { compte, position, compteCree } = await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01' }, { actor: 'test', ...JOUR })
    expect(compteCree).toBe(true)
    expect(compte).toMatchObject({ coproprieteId: 'C1', serie: '00003', libelle: 'Personne 3', createdBy: 'test' })
    expect(position).toMatchObject({ lotId: 'L3', identiteId: 'i3', compteId: compte.id, qualite: 'Copropriétaire', statut: 'En place', dateEntree: '2026-12-01', dateSortie: null })
    expect(await ajDb.positions.get(position.id)).toEqual(position)
    expect((await journal('comptesCoproprietaires')).filter((e) => e.entiteId === compte.id).map((e) => e.action)).toEqual(['create'])
    expect((await journal('positions')).filter((e) => e.entiteId === position.id).map((e) => e.action)).toEqual(['create'])

    const { appelees } = await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
    expect(appelees).toHaveLength(1)
  })

  it('reprend le compte de la personne déjà seule titulaire d’un autre lot : aucun compte créé', async () => {
    await d2({ sansLot3: true })
    expect(await lireCompteDuRattachement('C1', 'L3', 'i1')).toMatchObject({ existant: { id: 'c1', serie: '00001' }, serie: null })
    const { compte, position, compteCree } = await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i1', dateEntree: '2026-12-01' }, JOUR)
    expect(compteCree).toBe(false)
    expect(compte.id).toBe('c1')
    expect(position.compteId).toBe('c1')
    expect(await ajDb.comptesCoproprietaires.count()).toBe(2)
  })

  it('l’annonce du compte refuse un lot qui a déjà un copropriétaire, sorti excepté (décision du 22/12/2026)', async () => {
    await d2()
    expect(await refus(lireCompteDuRattachement('C1', 'L3', 'i1'))).toBe('Ce lot a déjà un copropriétaire\u00A0: indivision, démembrement et vente ne se saisissent pas encore ici.')
    await ajDb.positions.update('p3', { dateSortie: '2026-12-15', statut: 'Sorti' })
    expect(await lireCompteDuRattachement('C1', 'L3', 'i1')).toMatchObject({ existant: { id: 'c1' } })
  })

  it('refuse un lot déjà tenu, une personne inconnue, le lot d’un autre syndicat : rien n’est écrit', async () => {
    await d2({ sansLot3: true })
    const avant = { positions: await ajDb.positions.count(), comptes: await ajDb.comptesCoproprietaires.count(), journal: await ajDb.activityLog.count() }
    expect(await refus(rattacherCoproprietaire('C1', { lotId: 'L1', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR))).toContain('Ce lot a déjà un copropriétaire en place')
    expect(await refus(rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'inconnue', dateEntree: '2026-12-01' }, JOUR))).toBe('Personne introuvable.')
    expect(await refus(rattacherCoproprietaire('C1', { lotId: 'L9', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR))).toBe('Lot introuvable dans ce syndicat.')
    expect({ positions: await ajDb.positions.count(), comptes: await ajDb.comptesCoproprietaires.count(), journal: await ajDb.activityLog.count() }).toEqual(avant)
  })

  it('refuse quand une ancienne fiche du lot n’est pas reprise ; accepté une fois les fiches reprises sur un autre lot', async () => {
    await personne('3')
    await ajDb.coproprietaires.add({ id: 'f3', lotId: 'L3', nom: 'Personne de la fiche', tel: '', mail: '', solde: 0, statut: 'À jour', ...SUIVI })
    expect(await refus(rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR))).toContain('reprendre les fiches d’abord')
    expect(await refus(lireCompteDuRattachement('C1', 'L3', 'i3'))).toContain('reprendre les fiches d’abord')
    // Une fiche déjà reprise ne bloque pas le rattachement d'un AUTRE lot.
    await migrerFichesCoproprietaires({ aujourdhui: '2026-12-01' })
    const { compte } = await rattacherCoproprietaire('C1', { lotId: 'L2', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR)
    expect(compte.serie).toBe('00002')
  })

  it('série sans doublon avec la reprise des fiches lancée ensuite', async () => {
    await personne('3')
    const { compte } = await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR)
    expect(compte.serie).toBe('00001')
    await ajDb.coproprietaires.add({ id: 'f1', lotId: 'L1', nom: 'Personne de la fiche', tel: '', mail: '', solde: 0, statut: 'À jour', ...SUIVI })
    const rapport = await migrerFichesCoproprietaires({ aujourdhui: '2026-12-02' })
    expect(rapport.creees).toEqual(['f1'])
    const series = (await ajDb.comptesCoproprietaires.where('coproprieteId').equals('C1').toArray()).map((c) => c.serie).sort()
    expect(series).toEqual(['00001', '00002'])
  })

  it('ne redonne pas la série d’un compte supprimé, que le journal garde', async () => {
    await d2({ sansLot3: true })
    const { id: _c, ...compte } = creerCompteCoproprietaire({ id: 'c7', coproprieteId: 'C1', serie: '7', libelle: 'Compte supprimé (fictif)' })
    await repoComptesCoproprietaires.create(compte, { id: 'c7' })
    await repoComptesCoproprietaires.remove('c7')
    expect((await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR)).compte.serie).toBe('00008')
  })

  it('refuse une date d’entrée antérieure ou égale à l’exigibilité d’un appel déjà écrit sur une clé du lot', async () => {
    await d2()
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    await enregistrerNouvelAppel('C1', APPEL)
    await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
    // Position du lot 3 close après coup au 15/12/2026 (avant l'exigibilité) : le lot n'a plus personne.
    await ajDb.positions.update('p3', { dateSortie: '2026-12-15', statut: 'Sorti' })
    await personne('4')
    expect(await refus(rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i4', dateEntree: '2027-01-01' }, { aujourdhui: '2027-06-30' }))).toContain('exigible le 01/01/2027')
  })
})

/**
 * Relecture du 19/12/2026. Chemin nouveau : une position sans fiche (rattachement), puis la liste des copropriétaires
 * importée avec une ligne pour ce lot, puis « Reprendre les fiches ». La reprise ne doit pas donner au lot une seconde
 * identité, un second compte et une seconde position.
 */
describe('rattachement, puis import de la liste, puis reprise des fiches', () => {
  const ligne = (n: string, numerateur: number) => ({ nom: `Personne ${n}`, lot: n, tantiemes: QP(numerateur), solde: 0, tel: '', mail: '' })

  it('la fiche du lot déjà rattaché est écartée avec son motif : une position, un compte, aucune série consommée, appel écrit', async () => {
    await d2({ sansLot3: true })
    const { compte } = await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR)
    expect(compte.serie).toBe('00003')
    expect(await useDonneesStore.getState().importerCoproprietaires('C1', [ligne('3', 200)])).toEqual({ crees: 1, misAJour: 0 })
    const fiches = await ajDb.coproprietaires.where('lotId').equals('L3').toArray()
    expect(fiches).toHaveLength(1)

    // Avant la reprise : le plan n'annonce aucune fiche à reprendre, il nomme la fiche écartée.
    const plan = await planDeReprise(fiches, { aujourdhui: '2026-12-19' })
    expect(plan.aCreer).toEqual([])
    expect(plan.ecartees).toMatchObject([{ coproprietaireId: fiches[0].id, motif: MOTIF_LOT_DEJA_RATTACHE, lotNumero: '3', nom: 'Personne 3' }])

    const avant = { identites: await ajDb.identites.count(), comptes: await ajDb.comptesCoproprietaires.count(), positions: await ajDb.positions.count() }
    const rapport = await migrerFichesCoproprietaires({ aujourdhui: '2026-12-19' })
    expect(rapport.creees).toEqual([])
    expect(rapport.ecartees.map((e) => e.motif)).toEqual([MOTIF_LOT_DEJA_RATTACHE])
    expect({ identites: await ajDb.identites.count(), comptes: await ajDb.comptesCoproprietaires.count(), positions: await ajDb.positions.count() }).toEqual(avant)
    const positions = await ajDb.positions.where('lotId').equals('L3').toArray()
    expect(positions).toHaveLength(1)
    expect(controlerDroitsLot(positionsEnPlace(positions, 'L3', '2027-01-01'))).toEqual([])
    expect((await ajDb.comptesCoproprietaires.where('coproprieteId').equals('C1').toArray()).map((c) => c.serie).sort()).toEqual(['00001', '00002', '00003'])

    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    await enregistrerNouvelAppel('C1', APPEL)
    expect((await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })).appelees).toHaveLength(1)
  })

  it('un lot dont la position vient d’une fiche garde la règle d’origine : la seconde fiche est reprise, lot à régulariser', async () => {
    await ajDb.coproprietaires.add({ id: 'f1', lotId: 'L1', nom: 'Première fiche (fictive)', tel: '', mail: '', solde: 0, statut: 'À jour', ...SUIVI })
    await migrerFichesCoproprietaires({ aujourdhui: '2026-12-01' })
    await ajDb.coproprietaires.add({ id: 'f2', lotId: 'L1', nom: 'Seconde fiche (fictive)', tel: '', mail: '', solde: 0, statut: 'À jour', ...SUIVI })
    const rapport = await migrerFichesCoproprietaires({ aujourdhui: '2026-12-02' })
    expect(rapport.creees).toEqual(['f2'])
    expect(rapport.lotsARegulariser.map((l) => l.lotId)).toEqual(['L1'])
  })

  it('le copropriétaire rattaché est sorti du lot : la fiche importée ensuite est reprise', async () => {
    await personne('3')
    const { position } = await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-01' }, JOUR)
    await ajDb.positions.update(position.id, { dateSortie: '2026-12-10', statut: 'Sorti' })
    await ajDb.coproprietaires.add({ id: 'f3', lotId: 'L3', nom: 'Acquéreur (fictif)', tel: '', mail: '', solde: 0, statut: 'À jour', ...SUIVI })
    expect((await migrerFichesCoproprietaires({ aujourdhui: '2026-12-19' })).creees).toEqual(['f3'])
  })
})

describe('rattachement : date d’entrée postérieure au jour (relecture du 19/12/2026)', () => {
  it('refusée, rien n’est écrit ; le jour même est accepté', async () => {
    await d2({ sansLot3: true })
    const avant = { positions: await ajDb.positions.count(), comptes: await ajDb.comptesCoproprietaires.count(), journal: await ajDb.activityLog.count() }
    expect(await refus(rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2062-12-19' }, JOUR))).toBe(
      'Date d’entrée postérieure à ce jour (19/12/2026)\u00A0: un copropriétaire à venir ne se rattache pas encore ici. Vérifier la date saisie.',
    )
    expect({ positions: await ajDb.positions.count(), comptes: await ajDb.comptesCoproprietaires.count(), journal: await ajDb.activityLog.count() }).toEqual(avant)
    expect((await rattacherCoproprietaire('C1', { lotId: 'L3', identiteId: 'i3', dateEntree: '2026-12-19' }, JOUR)).position.dateEntree).toBe('2026-12-19')
  })
})

/**
 * Relecture du 19/12/2026 : une clé saisie à la main à l'onglet « Clés » contournait le refus de « Nouvel appel » (« la
 * part manquante serait appelée aux lots saisis »). L'écriture de l'appel la refuse, dans la transaction.
 */
describe('« Écrire l’appel » sur une clé saisie à la main', () => {
  const appelSur = (cleId: string) => enregistrerNouvelAppel('C1', { ...APPEL, cleId })
  const ecrire = () => ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
  const etat = async () => ({ pieces: await ajDb.traitements.count(), appelees: (await ajDb.echeancesAppel.toArray()).filter((e) => e.traitementId).length })

  beforeEach(async () => {
    await d2()
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
  })

  it('clé 001 sans le lot 3 : refus, rien n’est écrit ; lot ajouté à la clé : l’appel s’écrit sur les trois comptes', async () => {
    const lots = [
      { lotId: 'L1', tantiemes: 450 },
      { lotId: 'L2', tantiemes: 350 },
    ]
    const cle = await enregistrerCle('C1', { code: '001', libelle: 'Charges communes générales', baseDeclaree: null, lots })
    await appelSur(cle.id)
    expect(await refus(ecrire())).toBe(
      'Appel non écrit\u00A0: Clé 001\u00A0: lot 3 absent de la clé\u00A0; sa part serait appelée aux autres lots. L’ajouter à la clé dans «\u00A0Lots & copropriétaires\u00A0».',
    )
    expect(await etat()).toEqual({ pieces: 0, appelees: 0 })
    await enregistrerCle('C1', { code: '001', libelle: 'Charges communes générales', baseDeclaree: null, lots: [...lots, { lotId: 'L3', tantiemes: 200 }] }, { id: cle.id })
    expect((await ecrire()).appelees).toHaveLength(1)
    expect((await lireEtatDesComptes('C1')).soldes).toHaveLength(3)
  })

  it('total différent de la base déclarée : refus ; base corrigée : l’appel s’écrit', async () => {
    const cle = await enregistrerCle('C1', { ...ASCENSEUR_800, baseDeclaree: 1000 })
    await appelSur(cle.id)
    expect(await refus(ecrire())).toBe(
      'Appel non écrit\u00A0: Clé 002\u00A0: ses lots totalisent 800 tantièmes pour une base déclarée de 1\u00A0000\u00A0; l’appel serait réparti sur 800. Corriger la clé ou sa base déclarée dans «\u00A0Lots & copropriétaires\u00A0».',
    )
    expect(await etat()).toEqual({ pieces: 0, appelees: 0 })
    await enregistrerCle('C1', { ...ASCENSEUR_800, baseDeclaree: 800 }, { id: cle.id })
    expect((await ecrire()).appelees).toHaveLength(1)
  })

  it('clé 001 déjà verrouillée, lot créé ensuite : l’appel suivant s’écrit (la clé ne se corrige plus) ; l’écran Lots signale l’écart', async () => {
    await enregistrerNouvelAppel('C1', APPEL)
    await ecrire()
    await enregistrerLot('C1', { numero: '4', tantiemes: QP(10) })
    const cle = await ajDb.clesRepartition.where('[coproprieteId+code]').equals(['C1', '001']).first()
    await enregistrerNouvelAppel('C1', { ...APPEL, libelle: 'Provisions T2 2027', exigibilite: '2027-04-01', cleId: cle?.id ?? null })
    expect((await ecrireAppelDeFonds('C1', { jusquAu: '2027-04-01', mandatId: 'M1' })).appelees).toHaveLength(1)
    expect((await lireEcartsCleGenerale('C1')).ecarts.map((e) => [e.numero, e.dansLaCle])).toEqual([['4', null]])
  })
})

describe('lireIdentitesDuCabinet', () => {
  it('rend les personnes enregistrées, par nom', async () => {
    await personne('2')
    await personne('1')
    expect((await lireIdentitesDuCabinet()).map((i) => i.nom)).toEqual(['Personne 1', 'Personne 2'])
  })
})

describe('import de la liste et clé générale', () => {
  const ligne = (lotNumero: string, numerateur: number) => ({ nom: `Personne du lot ${lotNumero}`, lot: lotNumero, tantiemes: QP(numerateur), solde: 0, tel: '', mail: '' })

  it('sans clé générale : aucun écart', async () => {
    expect(await lireEcartsCleGenerale('C1')).toEqual({ ecarts: [], verrouillee: false })
  })

  it('l’import ne touche pas la clé 001 verrouillée ; les écarts se lisent à part ; le retour de l’import ne change pas', async () => {
    await d2()
    await ouvrirExercice('C1', { ouverture: '2027-01-01', cloture: '2027-12-31' })
    await enregistrerNouvelAppel('C1', APPEL)
    await ecrireAppelDeFonds('C1', { jusquAu: '2027-01-01', mandatId: 'M1' })
    const clesAvant = await ajDb.clesRepartition.toArray()
    const resultat = await useDonneesStore.getState().importerCoproprietaires('C1', [ligne('1', 440), ligne('2', 350), ligne('4', 10)])
    expect(resultat).toEqual({ crees: 3, misAJour: 0 })
    expect(await ajDb.clesRepartition.toArray()).toEqual(clesAvant)
    const { ecarts, verrouillee } = await lireEcartsCleGenerale('C1')
    expect(verrouillee).toBe(true)
    expect(ecarts.map((e) => [e.numero, e.quotePart, e.dansLaCle])).toEqual([
      ['1', 440, 450],
      ['4', 10, null],
    ])
  })

  it('l’import reconnaît un numéro écrit avec une espace insécable (même règle que l’écran)', async () => {
    await enregistrerLot('C1', { numero: 'Lot 12', tantiemes: QP(10) })
    await useDonneesStore.getState().importerCoproprietaires('C1', [ligne('LOT 12', 10)])
    expect((await ajDb.lots.where('coproprieteId').equals('C1').toArray()).map((l) => l.numero).sort()).toEqual(['1', '2', '3', 'Lot 12'])
  })
})

import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import {
  enregistrerDonneesFondsTravauxImmeuble,
  lireDonneesFondsTravauxDeLaCopropriete,
} from '@/lib/administrateur-judiciaire/db/immeuble-fonds-travaux'
import { repoImmeubles } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import {
  DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'
import { DATE_DU_JOUR_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Données de l'immeuble lues par l'obligation du fonds de travaux (décision du 30/11/2026, point 6 de la PR 758) :
 * écrites hors du store, dans la table locale « immeubles » existante (champ non indexé : aucun changement de version
 * de la base). Une ligne par copropriété, créée à la première saisie. Rien n'est écrit ailleurs : ni compte bancaire,
 * ni fiche de copropriété, ni table « fondsTravaux ».
 */

const AUJOURDHUI = '2026-12-02'
/** Année du jour du mode actif : celle que la base passe au domaine quand l'appelant ne donne pas de jour. */
const ANNEE_EN_COURS = Number(DATE_DU_JOUR_ISO.slice(0, 4))

const saisie = (surcharge: Partial<DonneesFondsTravauxImmeuble> = {}): DonneesFondsTravauxImmeuble => ({
  destination: 'habitation_partielle',
  dateReception: '1975-06-30',
  anneeConstruction: 1974,
  lotsLogements: 30,
  lotsBureaux: 2,
  lotsCommerces: 4,
  ...surcharge,
})

let coproprieteId: string

async function creerCopro(nom: string): Promise<string> {
  const vue = await useDonneesStore.getState().createCopropriete({
    nom,
    adresse: '1 rue de l’Exemple, 75000 Paris',
    nbLots: 10,
    rg: '26/00001',
    fondement: 'art. 46 — carence',
  })
  return vue.id
}

beforeEach(async () => {
  await viderBaseLocale()
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [] })
  await useDonneesStore.getState().loadAll()
  coproprieteId = await creerCopro('Résidence des Acacias')
})

describe('Données de l’immeuble pour le fonds de travaux — lecture', () => {
  it('aucune ligne « immeubles » : tout est non renseigné, et la lecture n’écrit rien', async () => {
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('immeuble sans ces données (volet juridique seul) : non renseigné', async () => {
    await repoImmeubles.create({ coproprieteId, diagnostics: [] })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
  })

  it('ligne enregistrée avant les trois nouveaux champs (décision du 02/12/2026) : ils sont lus « non renseignés »', async () => {
    const { destination, dateReception, lotsBureaux } = saisie()
    await repoImmeubles.create({ coproprieteId, donneesFondsTravaux: { destination, dateReception, lotsBureaux } as never })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(
      saisie({ anneeConstruction: null, lotsLogements: null, lotsCommerces: null }),
    )
  })

  it('valeur enregistrée illisible : le champ est lu comme non renseigné', async () => {
    await repoImmeubles.create({ coproprieteId, donneesFondsTravaux: { ...saisie(), destination: 'bureaux' as never } })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(saisie({ destination: null }))
  })

  it('année de construction enregistrée postérieure à l’année en cours : non renseignée (la lecture passe le jour courant au domaine)', async () => {
    const immeuble = await repoImmeubles.create({ coproprieteId, donneesFondsTravaux: saisie({ anneeConstruction: ANNEE_EN_COURS + 1 }) })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(saisie({ anneeConstruction: null }))
    await repoImmeubles.update(immeuble.id, { donneesFondsTravaux: saisie({ anneeConstruction: ANNEE_EN_COURS }) })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(saisie({ anneeConstruction: ANNEE_EN_COURS }))
  })

  it('nombre de lots énorme enregistré (hors de l’écran) : non renseigné', async () => {
    await repoImmeubles.create({ coproprieteId, donneesFondsTravaux: saisie({ lotsLogements: 1e308 }) })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(saisie({ lotsLogements: null }))
  })
})

describe('Données de l’immeuble pour le fonds de travaux — enregistrement', () => {
  it('première saisie : une ligne « immeubles » créée pour la copropriété, journalisée', async () => {
    const immeuble = await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie(), { aujourdhui: AUJOURDHUI })
    const lignes = await ajDb.immeubles.toArray()
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({ id: immeuble.id, coproprieteId, donneesFondsTravaux: saisie() })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(saisie())
    const journal = await ajDb.activityLog.where('entite').equals('immeubles').toArray()
    expect(journal.map((entree) => entree.action)).toEqual(['create'])
  })

  it('nouvelle saisie : la même ligne est modifiée, tous les champs remplacés', async () => {
    const premier = await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie(), { aujourdhui: AUJOURDHUI })
    const second = await enregistrerDonneesFondsTravauxImmeuble(
      coproprieteId,
      { ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES, destination: 'sans_habitation' },
      { aujourdhui: AUJOURDHUI, actor: 'u-1' },
    )
    expect(second.id).toBe(premier.id)
    expect(await ajDb.immeubles.count()).toBe(1)
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual({
      ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
      destination: 'sans_habitation',
    })
    const journal = await ajDb.activityLog.where('entite').equals('immeubles').toArray()
    expect(journal.map((entree) => `${entree.action} par ${entree.qui}`).sort((a, b) => a.localeCompare(b))).toEqual(['create par null', 'update par u-1'])
  })

  it('immeuble déjà en base : complété, son volet juridique gardé', async () => {
    const existant = await repoImmeubles.create({
      coproprieteId,
      diagnostics: [{ famille: 'plomb', typeDocument: 'CREP', date: '2020-01-10', validite: null }],
    })
    await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie(), { aujourdhui: AUJOURDHUI })
    const lignes = await ajDb.immeubles.toArray()
    expect(lignes).toHaveLength(1)
    expect(lignes[0].id).toBe(existant.id)
    expect(lignes[0].diagnostics).toHaveLength(1)
    expect(lignes[0].donneesFondsTravaux).toEqual(saisie())
  })

  it('chaque copropriété a ses données', async () => {
    const autre = await creerCopro('Résidence des Tilleuls')
    await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie(), { aujourdhui: AUJOURDHUI })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(autre)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
    await enregistrerDonneesFondsTravauxImmeuble(autre, saisie({ destination: 'habitation_totale', lotsBureaux: 0 }), { aujourdhui: AUJOURDHUI })
    expect(await lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)).toEqual(saisie())
    expect(await ajDb.immeubles.count()).toBe(2)
  })

  it('copropriété introuvable : refus, rien n’est écrit', async () => {
    await expect(enregistrerDonneesFondsTravauxImmeuble('inconnue', saisie(), { aujourdhui: AUJOURDHUI })).rejects.toThrow(
      'Copropriété introuvable (id=inconnue).',
    )
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('saisie refusée par le domaine (réception ou construction future, lots invalides, destination inconnue) : rien n’est écrit', async () => {
    await expect(
      enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ dateReception: '2026-12-03' }), { aujourdhui: AUJOURDHUI }),
    ).rejects.toThrow(/postérieure à aujourd'hui/)
    await expect(enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ lotsBureaux: -1 }), { aujourdhui: AUJOURDHUI })).rejects.toThrow(
      /Nombre de lots de bureaux invalide/,
    )
    await expect(enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ lotsLogements: 1.5 }), { aujourdhui: AUJOURDHUI })).rejects.toThrow(
      /Nombre de lots de logements invalide/,
    )
    await expect(enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ lotsCommerces: -2 }), { aujourdhui: AUJOURDHUI })).rejects.toThrow(
      /Nombre de lots de commerces invalide/,
    )
    await expect(
      enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ anneeConstruction: 2027 }), { aujourdhui: AUJOURDHUI }),
    ).rejects.toThrow(/postérieure à l'année en cours/)
    await expect(
      enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ destination: 'bureaux' as never }), { aujourdhui: AUJOURDHUI }),
    ).rejects.toThrow(/Destination de l'immeuble inconnue/)
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('sans jour donné, le jour courant sert : année suivante refusée, rien n’est écrit ; année en cours admise', async () => {
    await expect(enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ anneeConstruction: ANNEE_EN_COURS + 1 }))).rejects.toThrow(
      `Année de construction (${ANNEE_EN_COURS + 1}) postérieure à l'année en cours (${ANNEE_EN_COURS}).`,
    )
    expect(await ajDb.immeubles.count()).toBe(0)
    const immeuble = await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ anneeConstruction: ANNEE_EN_COURS }))
    expect(immeuble.donneesFondsTravaux).toEqual(saisie({ anneeConstruction: ANNEE_EN_COURS }))
  })

  it('nombres de lots énormes, chacun ou en total : refus, rien n’est écrit', async () => {
    await expect(
      enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ lotsLogements: 1e308, lotsBureaux: 1e308, lotsCommerces: 0 }), { aujourdhui: AUJOURDHUI }),
    ).rejects.toThrow(/Nombre de lots de logements invalide/)
    await expect(
      enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie({ lotsLogements: Number.MAX_SAFE_INTEGER }), { aujourdhui: AUJOURDHUI }),
    ).rejects.toThrow(/Nombre de lots invalide/)
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('rien n’est écrit ailleurs : ni compte bancaire, ni table « fondsTravaux », ni fiche de copropriété', async () => {
    const avant = await ajDb.coproprietes.get(coproprieteId)
    await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie(), { aujourdhui: AUJOURDHUI })
    expect(await ajDb.banques.count()).toBe(0)
    expect(await ajDb.fondsTravaux.count()).toBe(0)
    expect(await ajDb.coproprietes.get(coproprieteId)).toEqual(avant)
  })
})

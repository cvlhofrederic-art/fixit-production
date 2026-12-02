import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import {
  ACTEUR_CONVERSION_STATUT_MANDAT,
  convertirStatutsMandatsEnregistres,
} from '@/lib/administrateur-judiciaire/db/conversion-statut-mandat'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoCoproprietes, repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { formaterDatesCoproVue, fusionnerCoproMandat } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { indicateursDeLaVue, lireStatutMandat } from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { DATE_DEMO_ISO } from '@/lib/administrateur-judiciaire/mode'
import { STATUT_MANDAT } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Décision du 30/11/2026 (questions produit, F30), côté base locale et données de démonstration : un mandat est créé
 * « En gestion » ; les « En cours » déjà enregistrés sont convertis une seule fois, au chargement des mandats, avec une
 * trace au journal d'activité ; les faits qui fondent les indicateurs sont portés par des champs, pas par le statut.
 */

const reinitialiser = async (): Promise<void> => {
  await viderBaseLocale()
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [] })
}

const creerMandat = async (statut: string, coproprieteId = 'copro-1'): Promise<Mandat> =>
  repoMandats.create({
    coproprieteId,
    fondement: 'art. 46 — carence',
    motif: '',
    tribunal: 'TJ de démonstration',
    rg: '26/00001',
    ordonnance: new Date(2026, 0, 15),
    dureeMois: 12,
    echeance: new Date(2027, 0, 15),
    statut,
    pill: 'sage',
    notifOrdonnance: 'À notifier',
  })

const journalDesMandats = async () => (await ajDb.activityLog.toArray()).filter((ligne) => ligne.entite === 'mandats')

beforeEach(reinitialiser)

describe('création d’un mandat (F30)', () => {
  it('un mandat créé depuis l’écran reçoit « En gestion », et non plus « En cours »', async () => {
    await useDonneesStore.getState().loadAll()
    const vue = await useDonneesStore.getState().createCopropriete({
      nom: 'Résidence des Acacias',
      adresse: '1 rue de l’Exemple, 75000 Paris',
      nbLots: 10,
      rg: '26/00001',
      fondement: 'art. 46 — carence',
    })
    expect(vue.statut).toBe('En gestion')
    expect((await ajDb.mandats.get(vue.mandatId))?.statut).toBe('En gestion')
    expect(lireStatutMandat(vue.statut)).toMatchObject({ etat: 'connu', suivi: true })
  })
})

describe('conversion unique des « En cours » enregistrés (F30)', () => {
  it('au chargement : « En cours » devient « En gestion » en base et dans le store, avec une trace au journal', async () => {
    const enCours = await creerMandat('En cours')
    const enGestion = await creerMandat('En gestion', 'copro-2')
    const dejaJournalisees = new Set((await journalDesMandats()).map((ligne) => ligne.id))

    await useDonneesStore.getState().loadAll()

    expect(useDonneesStore.getState().erreur).toBeNull()
    expect(Object.fromEntries(useDonneesStore.getState().mandats.map((m) => [m.id, m.statut]))).toEqual({
      [enCours.id]: 'En gestion',
      [enGestion.id]: 'En gestion',
    })
    expect((await ajDb.mandats.get(enCours.id))?.statut).toBe('En gestion')
    // Le journal se lit par identifiant, pas dans l'ordre d'écriture : les nouvelles entrées sont celles d'identifiant neuf.
    const traces = (await journalDesMandats()).filter((ligne) => !dejaJournalisees.has(ligne.id))
    expect(traces).toHaveLength(1)
    expect(traces[0]).toMatchObject({
      entite: 'mandats',
      entiteId: enCours.id,
      action: 'update',
      qui: ACTEUR_CONVERSION_STATUT_MANDAT,
      avant: { statut: 'En cours' },
      apres: { statut: 'En gestion', updatedBy: ACTEUR_CONVERSION_STATUT_MANDAT },
    })
    expect(ACTEUR_CONVERSION_STATUT_MANDAT).toMatch(/décision du 30\/11\/2026/)
  })

  it('une seule fois : un second chargement n’écrit plus rien', async () => {
    await creerMandat('En cours')
    await useDonneesStore.getState().loadAll()
    const apresPremier = (await journalDesMandats()).length
    await useDonneesStore.getState().loadAll()
    await useDonneesStore.getState().loadAll()
    expect((await journalDesMandats()).length).toBe(apresPremier)
  })

  it('les autres champs du mandat ne bougent pas (pastille, notification, dates)', async () => {
    const mandat = await creerMandat(' En cours ')
    await useDonneesStore.getState().loadAll()
    const enregistre = (await ajDb.mandats.get(mandat.id)) as Mandat
    expect(enregistre.statut).toBe('En gestion')
    expect(enregistre.updatedBy).toBe(ACTEUR_CONVERSION_STATUT_MANDAT)
    expect({ ...enregistre, statut: mandat.statut, updatedAt: mandat.updatedAt, updatedBy: mandat.updatedBy }).toEqual(mandat)
  })

  it('toute autre valeur reste enregistrée telle quelle : signalée inconnue, mandat suivi, aucune trace', async () => {
    const valeurs = ['Échéance proche', 'Prorogation demandée', 'Notification en cours', 'en cours', 'Archivé', 'Prospect', 'En clôture']
    for (const [i, valeur] of valeurs.entries()) await creerMandat(valeur, `copro-${i}`)
    const avant = (await journalDesMandats()).length
    await useDonneesStore.getState().loadAll()
    expect(useDonneesStore.getState().mandats.map((m) => m.statut).sort()).toEqual([...valeurs].sort())
    expect((await journalDesMandats()).length).toBe(avant)
    expect(lireStatutMandat('Échéance proche')).toMatchObject({ etat: 'inconnu', suivi: true })
  })

  it('un mandat déjà converti par une autre fenêtre n’est pas réécrit', async () => {
    const mandat = await creerMandat('En cours')
    const lus = await repoMandats.list()
    // Une autre fenêtre a converti le mandat entre la lecture et la conversion.
    await repoMandats.update(mandat.id, { statut: 'En gestion' }, { actor: ACTEUR_CONVERSION_STATUT_MANDAT })
    const avant = (await journalDesMandats()).length
    const convertis = await convertirStatutsMandatsEnregistres(lus)
    expect(convertis.map((m) => m.statut)).toEqual(['En gestion'])
    expect((await journalDesMandats()).length).toBe(avant)
  })

  it('aucune montée de version de la base pour cette conversion', async () => {
    const version = ajDb.verno
    await creerMandat('En cours')
    await useDonneesStore.getState().loadAll()
    expect(ajDb.verno).toBe(version)
  })
})

describe('données de démonstration (F30)', () => {
  it('les quatre mandats portent une des cinq valeurs Gestéam', () => {
    expect(DEMO_COPROPRIETES.map((copro) => copro.statut)).toEqual(['En gestion', 'En gestion', 'En gestion', 'En gestion'])
    for (const copro of DEMO_COPROPRIETES) expect(STATUT_MANDAT).toContain(copro.statut)
  })

  it('les faits des indicateurs sont portés par des champs : échéance, demande de prorogation, notification', () => {
    const indicateurs = Object.fromEntries(DEMO_COPROPRIETES.map((copro) => [copro.code, indicateursDeLaVue(copro, DATE_DEMO_ISO)]))
    expect(indicateurs).toEqual({
      LM: [],
      CV: ['echeance_proche'],
      TL: ['prorogation_demandee'],
      VM: ['notification_en_cours'],
    })
    expect(DEMO_COPROPRIETES.map((copro) => copro.prorogationDemandeeLe)).toEqual([undefined, undefined, '20/04/2026', undefined])
  })

  it('le jeu de démonstration de la base : mêmes statuts, demande de prorogation datée sur le seul mandat concerné', async () => {
    await initialiserBaseDemo()
    const mandats = await repoMandats.list()
    expect(mandats.map((m) => m.statut)).toEqual(['En gestion', 'En gestion', 'En gestion', 'En gestion'])
    const parCopro = new Map(mandats.map((m) => [m.coproprieteId, m]))
    expect(parCopro.get('C3')?.prorogationDemandeeLe).toEqual(new Date(2026, 3, 20))
    for (const id of ['C1', 'C2', 'C4']) expect(Object.hasOwn(parCopro.get(id) as Mandat, 'prorogationDemandeeLe')).toBe(false)
    // Rien à convertir dans un jeu de démonstration neuf.
    const avant = (await journalDesMandats()).length
    await useDonneesStore.getState().loadAll()
    expect((await journalDesMandats()).length).toBe(avant)
  })

  it('la vue copropriété transmet la demande de prorogation, formatée ou non', async () => {
    await initialiserBaseDemo()
    const [copros, mandats] = await Promise.all([repoCoproprietes.list(), repoMandats.list()])
    const vue = (id: string) =>
      fusionnerCoproMandat(
        copros.find((c) => c.id === id) as (typeof copros)[number],
        mandats.find((m) => m.coproprieteId === id),
      )
    expect(vue('C3').prorogationDemandeeLe).toEqual(new Date(2026, 3, 20))
    expect(Object.hasOwn(vue('C1'), 'prorogationDemandeeLe')).toBe(false)
    expect(indicateursDeLaVue(formaterDatesCoproVue(vue('C3')), DATE_DEMO_ISO)).toEqual(['prorogation_demandee'])
    expect(indicateursDeLaVue(vue('C2'), DATE_DEMO_ISO)).toEqual(['echeance_proche'])
    expect(indicateursDeLaVue(vue('C4'), DATE_DEMO_ISO)).toEqual(['notification_en_cours'])
  })
})

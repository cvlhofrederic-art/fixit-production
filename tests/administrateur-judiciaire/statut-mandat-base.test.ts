import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import {
  ACTEUR_CONVERSION_STATUT_MANDAT,
  convertirStatutsMandatsEnregistres,
} from '@/lib/administrateur-judiciaire/db/conversion-statut-mandat'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoCoproprietes, repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { ACTEUR_MISE_A_JOUR_DEMO, initialiserBaseDemo, mettreAJourMandatsDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { formaterDatesCoproVue, fusionnerCoproMandat } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { indicateursDeLaVue, lireStatutMandat } from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { CLE_STOCKAGE_MODE, DATE_DEMO_ISO } from '@/lib/administrateur-judiciaire/mode'
import { logger } from '@/lib/logger'
import { STATUT_MANDAT } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Décision du 30/11/2026 (questions produit, F30), côté base locale et données de démonstration : un mandat est créé
 * « En gestion » ; les « En cours » déjà enregistrés sont convertis une seule fois, au chargement des mandats, avec une
 * trace au journal d'activité ; les faits qui fondent les indicateurs sont portés par des champs, pas par le statut.
 */

const reinitialiser = async (): Promise<void> => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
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

afterEach(() => {
  vi.restoreAllMocks()
})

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

describe('conversion impossible à écrire (F30)', () => {
  it('la base refuse l’écriture : tout ce qui a été lu s’affiche, le mandat « En cours » reste suivi, l’échec est signalé', async () => {
    await repoCoproprietes.create({
      code: 'RA',
      nom: 'Résidence des Acacias',
      adresse: '',
      nbLots: 10,
      budget: 0,
      depense: 0,
      impayes: 0,
      fondsTravaux: 0,
    })
    const mandat = await creerMandat('En cours')
    const signaler = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
    const ecriture = vi.spyOn(repoMandats, 'update').mockRejectedValue(new DOMException('Quota dépassé', 'QuotaExceededError'))

    await useDonneesStore.getState().loadAll()

    const etat = useDonneesStore.getState()
    expect(ecriture).toHaveBeenCalledTimes(1)
    expect(etat).toMatchObject({ loaded: true, loading: false, erreur: null })
    expect(etat.coproprietes.map((copro) => copro.nom)).toEqual(['Résidence des Acacias'])
    expect(etat.mandats).toEqual([mandat])
    expect(lireStatutMandat(etat.mandats[0].statut)).toMatchObject({ suivi: true })
    expect(signaler).toHaveBeenCalledTimes(1)
    expect(signaler.mock.calls[0][0]).toMatch(/conversion des statuts de mandat non enregistrée/)
    expect((await ajDb.mandats.get(mandat.id))?.statut).toBe('En cours')
  })

  it('le chargement suivant réessaie, et convertit', async () => {
    const mandat = await creerMandat('En cours')
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
    const ecriture = vi.spyOn(repoMandats, 'update').mockRejectedValueOnce(new Error('écriture refusée'))
    await useDonneesStore.getState().loadAll()
    expect(useDonneesStore.getState().mandats.map((m) => m.statut)).toEqual(['En cours'])
    ecriture.mockRestore()
    await useDonneesStore.getState().loadAll()
    expect(useDonneesStore.getState().mandats.map((m) => m.statut)).toEqual(['En gestion'])
    expect((await ajDb.mandats.get(mandat.id))?.statut).toBe('En gestion')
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

describe('base de démonstration remplie avant la décision (F30)', () => {
  /** Ce que l'ancien jeu de démonstration avait écrit, par copropriété. */
  const ANCIENS = [
    ['C1', 'En cours', 'sage'],
    ['C2', 'Échéance proche', 'amber'],
    ['C3', 'Prorogation demandée', 'rust'],
    ['C4', 'Notification en cours', 'gold'],
  ] as const

  const mandatDe = async (coproprieteId: string): Promise<Mandat> => {
    const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === coproprieteId)
    if (!mandat) throw new Error(`mandat de ${coproprieteId} introuvable`)
    return mandat
  }

  /** Base d'un navigateur qui a ouvert la démonstration avant la décision. */
  const remplirAncienneBase = async (): Promise<void> => {
    await initialiserBaseDemo()
    for (const [coproprieteId, statut, pill] of ANCIENS) {
      const mandat: Mandat = { ...(await mandatDe(coproprieteId)), statut, pill }
      delete mandat.prorogationDemandeeLe
      await ajDb.mandats.put(mandat)
    }
  }

  /** Ce que la décision change dans la démonstration : statut, couleur, date de la demande de prorogation. */
  const champsDecision = async () =>
    Object.fromEntries((await repoMandats.list()).map((m) => [m.coproprieteId, [m.statut, m.pill, m.prorogationDemandeeLe]]))

  it('les quatre mandats reçoivent le statut, la couleur et la date d’une démonstration neuve, et rien d’autre', async () => {
    await initialiserBaseDemo()
    const neuve = await champsDecision()
    await reinitialiser()
    await remplirAncienneBase()
    const avant = await mandatDe('C2')
    await mettreAJourMandatsDemo()
    expect(await champsDecision()).toEqual(neuve)
    const apres = await mandatDe('C2')
    expect(apres.updatedBy).toBe(ACTEUR_MISE_A_JOUR_DEMO)
    expect({ ...apres, statut: avant.statut, pill: avant.pill, updatedAt: avant.updatedAt, updatedBy: avant.updatedBy }).toEqual(avant)
    for (const id of ['C1', 'C2', 'C4']) expect(Object.hasOwn(await mandatDe(id), 'prorogationDemandeeLe')).toBe(false)
  })

  it('après la mise à jour, aucun indicateur n’est répété dans le statut', async () => {
    await remplirAncienneBase()
    await mettreAJourMandatsDemo()
    await useDonneesStore.getState().loadAll()
    const { coproprietes, mandats } = useDonneesStore.getState()
    const vues = coproprietes.map((copro) => fusionnerCoproMandat(copro, mandats.find((m) => m.coproprieteId === copro.id)))
    expect(Object.fromEntries(vues.map((vue) => [vue.code, [vue.statut, indicateursDeLaVue(vue, DATE_DEMO_ISO)]]))).toEqual({
      LM: ['En gestion', []],
      CV: ['En gestion', ['echeance_proche']],
      TL: ['En gestion', ['prorogation_demandee']],
      VM: ['En gestion', ['notification_en_cours']],
    })
  })

  it('une seule fois, avec une trace par mandat au journal : le second appel n’écrit plus rien', async () => {
    await remplirAncienneBase()
    const deja = new Set((await journalDesMandats()).map((ligne) => ligne.id))
    await mettreAJourMandatsDemo()
    const traces = (await journalDesMandats()).filter((ligne) => !deja.has(ligne.id))
    expect(traces.map((ligne) => ligne.qui)).toEqual(ANCIENS.map(() => ACTEUR_MISE_A_JOUR_DEMO))
    await mettreAJourMandatsDemo()
    await useDonneesStore.getState().loadAll()
    expect((await journalDesMandats()).length).toBe(deja.size + ANCIENS.length)
  })

  it('une démonstration neuve n’est pas réécrite', async () => {
    await initialiserBaseDemo()
    const avant = (await journalDesMandats()).length
    await mettreAJourMandatsDemo()
    expect((await journalDesMandats()).length).toBe(avant)
  })

  it('un mandat de démonstration déjà modifié (statut, couleur ou demande datée) est laissé tel quel', async () => {
    await remplirAncienneBase()
    const [c2, c3, c4] = [await mandatDe('C2'), await mandatDe('C3'), await mandatDe('C4')]
    await ajDb.mandats.put({ ...c2, statut: 'Archivé' })
    await ajDb.mandats.put({ ...c3, prorogationDemandeeLe: new Date(2026, 4, 2) })
    await ajDb.mandats.put({ ...c4, pill: 'navy' })
    await mettreAJourMandatsDemo()
    expect(await champsDecision()).toEqual({
      C1: ['En gestion', 'sage', undefined],
      C2: ['Archivé', 'amber', undefined],
      C3: ['Prorogation demandée', 'rust', new Date(2026, 4, 2)],
      C4: ['Notification en cours', 'navy', undefined],
    })
  })

  it('un mandat d’une autre copropriété n’est pas touché, même avec un ancien état', async () => {
    const autre = await creerMandat('Échéance proche', 'copro-1')
    await ajDb.mandats.update(autre.id, { pill: 'amber' })
    await mettreAJourMandatsDemo()
    expect((await ajDb.mandats.get(autre.id))?.statut).toBe('Échéance proche')
  })

  it('en mode données réelles : rien n’est touché', async () => {
    await remplirAncienneBase()
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    await mettreAJourMandatsDemo()
    expect(Object.fromEntries((await repoMandats.list()).map((m) => [m.coproprieteId, m.statut]))).toEqual(
      Object.fromEntries(ANCIENS.map(([id, statut]) => [id, statut])),
    )
  })
})

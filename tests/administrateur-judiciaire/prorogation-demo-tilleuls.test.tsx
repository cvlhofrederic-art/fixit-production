import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_ACTES_CIRCUIT_VALIDATION } from '@/components/administrateur-judiciaire/data/circuit-validation'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { DEMO_NOTIFICATIONS } from '@/components/administrateur-judiciaire/data/notifications'
import { DEMO_EVENEMENTS_PLANNING } from '@/components/administrateur-judiciaire/data/planning'
import { DEMO_TACHES } from '@/components/administrateur-judiciaire/data/taches'
import { DossierJuridictionnelModule } from '@/components/administrateur-judiciaire/modules/pilotage/DossierJuridictionnel'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import {
  ACTEUR_MISE_A_JOUR_PROROGATION_DEMO,
  initialiserBaseDemo,
  mettreAJourProrogationDemo,
} from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Décision du 02/12/2026 (#927 · 5, réponse A du référent métier), partie « démonstration des Tilleuls » : la demande de
 * prorogation datée du 20/04/2026 (date fictive) reste, et montre la pastille « Prorogation demandée » ; le reste de la
 * démonstration est mis d'accord avec elle : la requête est déposée (dossier juridictionnel), la tâche et la notification
 * ne demandent plus de la déposer, le planning n'en prévoit plus le dépôt et le circuit de validation la montre validée et
 * signée. Une démonstration déjà ouverte reçoit les textes enregistrés en base (tâche, notification) une seule fois, sauf
 * ce que l'utilisateur a changé ; le planning et le circuit, sans base, suivent les données de démonstration.
 */

/** Textes de la démonstration avant la décision. */
const ANCIENNE_TACHE = 'Déposer la requête en prorogation de mission'
const ANCIENNE_NOTIFICATION = {
  titre: 'Prorogation à demander',
  description: 'Les Tilleuls · mission art. 29-1 expirée le 05/05 · requête au TJ',
}

/** Événement du planning de démonstration (id 9), avant et après la décision. */
const ANCIEN_EVENEMENT_PLANNING = 'Dépôt requête en prorogation — Les Tilleuls'
const NOUVEL_EVENEMENT_PLANNING = 'Suivi requête en prorogation — Les Tilleuls'

/** Textes de la démonstration après la décision. */
const NOUVELLE_TACHE = 'Relancer le greffe sur la requête en prorogation'
const NOUVELLE_NOTIFICATION = {
  titre: 'Prorogation en attente',
  description: 'Les Tilleuls · requête du 20/04 · mission art. 29-1 expirée le 05/05',
}

async function reinitialiser(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
}

beforeEach(reinitialiser)

afterEach(() => {
  cleanup()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

describe('données de démonstration des Tilleuls', () => {
  it('la demande datée du 20/04/2026 reste sur le mandat des Tilleuls', () => {
    expect(DEMO_COPROPRIETES.find((copro) => copro.code === 'TL')?.prorogationDemandeeLe).toBe('20/04/2026')
  })

  it('tâche t03 : relancer le greffe, et non plus déposer la requête (fondement et échéance inchangés)', () => {
    expect(DEMO_TACHES.find((tache) => tache.id === 't03')).toEqual({
      id: 't03',
      role: 'Juridique',
      code: 'TL',
      title: NOUVELLE_TACHE,
      basis: 'art. 29-1 L. 1965',
      due: '05/06/2026',
      kind: 'doc',
      tpl: 'requete',
    })
    expect(DEMO_TACHES.map((tache) => tache.title)).not.toContain(ANCIENNE_TACHE)
  })

  it('notification n07 : prorogation en attente sur la requête du 20/04', () => {
    expect(DEMO_NOTIFICATIONS.find((notification) => notification.id === 'n07')).toEqual({
      id: 'n07',
      kind: 'legal',
      icon: 'scale',
      time: 'hier',
      title: NOUVELLE_NOTIFICATION.titre,
      desc: NOUVELLE_NOTIFICATION.description,
    })
    expect(DEMO_NOTIFICATIONS.map((notification) => notification.title)).not.toContain(ANCIENNE_NOTIFICATION.titre)
  })

  it('une démonstration neuve porte les nouveaux textes dans la base', async () => {
    expect((await ajDb.taches.get('t03'))?.libelle).toBe(NOUVELLE_TACHE)
    expect(await ajDb.notifications.get('n07')).toMatchObject(NOUVELLE_NOTIFICATION)
  })

  // Planning (semaine figée du 8 au 14 juin 2026) : la requête est déposée depuis le 20/04/2026, le jeudi 11/06 n'en
  // est plus le dépôt mais le suivi (créneau, couleur et personne inchangés).
  it('planning, jeudi 11/06 à 16:00 : suivi de la requête en prorogation, et non plus son dépôt', () => {
    expect(DEMO_EVENEMENTS_PLANNING.find((evenement) => evenement.id === 9)).toEqual({
      id: 9,
      day: 'thu',
      start: '16:00',
      end: '17:00',
      label: NOUVEL_EVENEMENT_PLANNING,
      code: 'TL',
      kind: 'rust',
      owner: 'CN',
    })
    expect(DEMO_EVENEMENTS_PLANNING.map((evenement) => evenement.label)).not.toContain(ANCIEN_EVENEMENT_PLANNING)
  })

  // Circuit de validation : une requête déposée a été validée et signée ; elle n'attend plus la direction.
  it('circuit de validation : la requête en prorogation des Tilleuls est validée et signée (objet et auteur inchangés)', () => {
    expect(DEMO_ACTES_CIRCUIT_VALIDATION.find((acte) => acte.id === 1)).toEqual({
      id: 1,
      objet: 'Requête en prorogation — Les Tilleuls',
      copro: 'Copropriété Les Tilleuls',
      type: 'Requête',
      stage: 'valide',
      by: 'C. Noël',
    })
  })
})

/** Cellules de la ligne « Requête en prorogation de la mission » du dossier juridictionnel. */
const ligneProrogation = (): string[] =>
  Array.from((screen.getByText('Requête en prorogation de la mission').closest('tr') as HTMLElement).querySelectorAll('td')).map(
    (cellule) => cellule.textContent ?? '',
  )

async function rendreDossier(): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <DossierJuridictionnelModule />
      </ToastContext.Provider>,
    )
  })
}

async function demandeDesTilleuls(date: Date | null): Promise<void> {
  const mandat = (await ajDb.mandats.toArray()).find((m) => m.coproprieteId === 'C3')
  if (!mandat) throw new Error('mandat des Tilleuls introuvable')
  await repoMandats.update(mandat.id, { prorogationDemandeeLe: date })
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

describe('dossier juridictionnel des Tilleuls (démonstration)', () => {
  it('la requête en prorogation est déposée le 20/04/2026, ordonnance attendue', async () => {
    await rendreDossier()
    expect(ligneProrogation()).toEqual(['Requête en prorogation de la mission', '20/04/2026', 'Déposée', '—'])
    expect(screen.queryByText('À déposer')).toBeNull()
    expect(screen.queryByText('À préparer')).toBeNull()
  })

  it('la ligne suit la date enregistrée sur le mandat', async () => {
    await demandeDesTilleuls(new Date(2026, 3, 27))
    await rendreDossier()
    expect(ligneProrogation()).toEqual(['Requête en prorogation de la mission', '27/04/2026', 'Déposée', '—'])
  })

  it('demande retirée du mandat : la requête redevient « À déposer », comme avant', async () => {
    await demandeDesTilleuls(null)
    await rendreDossier()
    expect(ligneProrogation()).toEqual(['Requête en prorogation de la mission', 'À déposer', 'À préparer', '—'])
  })
})

describe('démonstration déjà ouverte avant la décision', () => {
  const journal = async () =>
    (await ajDb.activityLog.toArray()).filter((ligne) => ['taches', 'notifications'].includes(ligne.entite))

  /** Base d'un navigateur qui a ouvert la démonstration avant la décision. */
  async function remplirAncienneBase(): Promise<void> {
    await ajDb.taches.update('t03', { libelle: ANCIENNE_TACHE })
    await ajDb.notifications.update('n07', ANCIENNE_NOTIFICATION)
  }

  it('la tâche et la notification reçoivent les nouveaux textes, le reste ne bouge pas, une trace chacune', async () => {
    await remplirAncienneBase()
    const [tacheAvant, notificationAvant] = [await ajDb.taches.get('t03'), await ajDb.notifications.get('n07')]
    const deja = new Set((await journal()).map((ligne) => ligne.id))
    await mettreAJourProrogationDemo()
    const tache = await ajDb.taches.get('t03')
    const notification = await ajDb.notifications.get('n07')
    expect(tache).toEqual({ ...tacheAvant, libelle: NOUVELLE_TACHE, updatedAt: tache?.updatedAt, updatedBy: ACTEUR_MISE_A_JOUR_PROROGATION_DEMO })
    expect(notification).toEqual({
      ...notificationAvant,
      ...NOUVELLE_NOTIFICATION,
      updatedAt: notification?.updatedAt,
      updatedBy: ACTEUR_MISE_A_JOUR_PROROGATION_DEMO,
    })
    const traces = (await journal()).filter((ligne) => !deja.has(ligne.id))
    expect(traces.map((ligne) => [ligne.entite, ligne.entiteId, ligne.action, ligne.qui]).sort()).toEqual([
      ['notifications', 'n07', 'update', ACTEUR_MISE_A_JOUR_PROROGATION_DEMO],
      ['taches', 't03', 'update', ACTEUR_MISE_A_JOUR_PROROGATION_DEMO],
    ])
    expect(ACTEUR_MISE_A_JOUR_PROROGATION_DEMO).toMatch(/décision du 02\/12\/2026/)
  })

  it('une seule fois : le second appel n’écrit plus rien ; une démonstration neuve n’est pas réécrite', async () => {
    const neuve = (await journal()).length
    await mettreAJourProrogationDemo()
    expect((await journal()).length).toBe(neuve)
    await remplirAncienneBase()
    await mettreAJourProrogationDemo()
    await mettreAJourProrogationDemo()
    expect((await journal()).length).toBe(neuve + 2)
  })

  it('ce que l’utilisateur a changé est laissé tel quel', async () => {
    await ajDb.taches.update('t03', { libelle: 'Déposer la requête (relue par le juriste)' })
    await ajDb.notifications.update('n07', { ...ANCIENNE_NOTIFICATION, description: 'Les Tilleuls · requête préparée' })
    await mettreAJourProrogationDemo()
    expect((await ajDb.taches.get('t03'))?.libelle).toBe('Déposer la requête (relue par le juriste)')
    expect(await ajDb.notifications.get('n07')).toMatchObject({
      titre: ANCIENNE_NOTIFICATION.titre,
      description: 'Les Tilleuls · requête préparée',
    })
  })

  it('le mandat des Tilleuls n’est pas touché (sa demande datée est gardée)', async () => {
    await remplirAncienneBase()
    const avant = await ajDb.mandats.toArray()
    await mettreAJourProrogationDemo()
    expect(await ajDb.mandats.toArray()).toEqual(avant)
  })

  it('en mode données réelles : rien n’est touché', async () => {
    await remplirAncienneBase()
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    await mettreAJourProrogationDemo()
    expect((await ajDb.taches.get('t03'))?.libelle).toBe(ANCIENNE_TACHE)
    expect(await ajDb.notifications.get('n07')).toMatchObject(ANCIENNE_NOTIFICATION)
  })
})

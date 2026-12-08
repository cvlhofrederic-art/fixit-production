import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { CoproprietesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/CoproprietesModule'
import { ToastContext, ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import {
  dateDemandeProrogationFr,
  ETATS_NOTIFICATION_ORDONNANCE,
  lireDateDemandeProrogation,
  lireEtatNotificationOrdonnance,
  optionsEtatNotificationOrdonnance,
} from '@/lib/administrateur-judiciaire/domain/saisie-mandat'
import { CLE_STOCKAGE_MODE, DATE_DEMO_ISO } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Décision du 02/12/2026 (#927 · 5, réponse A du référent métier), partie « saisie » : là où le mandat se modifie déjà
 * (Copropriétés, « Modifier »), la date de la demande de prorogation se saisit ou se retire, et l'état de la notification
 * de l'ordonnance se choisit parmi les valeurs de l'application. L'enregistrement les garde, avec une trace au journal
 * d'activité. Garde-fous : une date illisible est refusée, une date postérieure au jour de l'application aussi. Quand une
 * demande est datée, « Demander la prorogation » ne s'affiche plus (Ordonnances & missions), pour tous les mandats.
 * Démonstration : jour du 04/06/2026 ; Les Tilleuls (C3) : échéance du 05/05/2026 dépassée, demande du 20/04/2026.
 */

const etat = () => useDonneesStore.getState()

async function reinitialiser(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
}

beforeEach(reinitialiser)

afterEach(() => {
  cleanup()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

const mandatDe = async (coproprieteId: string): Promise<Mandat> => {
  const mandat = (await ajDb.mandats.toArray()).find((m) => m.coproprieteId === coproprieteId)
  if (!mandat) throw new Error(`mandat de ${coproprieteId} introuvable`)
  return mandat
}

const journalDuMandat = async (mandatId: string) =>
  (await ajDb.activityLog.toArray()).filter((ligne) => ligne.entite === 'mandats' && ligne.entiteId === mandatId)

describe('lecture de la saisie (domaine)', () => {
  it('date vide : aucune demande ; « JJ/MM/AAAA » lisible, au plus tard du jour : date locale', () => {
    expect(lireDateDemandeProrogation('', DATE_DEMO_ISO)).toBeNull()
    expect(lireDateDemandeProrogation('   ', DATE_DEMO_ISO)).toBeNull()
    expect(lireDateDemandeProrogation('20/04/2026', DATE_DEMO_ISO)).toEqual(new Date(2026, 3, 20))
    expect(lireDateDemandeProrogation(' 4/6/2026 ', DATE_DEMO_ISO)).toEqual(new Date(2026, 5, 4))
  })

  it('date illisible : refusée, avec la saisie citée', () => {
    for (const saisie of ['31/02/2026', '2026-04-20', 'avril', '20/04'])
      expect(() => lireDateDemandeProrogation(saisie, DATE_DEMO_ISO)).toThrow(
        `Date de la demande de prorogation illisible (« ${saisie} ») : JJ/MM/AAAA attendu, ou rien s'il n'y a pas de demande.`,
      )
  })

  it('date postérieure au jour de l’application : refusée ; année improbable : refusée', () => {
    expect(() => lireDateDemandeProrogation('05/06/2026', DATE_DEMO_ISO)).toThrow(
      "Demande de prorogation datée du 05/06/2026, après aujourd'hui.",
    )
    expect(() => lireDateDemandeProrogation('20/04/0026', DATE_DEMO_ISO)).toThrow(
      'Demande de prorogation datée du 20/04/0026 : année improbable (faute de frappe ?).',
    )
  })

  it('état de la notification : les trois valeurs de l’application, plus la valeur enregistrée si elle n’en est pas une', () => {
    expect(ETATS_NOTIFICATION_ORDONNANCE).toEqual(['À notifier', 'En cours', 'Effectuée'])
    expect(optionsEtatNotificationOrdonnance('Effectuée')).toEqual(['À notifier', 'En cours', 'Effectuée'])
    expect(optionsEtatNotificationOrdonnance('')).toEqual(['À notifier', 'En cours', 'Effectuée'])
    expect(optionsEtatNotificationOrdonnance('Notifiée par huissier')).toEqual([
      'À notifier',
      'En cours',
      'Effectuée',
      'Notifiée par huissier',
    ])
    expect(lireEtatNotificationOrdonnance('En cours', 'Effectuée')).toBe('En cours')
    expect(lireEtatNotificationOrdonnance('Notifiée par huissier', 'Notifiée par huissier')).toBe('Notifiée par huissier')
    expect(() => lireEtatNotificationOrdonnance('Notifiée', 'Effectuée')).toThrow(
      "État de la notification de l'ordonnance inconnu (« Notifiée ») : À notifier, En cours ou Effectuée attendu.",
    )
  })

  it('demande datée : date « JJ/MM/AAAA » d’une vue (Date de la base ou texte de la démonstration), null sinon', () => {
    expect(dateDemandeProrogationFr({ prorogationDemandeeLe: new Date(2026, 3, 20) })).toBe('20/04/2026')
    expect(dateDemandeProrogationFr({ prorogationDemandeeLe: '20/04/2026' })).toBe('20/04/2026')
    expect(dateDemandeProrogationFr({ prorogationDemandeeLe: null })).toBeNull()
    expect(dateDemandeProrogationFr({})).toBeNull()
    expect(dateDemandeProrogationFr({ prorogationDemandeeLe: '31/02/2026' })).toBeNull()
    expect(dateDemandeProrogationFr({ prorogationDemandeeLe: new Date(Number.NaN) })).toBeNull()
  })
})

describe('enregistrement (store et base)', () => {
  it('la date de la demande et l’état de la notification sont gardés, avec une trace au journal', async () => {
    const avant = await mandatDe('C1')
    // Le journal se lit par identifiant, pas dans l'ordre d'écriture : les nouvelles entrées sont celles d'identifiant neuf.
    const deja = new Set((await journalDuMandat(avant.id)).map((ligne) => ligne.id))
    const vue = await etat().updateCopropriete('C1', {
      nom: 'Résidence Le Méridien',
      adresse: '14 rue de Verdun, 92000 Nanterre',
      nbLots: 36,
      rg: '26/00892',
      fondement: 'art. 46 — carence',
      prorogationDemandeeLe: new Date(2026, 4, 20),
      notifOrdonnance: 'En cours',
    })
    const apres = await mandatDe('C1')
    expect(apres.prorogationDemandeeLe).toEqual(new Date(2026, 4, 20))
    expect(apres.notifOrdonnance).toBe('En cours')
    expect(vue.prorogationDemandeeLe).toEqual(new Date(2026, 4, 20))
    expect(vue.notifOrdonnance).toBe('En cours')
    expect(etat().mandats.find((m) => m.id === avant.id)).toMatchObject({ notifOrdonnance: 'En cours' })
    const nouvelles = (await journalDuMandat(avant.id)).filter((ligne) => !deja.has(ligne.id))
    expect(nouvelles).toHaveLength(1)
    expect(nouvelles[0]).toMatchObject({
      action: 'update',
      avant: { notifOrdonnance: 'Effectuée' },
      apres: { notifOrdonnance: 'En cours', prorogationDemandeeLe: new Date(2026, 4, 20) },
    })
    expect(Object.hasOwn(nouvelles[0].avant as object, 'prorogationDemandeeLe')).toBe(false)
  })

  it('date retirée : enregistrée vide (null), la vue n’en porte plus', async () => {
    const vue = await etat().updateCopropriete('C3', {
      nom: 'Copropriété Les Tilleuls',
      adresse: '3 rue des Lilas, 92100 Boulogne-Billancourt',
      nbLots: 24,
      rg: '24/04521',
      fondement: 'art. 29-1 — difficulté',
      prorogationDemandeeLe: null,
    })
    expect((await mandatDe('C3')).prorogationDemandeeLe).toBeNull()
    expect(Object.hasOwn(vue, 'prorogationDemandeeLe')).toBe(false)
    expect((await mandatDe('C3')).notifOrdonnance).toBe('Effectuée')
  })

  it('sans ces champs : demande et notification inchangées (appelants existants)', async () => {
    await etat().updateCopropriete('C3', {
      nom: 'Copropriété Les Tilleuls',
      adresse: '3 rue des Lilas, 92100 Boulogne-Billancourt',
      nbLots: 24,
      rg: '24/04521',
      fondement: 'art. 29-1 — difficulté',
    })
    expect(await mandatDe('C3')).toMatchObject({ prorogationDemandeeLe: new Date(2026, 3, 20), notifOrdonnance: 'Effectuée' })
  })
})

/** Écran Copropriétés sous le vrai fournisseur de toasts (formulaire rapide et messages). */
async function monterCoproprietes(): Promise<void> {
  await act(async () => {
    render(
      <ToastProvider>
        <CoproprietesModule />
      </ToastProvider>,
    )
  })
  await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
}

const carte = (nom: string): HTMLElement => screen.getByText(nom, { selector: '.entity-card__title' }).closest('.panel') as HTMLElement

function ouvrirModification(nom: string): HTMLElement {
  fireEvent.click(within(carte(nom)).getByRole('button', { name: 'Modifier' }))
  return screen.getByRole('dialog', { name: `Modifier ${nom}` })
}

/**
 * Décision du 08/12/2026, vérification de droit : la date saisie est celle du dépôt de la requête au greffe ; le libellé et
 * le texte d'aide du champ le disent (même donnée, Mandat.prorogationDemandeeLe).
 */
const LIBELLE_CHAMP_DATE = 'Requête en prorogation déposée au greffe le'
const champDate = (formulaire: HTMLElement) => within(formulaire).getByLabelText(LIBELLE_CHAMP_DATE) as HTMLInputElement
const champNotification = (formulaire: HTMLElement) =>
  within(formulaire).getByLabelText("Notification de l'ordonnance") as HTMLSelectElement

async function enregistrer(formulaire: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(within(formulaire).getByRole('button', { name: /Enregistrer/ }))
  })
}

const pastilles = (bloc: Element): string[] => Array.from(bloc.querySelectorAll('.pill')).map((p) => p.textContent ?? '')

describe('écran Copropriétés, « Modifier »', () => {
  it('le formulaire montre la demande datée et l’état de la notification du mandat', async () => {
    await monterCoproprietes()
    const formulaire = ouvrirModification('Copropriété Les Tilleuls')
    expect(champDate(formulaire).value).toBe('20/04/2026')
    // Texte d'aide entier dans le champ dès 320 px de large (mesuré dans Chrome, police Manrope : 180 px de texte pour
    // 184 px de champ).
    expect(champDate(formulaire).placeholder).toBe('JJ/MM/AAAA du greffe ou vide')
    expect(champNotification(formulaire).value).toBe('Effectuée')
    expect(Array.from(champNotification(formulaire).options).map((option) => option.value)).toEqual([
      'À notifier',
      'En cours',
      'Effectuée',
    ])
    fireEvent.click(within(formulaire).getByRole('button', { name: 'Annuler' }))
    expect(champDate(ouvrirModification('Résidence Le Méridien')).value).toBe('')
  })

  it('retirer la date et passer la notification « En cours » : enregistré, pastilles à jour', async () => {
    await monterCoproprietes()
    const formulaire = ouvrirModification('Copropriété Les Tilleuls')
    fireEvent.change(champDate(formulaire), { target: { value: '' } })
    fireEvent.change(champNotification(formulaire), { target: { value: 'En cours' } })
    await enregistrer(formulaire)
    await waitFor(async () => expect((await mandatDe('C3')).notifOrdonnance).toBe('En cours'))
    expect((await mandatDe('C3')).prorogationDemandeeLe).toBeNull()
    await waitFor(() =>
      expect(pastilles(carte('Copropriété Les Tilleuls'))).toEqual(['En gestion', 'Notification en cours', 'art. 29-1 — difficulté']),
    )
    expect(screen.getByText('Copropriété modifiée')).toBeInTheDocument()
  })

  it('saisir une date : enregistrée, la pastille « Prorogation demandée » apparaît', async () => {
    await monterCoproprietes()
    const formulaire = ouvrirModification('Résidence Le Méridien')
    fireEvent.change(champDate(formulaire), { target: { value: '02/06/2026' } })
    await enregistrer(formulaire)
    await waitFor(async () => expect((await mandatDe('C1')).prorogationDemandeeLe).toEqual(new Date(2026, 5, 2)))
    await waitFor(() =>
      expect(pastilles(carte('Résidence Le Méridien'))).toEqual(['En gestion', 'Prorogation demandée', 'art. 46 — carence']),
    )
  })

  it('date future ou illisible : refusée, rien n’est enregistré, le formulaire reste ouvert', async () => {
    await monterCoproprietes()
    const avant = await mandatDe('C3')
    const formulaire = ouvrirModification('Copropriété Les Tilleuls')
    fireEvent.change(champDate(formulaire), { target: { value: '05/06/2026' } })
    await enregistrer(formulaire)
    expect(await screen.findByText("Demande de prorogation datée du 05/06/2026, après aujourd'hui.")).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Modifier Copropriété Les Tilleuls' })).toBeInTheDocument()
    fireEvent.change(champDate(formulaire), { target: { value: '31/02/2026' } })
    await enregistrer(formulaire)
    expect(
      await screen.findByText(
        "Date de la demande de prorogation illisible (« 31/02/2026 ») : JJ/MM/AAAA attendu, ou rien s'il n'y a pas de demande.",
      ),
    ).toBeInTheDocument()
    expect(await mandatDe('C3')).toEqual(avant)
  })

  it('« Nouvelle copropriété » : ni date de demande ni état de notification à saisir (le mandat naît « À notifier »)', async () => {
    await monterCoproprietes()
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }))
    const formulaire = screen.getByRole('dialog', { name: 'Nouvelle copropriété' })
    expect(within(formulaire).queryByLabelText(LIBELLE_CHAMP_DATE)).toBeNull()
    expect(within(formulaire).queryByLabelText("Notification de l'ordonnance")).toBeNull()
  })
})

async function rendreMissions(element: ReactElement): Promise<void> {
  await act(async () => {
    render(<ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
  await waitFor(() => expect(screen.getAllByText('Villa Montaigne').length).toBeGreaterThan(0))
}

/** Boutons de la ligne d'une mission (repérée par son RG). */
const boutonsMission = (rg: string): string[] =>
  Array.from((screen.getByText(`RG ${rg}`).parentElement as HTMLElement).querySelectorAll('button')).map((b) => b.textContent ?? '')

async function recharger(): Promise<void> {
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
}

describe('Ordonnances & missions : « Demander la prorogation » (tous les mandats)', () => {
  it('Les Tilleuls (mission expirée, demande du 20/04/2026) : le bouton ne s’affiche plus', async () => {
    await rendreMissions(<OrdonnancesMissionsModule />)
    expect(boutonsMission('24/04521')).toEqual(['Ouvrir le dossier'])
  })

  it('mission expirée sans demande datée : le bouton s’affiche, comme avant', async () => {
    await repoMandats.update((await mandatDe('C3')).id, { prorogationDemandeeLe: null })
    await recharger()
    await rendreMissions(<OrdonnancesMissionsModule />)
    expect(boutonsMission('24/04521')).toEqual(['Demander la prorogation', 'Ouvrir le dossier'])
  })

  it('un autre mandat expiré : bouton sans demande, plus de bouton dès qu’une demande est datée', async () => {
    const meridien = await mandatDe('C1')
    await repoMandats.update(meridien.id, { echeance: new Date(2026, 4, 1) })
    await recharger()
    await rendreMissions(<OrdonnancesMissionsModule />)
    expect(boutonsMission('26/00892')).toEqual(['Demander la prorogation', 'Ouvrir le dossier'])
    cleanup()
    await repoMandats.update(meridien.id, { prorogationDemandeeLe: new Date(2026, 3, 28) })
    await recharger()
    await rendreMissions(<OrdonnancesMissionsModule />)
    expect(boutonsMission('26/00892')).toEqual(['Ouvrir le dossier'])
  })
})

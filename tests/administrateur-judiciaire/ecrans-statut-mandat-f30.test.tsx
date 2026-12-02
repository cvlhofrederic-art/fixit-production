import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTOMATISATIONS_PAR_ROLE } from '@/components/administrateur-judiciaire/data/automatisations'
import { SuiviDossiersModule } from '@/components/administrateur-judiciaire/modules/cabinet/SuiviDossiersModule'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { CoproprietesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/CoproprietesModule'
import { Fiche360CoproprieteModule } from '@/components/administrateur-judiciaire/modules/pilotage/Fiche360CoproprieteModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écrans du mandat, décision du 30/11/2026 (questions produit, F30) : le statut du mandat est une des cinq valeurs
 * Gestéam ; « Échéance proche », « Prorogation demandée » et « Notification en cours » s'affichent à côté, calculés, et
 * le filtre des missions lit l'indicateur.
 * Démonstration : jour du 04/06/2026 ; Le Clos des Vignes (échéance le 22/07/2026), Les Tilleuls (prorogation demandée
 * le 20/04/2026, échéance du 05/05/2026 dépassée), Villa Montaigne (notification en cours), Le Méridien (rien).
 */

const INDICATEURS = ['Échéance proche', 'Prorogation demandée', 'Notification en cours']

async function reinitialiser(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
}

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
      </ToastContext.Provider>,
    )
  })
}

/** Textes des pastilles (.pill) d'un bloc, dans l'ordre d'affichage. */
const pastilles = (bloc: Element): string[] => Array.from(bloc.querySelectorAll('.pill')).map((p) => p.textContent ?? '')

/** Plus petit bloc de l'écran (classe donnée) qui contient le texte. */
const blocDe = (texte: string, selecteur: string): HTMLElement => {
  const bloc = screen.getAllByText(texte)[0].closest(selecteur)
  if (!bloc) throw new Error(`Bloc « ${selecteur} » introuvable autour de « ${texte} »`)
  return bloc as HTMLElement
}

beforeEach(reinitialiser)

afterEach(() => {
  cleanup()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

describe('F30 — statut « En gestion » et indicateurs à côté du statut', () => {
  it('tableau de bord, « État des mandats » : un indicateur par mandat concerné, à côté de « En gestion »', async () => {
    await rendre(<TableauDeBordModule />)
    const panneau = blocDe('État des mandats', '.panel')
    const ligneDe = (nom: string) => pastilles(within(panneau).getByText(nom).closest('.list-row') as HTMLElement)
    expect(ligneDe('Résidence Le Méridien')).toEqual(['En gestion'])
    expect(ligneDe('Le Clos des Vignes')).toEqual(['En gestion', 'Échéance proche'])
    expect(ligneDe('Copropriété Les Tilleuls')).toEqual(['En gestion', 'Prorogation demandée'])
    expect(ligneDe('Villa Montaigne')).toEqual(['En gestion', 'Notification en cours'])
  })

  it('ordonnances et missions : statut, puis indicateurs ; rien n’est écrit dans le statut', async () => {
    await rendre(<OrdonnancesMissionsModule />)
    await waitFor(() => expect(screen.getAllByText('Villa Montaigne').length).toBeGreaterThan(0))
    const mission = (rg: string) => pastilles(screen.getByText(`RG ${rg}`).parentElement as HTMLElement)
    expect(mission('26/00892')).toEqual(['art. 46 — carence', 'En gestion'])
    expect(mission('25/03517')).toEqual(['art. 46 — carence', 'En gestion', 'Échéance proche'])
    expect(mission('24/04521')).toEqual(['art. 29-1 — difficulté', 'En gestion', 'Prorogation demandée'])
    expect(mission('26/01044')).toEqual(['art. 46 — carence', 'En gestion', 'Notification en cours'])
  })

  it('ordonnances et missions : le filtre « Échéance / prorogation » lit l’indicateur, plus le statut', async () => {
    // Le Méridien : échéance lointaine (12/03/2027), demande de prorogation datée → retenu par le filtre.
    const mandats = await repoMandats.list()
    const meridien = mandats.find((m) => m.coproprieteId === 'C1')
    const montaigne = mandats.find((m) => m.coproprieteId === 'C4')
    if (!meridien || !montaigne) throw new Error('mandats de démonstration introuvables')
    await repoMandats.update(meridien.id, { prorogationDemandeeLe: new Date(2026, 4, 20) })
    // Villa Montaigne : ancien état de la maquette resté dans le statut, sans demande datée → non retenu.
    await repoMandats.update(montaigne.id, { statut: 'Prorogation demandée' })
    useDonneesStore.setState({ loaded: false, loading: false })
    await useDonneesStore.getState().loadAll()
    await rendre(<OrdonnancesMissionsModule />)
    await waitFor(() => expect(screen.getAllByText('Villa Montaigne').length).toBeGreaterThan(0))
    const puce = screen.getByRole('button', { name: /Échéance \/ prorogation/ })
    expect(puce.textContent).toMatch(/3$/)
    fireEvent.click(puce)
    const affichees = ['Résidence Le Méridien', 'Le Clos des Vignes', 'Copropriété Les Tilleuls', 'Villa Montaigne'].filter(
      (nom) => screen.queryAllByText(nom).length > 0,
    )
    expect(affichees).toEqual(['Résidence Le Méridien', 'Le Clos des Vignes', 'Copropriété Les Tilleuls'])
  })

  it('portefeuille (Copropriétés) : chaque carte porte « En gestion », l’indicateur éventuel, puis le fondement', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    const carte = (nom: string) => pastilles(blocDe(nom, '.entity-card'))
    expect(carte('Résidence Le Méridien')).toEqual(['En gestion', 'art. 46 — carence'])
    expect(carte('Le Clos des Vignes')).toEqual(['En gestion', 'Échéance proche', 'art. 46 — carence'])
    expect(carte('Copropriété Les Tilleuls')).toEqual(['En gestion', 'Prorogation demandée', 'art. 29-1 — difficulté'])
    expect(carte('Villa Montaigne')).toEqual(['En gestion', 'Notification en cours', 'art. 46 — carence'])
  })

  it('fiche de la copropriété (Détails) : l’indicateur suit le statut, avant l’échéance', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    fireEvent.click(within(blocDe('Copropriété Les Tilleuls', '.entity-card')).getByRole('button', { name: 'Détails' }))
    const boite = await screen.findByRole('dialog')
    expect(pastilles(boite).slice(0, 3)).toEqual(['En gestion', 'Prorogation demandée', 'Échéance 05/05/2026'])
  })

  it('fiche de la copropriété (Détails) : la pastille « Échéance » garde ses couleurs d’avant', async () => {
    await rendre(<CoproprietesModule />)
    await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
    for (const [nom, couleur] of [
      ['Résidence Le Méridien', 'sage'],
      ['Le Clos des Vignes', 'amber'],
      ['Copropriété Les Tilleuls', 'rust'],
      ['Villa Montaigne', 'gold'],
    ] as const) {
      fireEvent.click(within(blocDe(nom, '.entity-card')).getByRole('button', { name: 'Détails' }))
      const boite = await screen.findByRole('dialog')
      const echeance = Array.from(boite.querySelectorAll('.pill')).find((p) => /^Échéance \d/.test(p.textContent ?? ''))
      expect(Array.from(echeance?.classList ?? []), nom).toContain(couleur)
      fireEvent.click(within(boite).getAllByRole('button', { name: /Fermer/ })[0])
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
  })

  it('fiche 360 : ligne « Statut » du panneau « Mandat »', async () => {
    for (const [code, attendu] of [
      ['LM', ['En gestion']],
      ['CV', ['En gestion', 'Échéance proche']],
      ['TL', ['En gestion', 'Prorogation demandée']],
      ['VM', ['En gestion', 'Notification en cours']],
    ] as const) {
      useSelectionDossier.setState({ code, coproprietaireId: null })
      await rendre(<Fiche360CoproprieteModule />)
      await waitFor(() => expect(screen.getAllByText('Fondement saisi').length).toBeGreaterThan(0))
      const ligne = within(blocDe('Fondement saisi', '.panel')).getByText('Statut').parentElement as HTMLElement
      expect(pastilles(ligne), code).toEqual(attendu)
      cleanup()
    }
  })

  it('fenêtre de suivi du dossier : l’indicateur est à côté du statut', async () => {
    for (const [code, attendu] of [
      ['LM', []],
      ['CV', ['Échéance proche']],
      ['TL', ['Prorogation demandée']],
      ['VM', ['Notification en cours']],
    ] as const) {
      useSelectionDossier.setState({ code, coproprietaireId: null })
      await rendre(<SuiviDossiersModule />)
      fireEvent.click(screen.getAllByRole('button', { name: /Ouvrir dossier/ })[0])
      const boite = await screen.findByRole('dialog')
      // Même bloc que la liste « Statut : » (retour à la ligne ensemble), et non une pastille isolée plus loin.
      const blocStatut = within(boite).getByLabelText('Statut :').parentElement as HTMLElement
      expect(pastilles(blocStatut).filter((p) => INDICATEURS.includes(p)), code).toEqual(attendu)
      cleanup()
    }
  })

  it('automatisation « Notifier les ordonnances en attente » : compte les notifications en cours, pas un statut', () => {
    const automatisation = AUTOMATISATIONS_PAR_ROLE.find((a) => a.id === 'notif')
    expect(automatisation?.run()).toBe('1 notification(s) envoyée(s)')
  })
})

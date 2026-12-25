import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DEMO_OBLIGATIONS } from '@/components/administrateur-judiciaire/data/obligations'
import { listerGroupesModulesAttribuables } from '@/components/administrateur-judiciaire/modules/gestion/equipe/acces-par-role'
import { HonorairesTaxationModule } from '@/components/administrateur-judiciaire/modules/mandat/HonorairesTaxation'
import { LIBELLES_ROUTES } from '@/components/administrateur-judiciaire/shell/nav-config'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { ETAPES_TAXATION } from '@/lib/administrateur-judiciaire/domain/honoraires'
import { construireEcheancierObligations } from '@/lib/administrateur-judiciaire/domain/obligations'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { monterShellJudiciaire, preparerShellJudiciaire } from '../helpers/shell-judiciaire'

/**
 * Réponses du référent métier du 14/12/2026 (#1001 · c1 B et #1001 · c3 B) : le mot « taxation » quitte l'écran des
 * honoraires. Titre de l'écran, entrée du menu et barre du haut « Honoraires & rémunération » ; panneau « Cycle de la
 * rémunération » ; étapes « Demande au président » et « Ordonnance du président » ; boutons « Déposer la demande au
 * président » et « Recouvrer après l'ordonnance » ; objet de l'obligation O4 « État de frais et honoraires (fixation
 * par le juge) » ; tuile « Recours (premier président) ». « Total à taxer (TTC) », laissé alors en place, devient
 * « Total TTC » avec le retrait de « taxation » partout (suite des 10 et 16/12/2026, à valider par le référent métier) :
 * mot neutre, juste avant comme après le dépôt de la demande au président.
 */

// Écrans du registre remplacés par un écran factice : seuls comptent ici le menu et la barre du haut du Shell.
vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return <div data-testid="ecran-registre" />
    },
}))

preparerShellJudiciaire()

const texteDe = (element: Element | null): string => (element?.textContent ?? '').replace(/\s+/g, ' ').trim()

describe('Données', () => {
  it('libellé de la route « honoraires » (menu et barre du haut)', () => {
    expect(LIBELLES_ROUTES.honoraires).toBe('Honoraires & rémunération')
  })

  it('étapes du cycle de la rémunération', () => {
    expect([...ETAPES_TAXATION]).toEqual([
      'Diligences',
      'État de frais',
      'Demande au président',
      'Ordonnance du président',
      'Recouvrement',
    ])
  })

  it("objet de l'obligation O4", () => {
    const o4 = DEMO_OBLIGATIONS.find((obligation) => obligation.id === 'O4')
    expect(o4?.objet).toBe('État de frais et honoraires (fixation par le juge)')
  })
})

// Relecture indépendante de la PR : autres écrans qui reprennent ces textes.
describe('Autres écrans', () => {
  it('Obligations & échéances : la ligne O4 est lue dans le code, pas dans la base de démonstration', () => {
    const o4 = construireEcheancierObligations([], AUJOURDHUI_ISO).find((ligne) => ligne.id === 'O4')
    expect(o4?.source).toBe('suivi')
    expect(o4?.objet).toBe('État de frais et honoraires (fixation par le juge)')
  })

  it('Équipe du cabinet : module attribuable « Honoraires & rémunération » (accès d’un collaborateur)', () => {
    const mandat = listerGroupesModulesAttribuables().find((groupe) => groupe.title === 'Mandat judiciaire')
    expect(mandat?.items.find((module) => module.id === 'honoraires')?.label).toBe('Honoraires & rémunération')
  })
})

describe('Shell ouvert sur l’écran des honoraires', () => {
  it('menu, favori et barre du haut (ordinateur et téléphone) disent « Honoraires & rémunération »', async () => {
    window.history.replaceState(null, '', '#honoraires')
    await monterShellJudiciaire()
    const entree = [...document.querySelectorAll('.nav-item')].find((bouton) => texteDe(bouton) === 'Honoraires & rémunération')
    expect(entree).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ajouter Honoraires & rémunération aux favoris' })).toBeTruthy()
    expect(texteDe(document.querySelector('.crumb b'))).toBe('Honoraires & rémunération')
    expect(texteDe(document.querySelector('.crumb-mobile b'))).toBe('Honoraires & rémunération')
    expect(document.body.textContent).not.toContain('Honoraires & taxation')
  })
})

describe('Écran Honoraires & rémunération', () => {
  async function rendreHonoraires(): Promise<void> {
    useSelectionDossier.setState({ code: 'LM', coproprietaireId: null })
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <HonorairesTaxationModule />
        </ToastContext.Provider>,
      )
    })
  }

  it('titre, cycle, étapes et boutons (#1001 · c1 B)', async () => {
    await rendreHonoraires()
    expect(texteDe(document.querySelector('h1'))).toBe('Honoraires & rémunération')
    expect(screen.getByRole('heading', { name: 'Cycle de la rémunération' })).toBeTruthy()
    expect(screen.getByText('Demande au président')).toBeTruthy()
    expect(screen.getByText('Ordonnance du président')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Déposer la demande au président' })).toBeTruthy()
    expect(screen.getByRole('button', { name: "Recouvrer après l'ordonnance" })).toBeTruthy()
  })

  it('tuile du recours (#1001 · c3 B)', async () => {
    await rendreHonoraires()
    expect(screen.getByText('1 mois')).toBeTruthy()
    expect(screen.getByText('Recours (premier président)')).toBeTruthy()
    expect(screen.getByText('à compter de la notification')).toBeTruthy()
  })

  it('plus de « taxation », de « Recours en taxe » ni de « Total à taxer » à l’écran ; « Total TTC »', async () => {
    await rendreHonoraires()
    const texte = document.body.textContent ?? ''
    expect(texte).not.toContain('taxation')
    expect(texte).not.toContain('Recours en taxe')
    expect(texte).not.toContain('Total à taxer')
    // Aucune demande n'est déposée pour Le Méridien (étape « État de frais ») : le total n'est pas dit « demandé ».
    expect(texte).not.toContain('Total demandé')
    expect(screen.getByText('Total TTC')).toBeTruthy()
  })
})

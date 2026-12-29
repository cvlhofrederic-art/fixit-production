import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_OBLIGATIONS } from '@/components/administrateur-judiciaire/data/obligations'
import { DEMO_TACHES } from '@/components/administrateur-judiciaire/data/taches'
import { repondreAgentSimule } from '@/components/administrateur-judiciaire/modules/agents-ia/AgentChatPage'
import { HonorairesTaxationModule } from '@/components/administrateur-judiciaire/modules/mandat/HonorairesTaxation'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Vérification de droit du 10/12/2026 : les art. 704 à 718 du CPC ne sont pas la base de la rémunération du cabinet.
 * Le président du tribunal judiciaire la fixe (décret de 1967 art. 61-1-5 et 61-1-4 avec l'arrêté du 8 octobre 2015
 * pour l'art. 29-1 et le mandat ad hoc ; C. com. R. 814-27 pour les autres mandats). Seuls les art. 714 à 718 restent
 * cités, pour le recours d'un mois devant le premier président de la cour d'appel.
 */

const RACINE = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire')
const FICHIERS = [
  'data/obligations.ts',
  'data/taches.ts',
  'modules/agents-ia/AgentChatPage.tsx',
  'modules/mandat/HonorairesTaxation.tsx',
  'modules/mandat/TableauDeBordModule.tsx',
]

beforeAll(async () => {
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
})

beforeEach(() => {
  useSelectionDossier.setState({ code: 'LM', coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

const texteDe = (element: Element | null): string => (element?.textContent ?? '').replace(/\s+/g, ' ').trim()

describe('Données : obligation O4 et tâche t04', () => {
  it('O4 cite R. 814-27 et le recours des art. 714 à 718, fixé par le président du TJ', () => {
    const o4 = DEMO_OBLIGATIONS.find((obligation) => obligation.id === 'O4')
    // Objet revu par les réponses du référent métier du 14/12/2026 (#1001 · c1 B).
    expect(o4?.objet).toBe('État de frais et honoraires (fixation par le juge)')
    expect(o4?.base).toBe('C. com. R. 814-27 · recours : CPC art. 714 à 718')
    expect(o4?.note).toBe('Fixée par le président du TJ qui a désigné le cabinet')
  })

  it('la tâche t04 cite R. 814-27 et le recours des art. 714 à 718', () => {
    const t04 = DEMO_TACHES.find((tache) => tache.id === 't04')
    expect(t04?.title).toBe("Établir l'état de frais et honoraires")
    expect(t04?.basis).toBe('C. com. R. 814-27 · recours : CPC art. 714 à 718')
  })
})

describe('Assistant : réponse sur les honoraires', () => {
  it('le président du TJ fixe, selon le régime, avec le recours des art. 714 à 718', () => {
    const attendu =
      "Le président du tribunal judiciaire qui vous a désigné fixe vos honoraires : pour l'art. 29-1 et le mandat ad hoc, selon le décret de 1967 (art. 61-1-5 et 61-1-4) et le barème de l'arrêté du 8 octobre 2015 sous 500 lots ; pour les autres mandats, sur justification de la mission accomplie (C. com. art. R. 814-27). Recours devant le premier président de la cour d'appel, dans le mois de la notification (CPC art. 714 à 718)."
    expect(repondreAgentSimule('juridique', 'Comment sont fixés mes honoraires ?', 'Alfredo')).toBe(attendu)
  })
})

describe('Écran Honoraires', () => {
  function rendreHonoraires(): void {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <HonorairesTaxationModule />
      </ToastContext.Provider>,
    )
  }

  it('chapeau, étape en cours et relevé des diligences cités au droit vérifié', () => {
    rendreHonoraires()
    expect(
      texteDe(document.querySelector('.lede')),
    ).toBe(
      "Rémunération fixée par le président du tribunal judiciaire qui a désigné le cabinet : décret de 1967 et barème de l'arrêté du 8 octobre 2015 pour l'art. 29-1 et le mandat ad hoc (sous 500 lots), sinon sur justification de la mission (C. com. art. R. 814-27). Recours d'un mois devant le premier président de la cour d'appel (CPC art. 714 à 718).",
    )
    expect(screen.getByText('Fixation par le président du TJ')).toBeTruthy()
    expect(screen.getByText('Justification des diligences, remise au président du TJ')).toBeTruthy()
    expect(screen.queryByText('CPC 704-718')).toBeNull()
    expect(screen.queryByText("Base de l'état de frais soumis au juge taxateur")).toBeNull()
  })

  // Libellé revu par les réponses du référent métier du 14/12/2026 (#1001 · c3 B) ; délai et point de départ inchangés.
  it('la tuile du recours nomme le premier président', () => {
    rendreHonoraires()
    expect(screen.getByText('1 mois')).toBeTruthy()
    expect(screen.getByText('Recours (premier président)')).toBeTruthy()
    expect(screen.getByText('à compter de la notification')).toBeTruthy()
  })
})

describe('Tableau de bord : raccourci « Établir un état de frais »', () => {
  it('précise la fixation par le juge et le recours des art. 714 à 718', async () => {
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <RoleCabinetContext.Provider value="Direction">
            <TableauDeBordModule />
          </RoleCabinetContext.Provider>
        </ToastContext.Provider>,
      )
    })
    const raccourci = screen.getByText('Établir un état de frais').closest('button')
    expect(texteDe(raccourci)).toContain('Fixation par le juge · recours CPC 714-718')
    expect(screen.queryByText('Taxation — CPC 704-718')).toBeNull()
  })
})

describe('Sources', () => {
  it.each(FICHIERS)("%s ne cite plus l'art. 704", (fichier) => {
    const source = readFileSync(join(RACINE, fichier), 'utf8')
    expect(source).not.toContain('704')
  })
})

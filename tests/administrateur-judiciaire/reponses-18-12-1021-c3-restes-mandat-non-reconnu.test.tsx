import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { EtenduePouvoirsModule } from '@/components/administrateur-judiciaire/modules/pilotage/EtenduePouvoirsModule'
import { PriseFonctionModule } from '@/components/administrateur-judiciaire/modules/pilotage/PriseFonction'
import { RedressementModule } from '@/components/administrateur-judiciaire/modules/pilotage/Redressement'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { FICHES_REGIMES } from '@/lib/administrateur-judiciaire/domain/fondements'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Réponses du référent métier du 18/12/2026 (#1021 · c3, option A) : « Une PR de suite, avec captures, pour les quatre
 * endroits (1) à (4). » Les restes de l'erreur corrigée par #1021 pour un mandat que le logiciel ne reconnaît pas (mandat
 * ad hoc, dont « art. 29-1 A à 29-1 C », fondement vide, administrateur ad hoc de l'art. 49) : (1) la fiche d'une mission
 * d'« Ordonnances & missions », (2) le rapport de prise de fonction (sur-titre et mesure du compte séparé), (3) l'indicateur
 * « Notification de l'ordonnance » d'un mandat de l'art. 29-1 sans échéance calculée, (4) les écrans « Étendue des
 * pouvoirs » et « Redressement ». Les régimes reconnus gardent leurs textes, mot pour mot, dont le sur-titre du rapport de
 * prise de fonction pour l'art. 29-1 et l'art. 47 (« Syndic judiciaire · … »). D. 1967 art. 59 (en vigueur depuis le
 * 01/01/2020) ne vise que « les cas prévus aux articles 46 à 48 » ; sous l'art. 29-1, D. 1967 art. 62-5 (en vigueur
 * depuis le 01/01/2020) : « dans le mois de son prononcé » (textes relus le 22/12/2026). Données fictives de la
 * démonstration ; ce n'est pas un avis juridique.
 */

const NEUTRE = 'à compléter selon le fondement du mandat'
const NON_RECONNUS = ['', 'Mandat ad hoc', 'Mandataire ad hoc (art. 29-1 A)', 'art. 29-1 C', 'Administrateur ad hoc (art. 49)']
const ART_46 = 'art. 46 — carence'
const ART_47 = 'Administrateur provisoire (art. 47)'
const ART_291 = 'art. 29-1 — difficulté'

const push = vi.fn()

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(<ToastContext.Provider value={{ push, dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
}

/** Le mandat de démonstration de Villa Montaigne (C4) reçoit le fondement donné ; le store relit la base. */
async function fonderVillaMontaigne(fondement: string): Promise<void> {
  const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === 'C4')
  if (!mandat) throw new Error('Mandat de démonstration de Villa Montaigne introuvable.')
  await repoMandats.update(mandat.id, { fondement })
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: 'VM', coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  push.mockClear()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

// (1) Ordonnances & missions : fiche « dossier » de la mission de Villa Montaigne
/** Ouvre la fiche « dossier » de la seule mission affichée (Villa Montaigne choisie) et rend la fenêtre. */
async function ouvrirFicheMission(): Promise<HTMLElement> {
  await rendre(<OrdonnancesMissionsModule />)
  fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }))
  return screen.getByRole('dialog')
}

describe('#1021 · c3 (1) — Ordonnances & missions, fiche d’une mission', () => {
  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s » : champ « Notification », sans article', async (fondement) => {
    await fonderVillaMontaigne(fondement)
    const fiche = await ouvrirFicheMission()
    expect(within(fiche).getByText('Notification')).toBeTruthy()
    expect(fiche.textContent).not.toMatch(/art\. 59|62-5/)
  })

  it.each([
    [ART_46, 'Notification (art. 59 décret)'],
    [ART_47, 'Notification (art. 59 décret)'],
    [ART_291, 'Notification (art. 62-5 décret)'],
  ])('régime reconnu « %s » : « %s », inchangé', async (fondement, libelle) => {
    await fonderVillaMontaigne(fondement)
    const fiche = await ouvrirFicheMission()
    expect(within(fiche).getByText(libelle)).toBeTruthy()
  })
})

// (2) Rapport de prise de fonction (bouton « Exporter l'état »), Villa Montaigne (compte séparé « À faire »)
interface DocumentPousse {
  eyebrow: string
  lines: unknown[]
}

/** Document « Rapport de prise de fonction » poussé par le bouton « Exporter l'état ». */
async function rapportPriseFonction(): Promise<DocumentPousse> {
  await rendre(<PriseFonctionModule />)
  push.mockClear()
  fireEvent.click(screen.getByRole('button', { name: "Exporter l'état" }))
  expect(push).toHaveBeenCalledTimes(1)
  return push.mock.calls[0][0] as DocumentPousse
}

const MESURE_RECONNU = { li: 'Ouverture du compte séparé (art. 18 II L. 1965)' }
const MESURE_NON_RECONNU = {
  li: 'Ouverture du compte séparé, si la mission comprend la gestion des fonds (art. 18 II L. 1965, à confirmer)',
}

describe('#1021 · c3 (2) — rapport de prise de fonction', () => {
  it.each(NON_RECONNUS.map((f) => [f]))(
    'fondement « %s » : sur-titre « Mandataire de justice », mesure du compte séparé sous réserve',
    async (fondement) => {
      await fonderVillaMontaigne(fondement)
      const { eyebrow, lines } = await rapportPriseFonction()
      expect(eyebrow).toBe('Mandataire de justice · Cabinet Delaunay')
      expect(lines).toContainEqual(MESURE_NON_RECONNU)
      expect(lines).not.toContainEqual(MESURE_RECONNU)
    },
  )

  it.each([[ART_46], [ART_47], [ART_291]])(
    'régime reconnu « %s » : sur-titre « Syndic judiciaire » et mesure inchangés, mot pour mot',
    async (fondement) => {
      await fonderVillaMontaigne(fondement)
      const { eyebrow, lines } = await rapportPriseFonction()
      expect(eyebrow).toBe('Syndic judiciaire · Cabinet Delaunay')
      expect(lines).toContainEqual(MESURE_RECONNU)
      expect(lines).not.toContainEqual(MESURE_NON_RECONNU)
    },
  )
})

// (3) Indicateur « Notification de l'ordonnance » sans échéance calculée (base locale indisponible, mode démonstration)
/** Chiffre du haut (Kpis) dont le libellé est donné : nombre et ligne du dessous. */
const chiffre = (libelle: string): { num: string; sub: string } => {
  const carte = Array.from(document.querySelectorAll('.kpi')).find((k) => k.querySelector('.lbl')?.textContent === libelle)
  if (!carte) throw new Error(`Chiffre « ${libelle} » introuvable`)
  return { num: carte.querySelector('.num')?.textContent ?? '', sub: carte.querySelector('.sub')?.textContent ?? '' }
}

describe('#1021 · c3 (3) — indicateur de la notification sans échéance calculée', () => {
  beforeEach(() => {
    // Base locale en erreur : l'écran retombe sur les copropriétés de démonstration, le moteur ne rend aucune échéance.
    useDonneesStore.setState({ loaded: true, loading: false, erreur: 'base locale indisponible (essai)' })
  })

  it('art. 29-1 (Les Tilleuls) : D. 1967 art. 62-5, et non plus l’art. 59', async () => {
    useSelectionDossier.setState({ code: 'TL' })
    await rendre(<PriseFonctionModule />)
    expect(chiffre("Notification de l'ordonnance")).toEqual({
      num: '1 mois',
      sub: 'D. 1967 art. 62-5 · 1 mois après le prononcé',
    })
  })

  it('art. 46 (Villa Montaigne) : D. 1967 art. 59, inchangé', async () => {
    await rendre(<PriseFonctionModule />)
    expect(chiffre("Notification de l'ordonnance")).toEqual({
      num: '1 mois',
      sub: 'D. 1967 art. 59 · 1 mois après le prononcé',
    })
  })
})

// (4) Étendue des pouvoirs : panneau du régime (le premier panneau de l'écran)
/** Premier panneau de l'écran (régime de la copropriété) : titre, sous-titre, texte. */
const panneauRegime = (): { titre: string; sous: string; texte: string } => {
  const panneau = document.querySelector('.panel')
  if (!panneau) throw new Error('Panneau du régime introuvable')
  return {
    titre: panneau.querySelector('h3')?.textContent ?? '',
    sous: panneau.querySelector('.panel-head .sub')?.textContent ?? '',
    texte: panneau.querySelector('.panel-body')?.textContent ?? '',
  }
}

describe('#1021 · c3 (4) — Étendue des pouvoirs', () => {
  it.each(NON_RECONNUS.map((f) => [f]))(
    'fondement « %s » : le fondement saisi, sans pouvoirs cochés ni texte d’un autre régime',
    async (fondement) => {
      await fonderVillaMontaigne(fondement)
      await rendre(<EtenduePouvoirsModule />)
      const { titre, sous, texte } = panneauRegime()
      expect(titre).toBe(`Régime : ${fondement.trim() || 'Fondement à compléter'}`)
      expect(sous).toBe(NEUTRE)
      expect(texte).toBe("Mission et pouvoirs : ceux que fixe l'ordonnance de désignation.Durée : fixée par l'ordonnance")
      expect(texte).not.toMatch(/Pouvoirs conférés|29-1 de la loi|art\. 46|Administrateur provisoire|Syndic judiciaire/)
    },
  )

  it.each([
    [ART_46, FICHES_REGIMES.sj],
    [ART_47, FICHES_REGIMES.ap47],
    [ART_291, FICHES_REGIMES.ap291],
  ])('régime reconnu « %s » : fiche du régime inchangée', async (fondement, fiche) => {
    await fonderVillaMontaigne(fondement)
    await rendre(<EtenduePouvoirsModule />)
    const { titre, sous, texte } = panneauRegime()
    expect(titre).toBe(`Régime : ${fiche.label}`)
    expect(sous).toBe(fiche.basis)
    expect(texte).toBe(`${fiche.mission}Pouvoirs conférés${fiche.pouvoirs.join('')}Durée : ${fiche.duree}`)
  })
})

// (4) Redressement
describe('#1021 · c3 (4) — Redressement', () => {
  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s » : état vide, sans l’écran de l’administration provisoire', async (fondement) => {
    await fonderVillaMontaigne(fondement)
    await rendre(<RedressementModule />)
    expect(screen.getByText('Aucun redressement pour Villa Montaigne')).toBeTruthy()
    expect(
      screen.getByText(
        `Le redressement ne concerne que les copropriétés sous administration provisoire (art. 29-1). Fondement du mandat : ${fondement || 'non renseigné'}.`,
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Plan d'apurement/ })).toBeNull()
  })

  it('art. 29-1 : écran complet, inchangé', async () => {
    await fonderVillaMontaigne(ART_291)
    await rendre(<RedressementModule />)
    expect(screen.queryByText('Aucun redressement pour Villa Montaigne')).toBeNull()
    expect(document.querySelector('.kpi')).not.toBeNull()
  })
})

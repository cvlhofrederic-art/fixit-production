import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { creerModuleGenerique } from '@/components/administrateur-judiciaire/modules/ModuleGenerique'
import { DoleancesModule } from '@/components/administrateur-judiciaire/modules/extranet/DoleancesModule'
import { PlanningModule } from '@/components/administrateur-judiciaire/modules/gestion/PlanningModule'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Décision du 02/12/2026, page « Suites du 01/12 », #908 · 3 A : à 320 px, les pastilles de statut d'« Échéances
 * prioritaires » (tableau de bord) étaient coupées par le bord droit du panneau ; les corriger pour toutes les listes de
 * cette forme (lignes .list-row : vignette, texte, case, colonne de droite), sans rien changer là où rien n'est coupé.
 * Mesuré dans Chrome sur la démonstration : pastilles coupées de 320 à 349 px, aucune à partir de 350 px ; la date de
 * « Doléances » était coupée aussi à 320 px. Sous 360 px, la ligne passe à deux colonnes, comme « État des mandats » sur
 * téléphone (décision du 03/12/2026, #927 · c3 A) : la case vide disparaît, la colonne de droite (pastille, date, heure)
 * passe sous le texte, alignée sur lui ; les détails qui contiennent une pastille passent à la ligne au lieu de pousser
 * les suivantes hors du panneau. À partir de 360 px, rien ne change. « État des mandats » garde sa propre règle (sous
 * 769 px). Écrans : tableau de bord (« Échéances prioritaires »), « Doléances », « Planning » et les écrans génériques
 * (aucun déclaré aujourd'hui) ; le cockpit, qui a la même ligne, n'est plus atteignable (ancre redirigée).
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur.
 */

const SOUS_360 = [320, 359]
const A_PARTIR_DE_360 = [360, 375, 414, 768, 1024, 1440]

beforeAll(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  retirerFeuilles()
})

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <div id="aj-root" lang="fr">
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
        </ToastContext.Provider>
      </div>,
    )
  })
}

/** Lignes .list-row du panneau dont le titre vaut ce texte (toutes les lignes de la page sans titre). */
const lignes = (titre?: string): HTMLElement[] => {
  const racine = titre
    ? (Array.from(document.querySelectorAll('h3'))
        .find((entete) => entete.textContent === titre)
        ?.closest('.panel') as HTMLElement | undefined)
    : document.body
  expect(racine, `panneau « ${titre} » introuvable`).toBeDefined()
  const trouvees = Array.from((racine as HTMLElement).querySelectorAll<HTMLElement>('.list-row'))
  expect(trouvees.length).toBeGreaterThan(0)
  return trouvees
}

/**
 * Disposition d'une ligne : colonnes de la grille, puis, pour chaque élément après le texte, affichage, colonne et
 * alignement (affichage seul pour un élément masqué) ; passage à la ligne des détails. jsdom ne déplie pas le raccourci
 * grid-column et laisse vides les propriétés que rien ne déclare : « auto » et « nowrap » (valeurs initiales) à défaut.
 */
const disposition = (ligne: HTMLElement) => {
  const style = (element: Element) => getComputedStyle(element)
  const details = ligne.querySelector('.info .meta')
  return {
    colonnes: style(ligne).gridTemplateColumns,
    apresLeTexte: (Array.from(ligne.children) as HTMLElement[]).slice(2).map((element) =>
      style(element).display === 'none'
        ? { affichage: 'none' }
        : {
            affichage: style(element).display,
            colonne: style(element).getPropertyValue('grid-column') || 'auto',
            alignement: style(element).justifySelf || 'auto',
          },
    ),
    details: details ? style(details).flexWrap || 'nowrap' : null,
  }
}

describe('« Échéances prioritaires » (tableau de bord) : pastille sous le texte sous 360 px (#908 · 3 A)', () => {
  for (const largeur of SOUS_360)
    it(`à ${largeur} px : deux colonnes, case vide masquée, pastille sous le texte, alignée sur lui`, async () => {
      feuillesALargeur(largeur)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('Échéances prioritaires')) {
        expect(ligne.children).toHaveLength(4)
        expect(ligne.children[3].classList.contains('pill')).toBe(true)
        expect(disposition(ligne)).toEqual({
          colonnes: 'auto 1fr',
          apresLeTexte: [
            { affichage: 'none' },
            { affichage: 'inline-flex', colonne: '2', alignement: 'start' },
          ],
          details: 'nowrap',
        })
      }
    })

  for (const largeur of A_PARTIR_DE_360)
    it(`à ${largeur} px : rien ne change (quatre colonnes, pastille à droite)`, async () => {
      feuillesALargeur(largeur)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('Échéances prioritaires'))
        expect(disposition(ligne)).toEqual({
          colonnes: 'auto 1fr auto auto',
          apresLeTexte: [
            { affichage: 'block', colonne: 'auto', alignement: 'auto' },
            { affichage: 'inline-flex', colonne: 'auto', alignement: 'auto' },
          ],
          details: 'nowrap',
        })
    })

  it('à 320 px, « État des mandats » garde sa propre règle (#927 · c3 A) : ses pastilles ne sont pas réalignées', async () => {
    feuillesALargeur(320)
    await rendre(<TableauDeBordModule />)
    for (const ligne of lignes('État des mandats'))
      expect(disposition(ligne)).toEqual({
        colonnes: 'auto 1fr',
        apresLeTexte: [
          { affichage: 'none' },
          { affichage: 'inline-flex', colonne: '2', alignement: 'auto' },
        ],
        details: 'nowrap',
      })
  })
})

describe('« Doléances » et « Planning » : date ou heure sous le texte, détails à la ligne sous 360 px (#908 · 3 A)', () => {
  const ECRANS = [
    ['Doléances', <DoleancesModule key="doleances" />],
    ['Planning', <PlanningModule key="planning" />],
  ] as const

  for (const [nom, ecran] of ECRANS) {
    for (const largeur of SOUS_360)
      it(`${nom}, à ${largeur} px : deux colonnes, la colonne de droite sous le texte, détails à la ligne`, async () => {
        feuillesALargeur(largeur)
        await rendre(ecran)
        for (const ligne of lignes()) {
          expect(ligne.children).toHaveLength(3)
          expect(ligne.querySelector('.info .meta .pill')).not.toBeNull()
          expect(disposition(ligne)).toEqual({
            colonnes: 'auto 1fr',
            apresLeTexte: [{ affichage: 'block', colonne: '2', alignement: 'start' }],
            details: 'wrap',
          })
        }
      })

    for (const largeur of A_PARTIR_DE_360)
      it(`${nom}, à ${largeur} px : rien ne change`, async () => {
        feuillesALargeur(largeur)
        await rendre(ecran)
        for (const ligne of lignes())
          expect(disposition(ligne)).toEqual({
            colonnes: 'auto 1fr auto auto',
            apresLeTexte: [{ affichage: 'block', colonne: 'auto', alignement: 'auto' }],
            details: 'nowrap',
          })
      })
  }
})

describe('écrans génériques (liste à pastille, aucun déclaré aujourd’hui) : même ligne, même correction', () => {
  const Ecran = creerModuleGenerique({
    panels: [
      {
        kind: 'list',
        title: 'Contrats',
        items: [{ thumb: 'CA', title: 'Contrat ascenseur', meta: 'Échéance 2027', pill: 'À renouveler', pillKind: 'amber' }],
      },
    ],
  })

  it('à 320 px : pastille sous le texte', async () => {
    feuillesALargeur(320)
    await rendre(<Ecran />)
    const [ligne] = lignes('Contrats')
    expect(disposition(ligne)).toEqual({
      colonnes: 'auto 1fr',
      apresLeTexte: [
        { affichage: 'none' },
        { affichage: 'inline-flex', colonne: '2', alignement: 'start' },
      ],
      details: 'nowrap',
    })
  })

  it('à 360 px : rien ne change', async () => {
    feuillesALargeur(360)
    await rendre(<Ecran />)
    const [ligne] = lignes('Contrats')
    expect(disposition(ligne).colonnes).toBe('auto 1fr auto auto')
    expect(disposition(ligne).apresLeTexte[1]).toEqual({ affichage: 'inline-flex', colonne: 'auto', alignement: 'auto' })
  })
})

import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Décision du 03/12/2026, point #927 · c3 A : au tableau de bord, sur téléphone, les pastilles du panneau « État des
 * mandats » (statut, puis « Fin de mission proche », « Prorogation demandée », « Notification en cours ») passent sous le
 * texte de la ligne, en entier. Avant, la ligne gardait ses quatre colonnes (vignette, texte, case vide, pastilles) à
 * toutes les largeurs : à 375 px, le bord droit des pastilles était coupé (jusqu'à 23 px au-delà de la ligne, mesuré dans
 * Chrome) et « Fin de mission proche » prenait trois lignes.
 * Téléphone = sous 769 px, comme la grille du panneau (aj-correctifs.css, vfx-grille-echeances-mandats). La correction se
 * limite à ce panneau : la classe list-row sert à d'autres écrans, dont « Échéances prioritaires » juste à côté.
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur ; la mise
 * en page a été mesurée dans Chrome (captures de la page de validation du 03/12/2026, option A).
 */

beforeAll(async () => {
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
})

afterEach(() => {
  cleanup()
  retirerFeuilles()
})

async function rendreTableauDeBord(): Promise<void> {
  await act(async () => {
    render(
      <div id="aj-root" lang="fr">
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <RoleCabinetContext.Provider value="Direction">
            <TableauDeBordModule />
          </RoleCabinetContext.Provider>
        </ToastContext.Provider>
      </div>,
    )
  })
}

/** Lignes du panneau dont le titre vaut ce texte. */
const lignesDuPanneau = (titre: string): HTMLElement[] => {
  const entete = screen.getAllByRole('heading', { level: 3 }).find((element) => element.textContent === titre)
  expect(entete, `panneau « ${titre} » introuvable`).toBeDefined()
  const panneau = (entete as HTMLElement).closest('.panel') as HTMLElement
  return Array.from(panneau.querySelectorAll<HTMLElement>('.list-row'))
}

/**
 * Disposition d'une ligne : colonnes de la grille, case vide, place et alignement du bloc des pastilles. jsdom ne déplie
 * pas le raccourci grid-column : sa valeur est lue telle quelle (« auto » quand rien ne la donne).
 */
const disposition = (ligne: HTMLElement) => {
  const [, , caseVide, pastilles] = Array.from(ligne.children) as HTMLElement[]
  return {
    colonnes: getComputedStyle(ligne).gridTemplateColumns,
    caseVide: getComputedStyle(caseVide).display,
    colonnePastilles: getComputedStyle(pastilles).getPropertyValue('grid-column') || 'auto',
    alignementPastilles: getComputedStyle(pastilles).justifyContent,
  }
}

const QUATRE_COLONNES = { colonnes: 'auto 1fr auto auto', caseVide: 'block', colonnePastilles: 'auto', alignementPastilles: 'flex-end' }

describe('tableau de bord, « État des mandats » : sur téléphone, les pastilles passent sous le texte (#927 · c3 A)', () => {
  for (const largeur of [320, 375, 768])
    it(`à ${largeur} px : deux colonnes, la case vide disparaît, les pastilles vont sous le texte, alignées à gauche`, async () => {
      feuillesALargeur(largeur)
      await rendreTableauDeBord()
      const lignes = lignesDuPanneau('État des mandats')
      expect(lignes).toHaveLength(4)
      for (const ligne of lignes) {
        expect(ligne.children).toHaveLength(4)
        expect(ligne.children[3].querySelector('.pill')).not.toBeNull()
        expect(disposition(ligne)).toEqual({
          colonnes: 'auto 1fr',
          caseVide: 'none',
          colonnePastilles: '2',
          alignementPastilles: 'flex-start',
        })
      }
    })

  for (const largeur of [769, 1024, 1440])
    it(`à ${largeur} px : rien ne change (quatre colonnes, pastilles à droite)`, async () => {
      feuillesALargeur(largeur)
      await rendreTableauDeBord()
      for (const ligne of lignesDuPanneau('État des mandats')) expect(disposition(ligne)).toEqual(QUATRE_COLONNES)
    })

  it('à 375 px, « Échéances prioritaires » (même classe list-row) ne change pas', async () => {
    feuillesALargeur(375)
    await rendreTableauDeBord()
    const lignes = lignesDuPanneau('Échéances prioritaires')
    expect(lignes.length).toBeGreaterThan(0)
    for (const ligne of lignes) expect(getComputedStyle(ligne).gridTemplateColumns).toBe('auto 1fr auto auto')
  })
})

import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Restes du point ct-09 de la page de validation de la PR 834 (« Défauts vus au passage », accord du 26/11/2026 : les
 * reprendre dans des PR à part, soumises de la même façon) :
 * - sur ordinateur, la barre du haut collante glisse sous le bandeau du mode au défilement : elle se colle au bas du
 *   bandeau, comme la barre latérale (aj.css : `top: var(--vfx-banner-h)`) ;
 * - sur téléphone, l'écran « Dossier du juge » : le troisième bouton de l'en-tête est coupé au bord droit à 360 px, la
 *   zone d'actions ne passait pas à la ligne.
 *
 * Feuilles chargées « à une largeur donnée » (regles-a-largeur.ts) : jsdom ne calcule pas la mise en page, ces tests
 * vérifient les déclarations qui s'appliquent à chaque largeur ; la mise en page est mesurée dans Chrome (captures de la PR).
 */

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
})

/** Valeur de la dernière déclaration d'une propriété pour ce sélecteur exact (cascade à spécificité égale). */
function derniereDeclaration(selecteur: string, propriete: string): string {
  let valeur = ''
  for (const feuille of Array.from(document.styleSheets))
    for (const regle of Array.from(feuille.cssRules))
      if (regle instanceof CSSStyleRule && regle.selectorText.split(',').some((s) => s.trim() === selecteur)) {
        const v = regle.style.getPropertyValue(propriete)
        if (v) valeur = v
      }
  return valeur
}

const CORRECTIFS_ABSENTS = ['aj.css', 'aj-selecteur-copro.css']

describe('barre du haut collante sous le bandeau du mode (ordinateur)', () => {
  it('constat : sans le correctif, la barre se colle à top: 0, sous le bandeau de 36 px', () => {
    feuillesALargeur(1440, CORRECTIFS_ABSENTS)
    expect(derniereDeclaration('#aj-root .topbar', 'position')).toBe('sticky')
    expect(derniereDeclaration('#aj-root .topbar', 'top')).toBe('0px')
    expect(derniereDeclaration('#aj-root .vfx-demo-banner', 'height')).toBe('var(--vfx-banner-h)')
  })

  for (const largeur of [1025, 1440, 1920])
    it(`${largeur} px : la barre se colle au bas du bandeau (même hauteur que la barre latérale)`, () => {
      feuillesALargeur(largeur)
      expect(derniereDeclaration('#aj-root .topbar', 'top')).toBe('var(--vfx-banner-h)')
      expect(derniereDeclaration('#aj-root aside.sidebar', 'top')).toBe('var(--vfx-banner-h)')
    })

  for (const largeur of [360, 768, 1024])
    it(`${largeur} px : rien ne change (la barre n'est collante qu'au-dessus de 1024 px, main coupe le défilement)`, () => {
      feuillesALargeur(largeur)
      expect(derniereDeclaration('#aj-root .topbar', 'top')).toBe('0px')
    })
})

describe('« Dossier du juge » : actions de l’en-tête sous 641 px', () => {
  it('constat : sans le correctif, la zone d’actions ne passe jamais à la ligne', () => {
    feuillesALargeur(360, CORRECTIFS_ABSENTS)
    expect(derniereDeclaration('#aj-root .page-head .actions', 'display')).toBe('flex')
    expect(derniereDeclaration('#aj-root .page-head .actions', 'flex-wrap')).toBe('')
  })

  for (const largeur of [320, 360, 375, 480, 640])
    it(`${largeur} px : la zone d’actions de l’en-tête marqué passe à la ligne, pas celle des autres écrans`, () => {
      feuillesALargeur(largeur)
      expect(derniereDeclaration('#aj-root .page-head.page-head-actions-a-la-ligne .actions', 'flex-wrap')).toBe('wrap')
      expect(derniereDeclaration('#aj-root .page-head .actions', 'flex-wrap')).toBe('')
    })

  for (const largeur of [641, 768, 1024, 1440])
    it(`${largeur} px : rien ne change`, () => {
      feuillesALargeur(largeur)
      expect(derniereDeclaration('#aj-root .page-head.page-head-actions-a-la-ligne .actions', 'flex-wrap')).toBe('')
      expect(derniereDeclaration('#aj-root .page-head .actions', 'flex-wrap')).toBe('')
    })
})

describe('PageHead : classe facultative', () => {
  it('sans classe : en-tête inchangé ; avec classe : ajoutée à « page-head »', () => {
    const { container, rerender } = render(<PageHead title="Titre" actions={<button>Action</button>} />)
    expect(container.firstElementChild?.className).toBe('page-head')
    rerender(<PageHead title="Titre" actions={<button>Action</button>} className="page-head-actions-a-la-ligne" />)
    expect(container.firstElementChild?.className).toBe('page-head page-head-actions-a-la-ligne')
  })
})

describe('« Dossier du juge » porte la classe', () => {
  it('l’en-tête de l’écran est marqué, et lui seul dans ce correctif', () => {
    const source = readFileSync('components/administrateur-judiciaire/modules/mandat/DossierJugeModule.tsx', 'utf8')
    expect(source).toContain('className="page-head-actions-a-la-ligne"')
  })
})

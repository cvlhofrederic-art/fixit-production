import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { STYLES, feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Zone de boutons des en-têtes d'écran (PageHead) : point #917 · 2 de la page « Décisions du 30/11 », option A retenue
 * par le référent métier (décision du 02/12/2026) : « Sur tous les écrans du module, à toutes les largeurs ». La règle
 * posée d'abord sur le seul écran « Dossier du juge » sous 641 px (#917) vaut pour la zone de boutons de tous les
 * en-têtes d'écran, sans limite de largeur : les boutons qui ne tiennent pas passent à la ligne au lieu d'être coupés ou
 * de sortir de l'écran (la page ne défile pas de côté). Rien d'autre ne change : ordre, couleur et écart des boutons
 * restent ceux d'aj.css, un bouton écrasé retrouve sa taille.
 *
 * Feuilles chargées « à une largeur donnée » (regles-a-largeur.ts) : jsdom ne calcule pas la mise en page, ces tests
 * vérifient les déclarations qui s'appliquent à chaque largeur ; la mise en page est mesurée dans Chrome sur les écrans
 * de la démonstration (captures de la PR).
 */

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
})

/** En-tête d'écran rendu dans #aj-root, sans classe propre à un écran ; renvoie sa zone de boutons. */
function zoneDeBoutons(): HTMLElement {
  const racine = document.createElement('div')
  racine.id = 'aj-root'
  document.body.appendChild(racine)
  const { container } = render(
    <PageHead
      eyebrow="Copropriété"
      title="Écran d’essai"
      actions={
        <>
          <button className="btn">Premier</button>
          <button className="btn">Deuxième</button>
          <button className="btn gold">Troisième</button>
        </>
      }
    />,
    { container: racine },
  )
  return container.querySelector('.page-head .actions') as HTMLElement
}

/** Règles d'une feuille du module (blocs @media compris), lues par le navigateur de test. */
function reglesDe(nom: string): CSSRuleList {
  const feuille = document.createElement('style')
  feuille.textContent = readFileSync(join(STYLES, nom), 'utf8')
  document.head.appendChild(feuille)
  const regles = (feuille.sheet as CSSStyleSheet).cssRules
  feuille.remove()
  return regles
}

/** Règles de style de la feuille, avec le texte du bloc @media qui les contient (vide au premier niveau). */
function reglesDeStyle(regles: CSSRuleList, media = ''): { regle: CSSStyleRule; media: string }[] {
  return Array.from(regles).flatMap((regle) => {
    if (regle instanceof CSSStyleRule) return [{ regle, media }]
    if (regle instanceof CSSMediaRule) return reglesDeStyle(regle.cssRules, regle.media.mediaText)
    return []
  })
}

describe('zone de boutons des en-têtes d’écran (décision du 02/12/2026, #917 · 2)', () => {
  it('constat : sans les correctifs, la zone de boutons ne passe jamais à la ligne', () => {
    feuillesALargeur(360, ['aj.css', 'aj-selecteur-copro.css'])
    const zone = zoneDeBoutons()
    expect(getComputedStyle(zone).display).toBe('flex')
    expect(getComputedStyle(zone).flexWrap).toBe('nowrap')
  })

  // Téléphones, bornes citées au constat (coupés jusqu'à 762 px, puis de 1 025 à 1 036 px sur « Fiche 360 ·
  // copropriété », « Actes » écrasé à 768 px), tablettes, ordinateurs.
  for (const largeur of [320, 360, 375, 412, 640, 641, 762, 768, 769, 1024, 1025, 1036, 1440, 1500, 1920])
    it(`${largeur} px : la zone de boutons d’un en-tête d’écran sans classe particulière passe à la ligne`, () => {
      feuillesALargeur(largeur)
      const zone = zoneDeBoutons()
      expect(getComputedStyle(zone).display).toBe('flex')
      expect(getComputedStyle(zone).flexWrap).toBe('wrap')
    })

  it('une seule règle, hors de tout bloc @media, qui ne déclare que le passage à la ligne', () => {
    const touchees = reglesDeStyle(reglesDe('aj-correctifs.css')).filter(({ regle }) => regle.selectorText.includes('.page-head'))
    expect(touchees).toHaveLength(1)
    const [{ regle, media }] = touchees
    expect(media).toBe('')
    expect(regle.selectorText).toBe('#aj-root .page-head .actions')
    expect(Array.from(regle.style)).toEqual(['flex-wrap'])
    expect(regle.style.getPropertyValue('flex-wrap')).toBe('wrap')
    expect(regle.style.getPropertyPriority('flex-wrap')).toBe('')
  })

  for (const largeur of [360, 1440])
    it(`${largeur} px : écart, alignement et sens de la zone inchangés (ceux d’aj.css)`, () => {
      feuillesALargeur(largeur, ['aj.css', 'aj-selecteur-copro.css'])
      const sans = getComputedStyle(zoneDeBoutons())
      const avant = { gap: sans.gap, flexDirection: sans.flexDirection, justifyContent: sans.justifyContent, alignItems: sans.alignItems }
      expect(avant.gap).toBe('8px')
      cleanup()
      retirerFeuilles()
      document.body.innerHTML = ''
      feuillesALargeur(largeur)
      const avec = getComputedStyle(zoneDeBoutons())
      expect({ gap: avec.gap, flexDirection: avec.flexDirection, justifyContent: avec.justifyContent, alignItems: avec.alignItems }).toEqual(avant)
    })

  it('« Dossier du juge » suit la règle commune : sa classe propre n’est plus posée ni lue', () => {
    const source = readFileSync('components/administrateur-judiciaire/modules/mandat/DossierJugeModule.tsx', 'utf8')
    expect(source).not.toContain('page-head-actions-a-la-ligne')
    const selecteurs = reglesDeStyle(reglesDe('aj-correctifs.css')).map(({ regle }) => regle.selectorText)
    expect(selecteurs.some((s) => s.includes('page-head-actions-a-la-ligne'))).toBe(false)
  })
})

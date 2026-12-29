import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Modal, ModalBody, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { STYLES, feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Croix de fermeture des fenêtres du module (réponses du référent métier du 07/12/2026, #956 · c2, option A) : sur
 * téléphone, quand le titre de la fenêtre est long, il serrait la croix. Elle restait visible mais rétrécissait (21 px de
 * large à 320 px, 24 px à 375 px, 25 px à 414 px pour « État de frais & honoraires » ; 23, 26 et 28 px pour « Assistant de
 * mandat — auto-planification » ; 32 px dès 768 px ; mesuré dans Chrome le 07/12/2026). Cause : dans l'en-tête de fenêtre
 * (.modal-head, en flex), la croix (.modal-close, 32 × 32 px dans aj.css) gardait le rétrécissement par défaut
 * (flex-shrink: 1). Option A, simulée dans Chrome et montrée au référent métier (capture 956-5) : la croix ne rétrécit
 * plus (flex-shrink: 0) et garde 32 px dans toutes les fenêtres ; le titre passe à la ligne un peu plus tôt (dans les
 * deux fenêtres essayées, il ne prend aucune ligne de plus).
 *
 * Feuilles chargées « à une largeur donnée » (regles-a-largeur.ts) : jsdom ne calcule pas la mise en page, ces tests
 * vérifient les déclarations qui s'appliquent à chaque largeur ; la largeur réelle de la croix se mesure dans Chrome
 * (captures de la PR).
 */

const MODULE = join(STYLES, '..')

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
})

/** Fenêtre du module au titre long (Modal + ModalHeader, rendue dans #aj-root) ; renvoie son en-tête, son titre et sa croix. */
function fenetreAuTitreLong(): { entete: HTMLElement; titre: HTMLElement; croix: HTMLButtonElement } {
  const racine = document.createElement('div')
  racine.id = 'aj-root'
  document.body.appendChild(racine)
  render(
    <Modal open onClose={() => {}} labelledBy="croix-t">
      <ModalHeader id="croix-t" icon="doc" title="État de frais & honoraires — Résidence Le Méridien" onClose={() => {}} />
      <ModalBody>Texte de la fenêtre.</ModalBody>
    </Modal>,
    { container: racine },
  )
  const entete = document.querySelector('#aj-root .modal .modal-head') as HTMLElement
  return {
    entete,
    titre: entete.querySelector('.modal-title') as HTMLElement,
    croix: entete.querySelector('.modal-close') as HTMLButtonElement,
  }
}

/** Règles de style d'une feuille du module (blocs @media compris, avec le texte du bloc qui les contient). */
function reglesDeStyle(nom: string): { regle: CSSStyleRule; media: string }[] {
  const feuille = document.createElement('style')
  feuille.textContent = readFileSync(join(STYLES, nom), 'utf8')
  document.head.appendChild(feuille)
  const deplier = (regles: CSSRuleList, media = ''): { regle: CSSStyleRule; media: string }[] =>
    Array.from(regles).flatMap((regle) => {
      if (regle instanceof CSSStyleRule) return [{ regle, media }]
      if (regle instanceof CSSMediaRule) return deplier(regle.cssRules, regle.media.mediaText)
      return []
    })
  const resultat = deplier((feuille.sheet as CSSStyleSheet).cssRules)
  feuille.remove()
  return resultat
}

/** Fichiers .ts et .tsx du dossier, sous-dossiers compris. */
function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return sources(chemin)
    return /\.tsx?$/.test(nom) ? [chemin] : []
  })
}

describe('croix de fermeture des fenêtres (réponses du référent métier du 07/12/2026, #956 · c2, option A)', () => {
  it('constat : sans les correctifs, la croix de 32 × 32 px peut rétrécir dans l’en-tête en flex', () => {
    feuillesALargeur(375, ['aj.css', 'aj-selecteur-copro.css'])
    const { entete, croix } = fenetreAuTitreLong()
    expect(getComputedStyle(entete).display).toBe('flex')
    expect(getComputedStyle(croix).width).toBe('32px')
    expect(getComputedStyle(croix).height).toBe('32px')
    expect(getComputedStyle(croix).flexShrink).toBe('1')
  })

  // Téléphones mesurés (320, 375, 414 px) et bornes des règles de téléphone (480, 768 px), tablettes, ordinateurs.
  for (const largeur of [320, 360, 375, 414, 480, 481, 540, 768, 769, 1024, 1440])
    it(`${largeur} px : la croix ne rétrécit plus et garde 32 × 32 px`, () => {
      feuillesALargeur(largeur)
      const { croix } = fenetreAuTitreLong()
      expect(getComputedStyle(croix).flexShrink).toBe('0')
      expect(getComputedStyle(croix).width).toBe('32px')
      expect(getComputedStyle(croix).height).toBe('32px')
    })

  it('une seule règle, hors de tout bloc @media, qui ne déclare que flex-shrink: 0 (la simulation montrée)', () => {
    const touchees = reglesDeStyle('aj-correctifs.css').filter(({ regle }) => regle.selectorText.includes('.modal-close'))
    expect(touchees).toHaveLength(1)
    const [{ regle, media }] = touchees
    expect(media).toBe('')
    expect(regle.selectorText).toBe('#aj-root .modal-close')
    expect(Array.from(regle.style)).toEqual(['flex-shrink'])
    expect(regle.style.getPropertyValue('flex-shrink')).toBe('0')
    expect(regle.style.getPropertyPriority('flex-shrink')).toBe('')
  })

  for (const largeur of [320, 375, 414, 1440])
    it(`${largeur} px : en-tête, titre et reste de la croix inchangés (ceux d’aj.css)`, () => {
      const releve = () => {
        const { entete, titre, croix } = fenetreAuTitreLong()
        const e = getComputedStyle(entete)
        const t = getComputedStyle(titre)
        const c = getComputedStyle(croix)
        return {
          entete: [e.display, e.justifyContent, e.alignItems, e.padding, e.gap],
          titre: [t.display, t.fontSize, t.lineHeight, t.flexShrink, t.minWidth, t.gap],
          croix: [c.width, c.height, c.display, c.borderRadius, c.color, c.padding],
        }
      }
      feuillesALargeur(largeur, ['aj.css', 'aj-selecteur-copro.css'])
      const avant = releve()
      cleanup()
      retirerFeuilles()
      document.body.innerHTML = ''
      feuillesALargeur(largeur)
      expect(releve()).toEqual(avant)
    })

  it('toutes les fenêtres du module : la seule croix .modal-close est celle de ModalHeader (ui/Modal.tsx)', () => {
    const avecCroix = sources(MODULE)
      .filter((chemin) => readFileSync(chemin, 'utf8').includes('modal-close'))
      .map((chemin) => relative(MODULE, chemin).split(sep).join('/'))
    expect(avecCroix).toEqual(['ui/Modal.tsx'])
  })
})

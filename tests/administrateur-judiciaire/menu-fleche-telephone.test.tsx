import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { monterShellJudiciaire as monterShell, preparerShellJudiciaire } from '../helpers/shell-judiciaire'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Flèche des titres de groupe du menu latéral sur téléphone et tablette (décision du 07/12/2026 du référent métier,
 * #955 · c2, réponse A). Constat : jusqu'à 1 024 px (mise en page tiroir de aj.css), le titre d'un groupe passe « en bloc » ;
 * sa flèche reste « en ligne », collée au libellé, et une flèche en ligne ne tourne pas : ▼ même replié. Sur ordinateur,
 * le titre est en flex : la flèche est au bout de la ligne et tourne (vers la droite replié, vers le bas déplié). Le
 * correctif (aj-correctifs.css) donne au titre la même mise en page jusqu'à 1 024 px ; rien ne change au-dessus.
 *
 * Le vrai Shell est monté sur l'écran « Banque & recouvrement » (#tresorerie), feuilles chargées « à une largeur donnée »
 * (regles-a-largeur.ts). jsdom ne calcule pas la mise en page ni la rotation : ces tests vérifient les déclarations qui
 * s'appliquent au titre et à sa flèche, et si un navigateur appliquerait la rotation (rotationAppliquee) ; l'aspect se
 * vérifie dans un navigateur (captures de la PR).
 */

vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return <div data-testid="ecran-registre" />
    },
}))

preparerShellJudiciaire()

afterEach(() => {
  retirerFeuilles()
})

const CLE_GROUPES_REPLIES = 'vitfix.aj.collapsed'
const SANS_CORRECTIF = ['aj.css', 'aj-selecteur-copro.css']
const LARGEURS_TIROIR = [320, 375, 414, 768, 1024]
const LARGEURS_ORDINATEUR = [1025, 1440]

/** Sélecteurs d'une liste, coupés aux virgules de premier niveau (pas à celles de :is(), :not() ou d'un attribut). */
function selecteursDeLaListe(liste: string): string[] {
  const selecteurs: string[] = []
  let profondeur = 0
  let debut = 0
  for (let i = 0; i < liste.length; i++) {
    const caractere = liste[i]
    if (caractere === '(' || caractere === '[') profondeur++
    else if (caractere === ')' || caractere === ']') profondeur--
    else if (caractere === ',' && profondeur === 0) {
      selecteurs.push(liste.slice(debut, i).trim())
      debut = i + 1
    }
  }
  selecteurs.push(liste.slice(debut).trim())
  return selecteurs
}

/**
 * Feuilles à cette largeur (feuillesALargeur), chaque liste de sélecteurs dégroupée en une règle par sélecteur, dans le
 * même ordre. jsdom donne à une liste la spécificité la plus forte de la liste ; un navigateur prend celle du sélecteur
 * qui correspond. Or la règle de aj.css qui met le titre en bloc est une liste (« … .nav-group h6, …, … .user-chip .who »)
 * dont le sélecteur le plus fort n'est pas celui du titre : sans dégroupement, jsdom la ferait gagner à tort sur une
 * règle de même spécificité qu'un navigateur, lui, ferait passer. Dégroupées, les règles ont chacune la spécificité de
 * leur sélecteur : la cascade de jsdom est celle d'un navigateur (même ordre, mêmes spécificités).
 */
function feuillesDegroupees(largeur: number, noms?: readonly string[]): void {
  feuillesALargeur(largeur, noms)
  for (const element of Array.from(document.head.querySelectorAll('style'))) {
    const regles = Array.from((element.sheet as CSSStyleSheet).cssRules)
    element.textContent = regles
      .map((regle) => {
        if (!(regle instanceof CSSStyleRule)) return regle.cssText
        const bloc = regle.cssText.slice(regle.cssText.indexOf('{'))
        return selecteursDeLaListe(regle.selectorText)
          .map((selecteur) => `${selecteur} ${bloc}`)
          .join('\n')
      })
      .join('\n')
  }
}

const menu = () => document.querySelector('aside.sidebar') as HTMLElement
/** Titres de groupe du menu, dans l'ordre. Sur téléphone, le menu fermé est masqué : ils se cherchent dans le document. */
const titresDeGroupe = () => Array.from(menu().querySelectorAll<HTMLElement>('.nav-group > h6'))
function titreDeGroupe(nom: string): HTMLElement {
  const titre = titresDeGroupe().find((el) => el.firstElementChild?.textContent === nom)
  expect(titre, `titre du groupe « ${nom} »`).toBeDefined()
  return titre as HTMLElement
}
const flecheDe = (titre: HTMLElement) => titre.querySelector('.caret') as HTMLElement

/** Monte le Shell avec « Agents IA » replié ; les autres groupes sont dépliés. */
async function monterAvecAgentsReplies(): Promise<void> {
  localStorage.setItem(CLE_GROUPES_REPLIES, JSON.stringify({ 'Agents IA': true }))
  await monterShell()
  expect(titreDeGroupe('Agents IA')).toHaveAttribute('aria-expanded', 'false')
  expect(titreDeGroupe('Mandat judiciaire')).toHaveAttribute('aria-expanded', 'true')
}

/**
 * Titre en flex, flèche au bout de la ligne : la flèche est le dernier élément du titre, poussée à droite
 * (space-between), centrée en hauteur. Élément flexible, elle est mise « en bloc » par le navigateur : sa rotation
 * s'applique.
 */
function titreCommeSurOrdinateur(titre: HTMLElement): void {
  const style = getComputedStyle(titre)
  expect(style.display).toBe('flex')
  expect(style.justifyContent).toBe('space-between')
  expect(style.alignItems).toBe('center')
  expect(titre.lastElementChild).toBe(flecheDe(titre))
}

const ROTATION_REPLIE = /^rotate\(-90deg\)$/
const ROTATION_DEPLIE = /^rotate\(0(deg)?\)$/

/**
 * Rotation qu'un navigateur applique à la flèche. Une boîte en ligne (non remplacée) ne se transforme pas : la flèche,
 * un span sans display déclaré, ne tourne que mise en bloc, ce que fait un titre en flex ou en grille pour ses enfants.
 * jsdom calcule transform dans tous les cas, même pour une flèche en ligne : « none » quand un navigateur ne l'appliquerait
 * pas.
 */
function rotationAppliquee(fleche: HTMLElement): string {
  const miseEnBlocParLeTitre = /^(inline-)?(flex|grid)$/.test(getComputedStyle(fleche.parentElement as HTMLElement).display)
  const enLigne = getComputedStyle(fleche).display === 'inline'
  return enLigne && !miseEnBlocParLeTitre ? 'none' : getComputedStyle(fleche).transform
}

describe('menu latéral, flèche des titres de groupe sur téléphone et tablette (#955 · c2)', () => {
  it('sans le correctif, à 375 px : le titre est en bloc, sa flèche reste en ligne et ne tourne pas (constat du 07/12/2026)', async () => {
    feuillesDegroupees(375, SANS_CORRECTIF)
    await monterAvecAgentsReplies()
    for (const titre of titresDeGroupe()) expect(getComputedStyle(titre).display).toBe('block')
    const flecheReplie = flecheDe(titreDeGroupe('Agents IA'))
    // La rotation est déclarée (aj.css, sans condition de largeur), mais une flèche en ligne ne tourne pas : ▼ même replié.
    expect(getComputedStyle(flecheReplie).transform).toMatch(ROTATION_REPLIE)
    expect(rotationAppliquee(flecheReplie)).toBe('none')
  })

  for (const largeur of LARGEURS_TIROIR)
    it(`à ${largeur} px : la flèche est à droite du titre ; vers la droite replié, vers le bas déplié`, async () => {
      feuillesDegroupees(largeur)
      await monterAvecAgentsReplies()
      expect(titresDeGroupe().length).toBeGreaterThan(1)
      expect(rotationAppliquee(flecheDe(titreDeGroupe('Agents IA')))).toMatch(ROTATION_REPLIE)
      expect(rotationAppliquee(flecheDe(titreDeGroupe('Mandat judiciaire')))).toMatch(ROTATION_DEPLIE)
      for (const titre of titresDeGroupe()) titreCommeSurOrdinateur(titre)
    })

  for (const largeur of LARGEURS_ORDINATEUR)
    it(`à ${largeur} px (ordinateur) : rien ne change, avec ou sans le correctif`, async () => {
      for (const noms of [SANS_CORRECTIF, undefined]) {
        feuillesDegroupees(largeur, noms)
        await monterAvecAgentsReplies()
        for (const titre of titresDeGroupe()) titreCommeSurOrdinateur(titre)
        expect(rotationAppliquee(flecheDe(titreDeGroupe('Agents IA')))).toMatch(ROTATION_REPLIE)
        expect(rotationAppliquee(flecheDe(titreDeGroupe('Mandat judiciaire')))).toMatch(ROTATION_DEPLIE)
        retirerFeuilles()
        cleanup()
      }
    })
})

import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, fireEvent, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROUTE_SOUS_TITRE, SECTIONS_NAVIGATION } from '@/components/administrateur-judiciaire/shell/nav-config'
import { SELECTEUR_FOCUSABLES } from '@/components/administrateur-judiciaire/ui/clavier'
import { monterShellJudiciaire as monterShell, preparerShellJudiciaire } from '../helpers/shell-judiciaire'
import { STYLES, feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Groupe replié du menu latéral : il ne montre plus que son titre (ni sous-titres, ni étoiles « favoris », ni entrées),
 * et Tab ne passe plus par ses étoiles. Décision du 02/12/2026 du référent métier (#859 · 3, réponse A). Le groupe déplié,
 * les favoris et l'ordre des groupes ne changent pas. Le titre d'un groupe replié qui contient la page ouverte porte une
 * pastille dorée, annoncée aux lecteurs d'écran (décision du 07/12/2026 du référent métier, #955 · c1, réponse C).
 * Le Shell est monté sur l'écran « Banque & recouvrement » (#tresorerie, groupe « Comptabilité & finances »).
 */

vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return <div data-testid="ecran-registre" />
    },
}))

preparerShellJudiciaire()

const CLE_GROUPES_REPLIES = 'vitfix.aj.collapsed'
const SOUS_TITRES_CONFORMITE = ['Obligations', 'Assurances & énergie', 'AG & gouvernance', 'Données & sécurité']

const menu = () => document.querySelector('aside.sidebar') as HTMLElement
/** Titres de groupe (h6, rôle bouton) dans l'ordre du menu. */
const titresDeGroupe = () => within(menu()).getAllByRole('button').filter((el) => el.tagName === 'H6')
/** Titre du groupe nommé `nom` (son libellé, sans le chevron). */
function titreDeGroupe(nom: string): HTMLElement {
  const titre = titresDeGroupe().find((el) => within(el).queryByText(nom, { exact: true }) !== null)
  expect(titre, `titre du groupe « ${nom} »`).toBeDefined()
  return titre as HTMLElement
}
/** Bloc du groupe : le titre et ce qui le suit. */
const groupeDe = (titre: HTMLElement) => titre.parentElement as HTMLElement
/** Libellés des entrées d'une section de la configuration (sous-titres exclus). */
const libellesEntrees = (nomSection: string) =>
  (SECTIONS_NAVIGATION.find((section) => section.title === nomSection)?.items ?? [])
    .filter((entree) => entree[0] !== ROUTE_SOUS_TITRE)
    .map((entree) => entree[1])
/** Ordre de tabulation du menu : éléments qui reçoivent le focus au clavier, dans l'ordre du document. */
const ordreTabulation = () => Array.from(menu().querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLES))

describe('menu latéral : un groupe replié ne montre que son titre', () => {
  it('« Conformité légale » repliée : ses quatre sous-titres et ses étoiles disparaissent, son titre reste', async () => {
    await monterShell()
    const titre = titreDeGroupe('Conformité légale')
    const groupe = groupeDe(titre)
    for (const sousTitre of SOUS_TITRES_CONFORMITE) expect(within(groupe).getByText(sousTitre, { exact: true })).toBeInTheDocument()

    fireEvent.click(titre)

    expect(titre).toHaveAttribute('aria-expanded', 'false')
    expect(groupe).toHaveClass('collapsed')
    for (const sousTitre of SOUS_TITRES_CONFORMITE) expect(within(groupe).queryByText(sousTitre, { exact: true })).toBeNull()
    for (const libelle of libellesEntrees('Conformité légale'))
      expect(within(menu()).queryByRole('button', { name: `Ajouter ${libelle} aux favoris` })).toBeNull()
    expect(Array.from(groupe.children)).toEqual([titre])
  })

  it('« Comptabilité & finances » repliée avec la page ouverte : l’étoile de « Banque & recouvrement » disparaît aussi', async () => {
    await monterShell()
    const titre = titreDeGroupe('Comptabilité & finances')
    const groupe = groupeDe(titre)
    expect(within(groupe).getByRole('button', { name: 'Ajouter Banque & recouvrement aux favoris' })).toBeInTheDocument()

    fireEvent.click(titre)

    expect(within(menu()).queryByRole('button', { name: 'Ajouter Banque & recouvrement aux favoris' })).toBeNull()
    expect(within(groupe).queryByText('Banque & recouvrement')).toBeNull()
    expect(Array.from(groupe.children)).toEqual([titre])
  })

  it('groupe replié mémorisé au chargement : seul son titre est affiché', async () => {
    localStorage.setItem(CLE_GROUPES_REPLIES, JSON.stringify({ 'Conformité légale': true }))
    await monterShell()
    const titre = titreDeGroupe('Conformité légale')
    expect(titre).toHaveAttribute('aria-expanded', 'false')
    expect(Array.from(groupeDe(titre).children)).toEqual([titre])
  })
})

describe('menu latéral : Tab ne passe plus par les étoiles d’un groupe replié', () => {
  it('« Agents IA » replié : après son titre, Tab va au titre du groupe suivant, sans les cinq étoiles cachées', async () => {
    await monterShell()
    const agents = libellesEntrees('Agents IA')
    expect(agents).toHaveLength(5)
    const titre = titreDeGroupe('Agents IA')

    fireEvent.click(titre)

    const ordre = ordreTabulation()
    expect(ordre[ordre.indexOf(titre) + 1]).toBe(titreDeGroupe('Mandat judiciaire'))
    for (const libelle of agents) expect(within(menu()).queryByRole('button', { name: `Ajouter ${libelle} aux favoris` })).toBeNull()
  })

  it('tous les groupes repliés : Tab passe d’un titre de groupe au suivant', async () => {
    await monterShell()
    for (const titre of titresDeGroupe()) fireEvent.click(titre)
    const titres = titresDeGroupe()
    const ordreDesGroupes = ordreTabulation().filter((el) => menu().querySelector('.side-foot')?.contains(el) !== true)
    expect(ordreDesGroupes.slice(ordreDesGroupes.indexOf(titres[0]))).toEqual(titres)
  })
})

/**
 * Page ouverte dans un groupe replié : une pastille dorée à côté du titre du groupe, annoncée aussi aux lecteurs d'écran
 * (décision du 07/12/2026 du référent métier, #955 · c1, réponse C). Le groupe reste replié, réduit à son titre. Les
 * groupes « Favoris » et « Récents » n'avaient déjà que leur titre une fois repliés : ils ne changent pas.
 */
const TEXTE_PAGE_OUVERTE = 'contient la page ouverte'
const pastilleDe = (titre: HTMLElement) => titre.querySelector<HTMLElement>('.nav-pastille-page')

describe('menu latéral : la page ouverte est signalée sur le titre de son groupe replié', () => {
  it('« Comptabilité & finances » replié avec « Banque & recouvrement » ouverte : pastille sur le titre, texte pour les lecteurs d’écran', async () => {
    await monterShell()
    const titre = titreDeGroupe('Comptabilité & finances')
    expect(pastilleDe(titre)).toBeNull()
    expect(within(titre).queryByText(TEXTE_PAGE_OUVERTE, { exact: false })).toBeNull()

    fireEvent.click(titre)

    const pastille = pastilleDe(titre) as HTMLElement
    expect(pastille).not.toBeNull()
    expect(pastille).toHaveAttribute('aria-hidden', 'true')
    expect(within(titre).getByText(TEXTE_PAGE_OUVERTE, { exact: false })).toHaveClass('sr-only')
    expect(within(menu()).getByRole('button', { name: /^Comptabilité & finances, contient la page ouverte/ })).toBe(titre)
    // Juste après le libellé, sur la ligne du titre, la flèche en dernier ; le groupe reste réduit à son titre.
    const enfants = Array.from(titre.children)
    expect(enfants.indexOf(pastille)).toBe(1)
    expect(enfants.at(-1)).toHaveClass('caret')
    expect(Array.from(groupeDe(titre).children)).toEqual([titre])
  })

  it('déplier le groupe retire la pastille : la page est surlignée dans la liste', async () => {
    await monterShell()
    const titre = titreDeGroupe('Comptabilité & finances')
    fireEvent.click(titre)
    fireEvent.click(titre)

    expect(pastilleDe(titre)).toBeNull()
    expect(within(titre).queryByText(TEXTE_PAGE_OUVERTE, { exact: false })).toBeNull()
    expect(within(groupeDe(titre)).getByRole('button', { name: 'Banque & recouvrement' })).toHaveClass('active')
  })

  it('tous les groupes repliés : seul celui de la page ouverte a la pastille', async () => {
    await monterShell()
    for (const titre of titresDeGroupe()) fireEvent.click(titre)

    expect(titresDeGroupe().filter((titre) => pastilleDe(titre) !== null)).toEqual([titreDeGroupe('Comptabilité & finances')])
    expect(within(menu()).getAllByText(TEXTE_PAGE_OUVERTE, { exact: false })).toHaveLength(1)
  })

  it('groupe replié mémorisé au chargement : la pastille est là dès l’ouverture de l’écran', async () => {
    localStorage.setItem(CLE_GROUPES_REPLIES, JSON.stringify({ 'Comptabilité & finances': true }))
    await monterShell()
    expect(pastilleDe(titreDeGroupe('Comptabilité & finances'))).not.toBeNull()
  })

  it('autre page ouverte depuis « Favoris » : la pastille passe au titre du groupe de cette page', async () => {
    await monterShell()
    fireEvent.click(
      within(groupeDe(titreDeGroupe('Technique & travaux'))).getByRole('button', { name: 'Ajouter Sinistres aux favoris' }),
    )
    // Le groupe « Favoris » s'insère en tête du menu : les titres sont relus après son apparition.
    fireEvent.click(titreDeGroupe('Comptabilité & finances'))
    fireEvent.click(titreDeGroupe('Technique & travaux'))
    expect(pastilleDe(titreDeGroupe('Comptabilité & finances'))).not.toBeNull()
    expect(pastilleDe(titreDeGroupe('Technique & travaux'))).toBeNull()

    await act(async () => {
      fireEvent.click(within(groupeDe(titreDeGroupe('Favoris'))).getByRole('button', { name: /^Sinistres/ }))
    })

    expect(pastilleDe(titreDeGroupe('Comptabilité & finances'))).toBeNull()
    expect(pastilleDe(titreDeGroupe('Technique & travaux'))).not.toBeNull()
  })

  it('« Favoris » et « Récents » repliés avec la page ouverte : pas de pastille, comme avant', async () => {
    await monterShell()
    fireEvent.click(
      within(groupeDe(titreDeGroupe('Comptabilité & finances'))).getByRole('button', {
        name: 'Ajouter Banque & recouvrement aux favoris',
      }),
    )
    await act(async () => {
      fireEvent.click(within(groupeDe(titreDeGroupe('Favoris'))).getByRole('button', { name: 'Banque & recouvrement' }))
    })
    expect(within(groupeDe(titreDeGroupe('Récents'))).getByRole('button', { name: 'Banque & recouvrement' })).toBeInTheDocument()

    fireEvent.click(titreDeGroupe('Favoris'))
    fireEvent.click(titreDeGroupe('Récents'))

    expect(pastilleDe(titreDeGroupe('Favoris'))).toBeNull()
    expect(pastilleDe(titreDeGroupe('Récents'))).toBeNull()
  })
})

describe('menu latéral : aspect de la pastille de la page ouverte (aj-correctifs.css)', () => {
  afterEach(() => {
    retirerFeuilles()
  })

  // Valeurs de la simulation montrée au référent métier (capture 955-3, option C) : rond doré de 7 px, halo de 3 px,
  // 9 px après le libellé ; marge droite automatique : sur ordinateur, la flèche reste au bout de la ligne.
  for (const largeur of [1440, 375])
    it(`à ${largeur} px : rond doré de 7 px, juste après le libellé du titre`, async () => {
      feuillesALargeur(largeur)
      localStorage.setItem(CLE_GROUPES_REPLIES, JSON.stringify({ 'Comptabilité & finances': true }))
      await monterShell()
      // Sur téléphone, le menu fermé est masqué (visibility:hidden) : le titre se cherche dans le document, pas par son rôle.
      const titre = Array.from(menu().querySelectorAll<HTMLElement>('h6')).find(
        (el) => el.firstElementChild?.textContent === 'Comptabilité & finances',
      ) as HTMLElement
      const style = getComputedStyle(pastilleDe(titre) as HTMLElement)
      expect(style.display).toBe('inline-block')
      expect(style.verticalAlign).toBe('middle')
      expect(style.width).toBe('7px')
      expect(style.height).toBe('7px')
      expect(style.borderRadius).toBe('50%')
      expect(style.backgroundColor).toBe('var(--gold-400)')
      expect(style.boxShadow.replaceAll(' ', '')).toMatch(/^0(px)?0(px)?0(px)?3pxrgba\(217,188,146,0?\.18\)$/)
      expect(style.marginLeft).toBe('9px')
      expect(style.marginRight).toBe('auto')
      expect(style.flexShrink).toBe('0')
    })

  // Contraste élevé de Windows (forced-colors) : le navigateur remplace le fond par la couleur du système et retire le
  // halo ; sans règle propre, la pastille se confondrait avec le fond du menu. Elle prend la couleur du texte du système.
  // jsdom n'évalue pas cette requête : la règle est lue dans la feuille ; l'aspect normal (essais ci-dessus) ne change pas.
  it('contraste élevé (forced-colors) : la pastille garde un fond visible, couleur du texte du système', () => {
    const brute = document.createElement('style')
    brute.textContent = readFileSync(join(STYLES, 'aj-correctifs.css'), 'utf8')
    document.head.appendChild(brute)
    const regles = Array.from((brute.sheet as CSSStyleSheet).cssRules)
      .filter((regle): regle is CSSMediaRule => regle instanceof CSSMediaRule)
      .filter((regle) => /^\(\s*forced-colors\s*:\s*active\s*\)$/.test(regle.media.mediaText.trim()))
      .flatMap((regle) => Array.from(regle.cssRules))
      .filter((regle): regle is CSSStyleRule => regle instanceof CSSStyleRule)
    brute.remove()

    const pastille = regles.find((regle) => regle.selectorText === '#aj-root .nav-group h6 .nav-pastille-page')
    expect(pastille, 'règle forced-colors de la pastille').toBeDefined()
    const style = (pastille as CSSStyleRule).style
    expect(style.getPropertyValue('forced-color-adjust')).toBe('none')
    expect(style.getPropertyValue('background-color')).toMatch(/^canvastext$/i)
  })
})

describe('menu latéral : rien d’autre ne change', () => {
  it('replier puis déplier « Conformité légale » : sous-titres, entrées et étoiles reviennent', async () => {
    await monterShell()
    const titre = titreDeGroupe('Conformité légale')
    const groupe = groupeDe(titre)
    const contenuDeplie = groupe.innerHTML

    fireEvent.click(titre)
    fireEvent.click(titre)

    expect(titre).toHaveAttribute('aria-expanded', 'true')
    expect(groupe).not.toHaveClass('collapsed')
    for (const sousTitre of SOUS_TITRES_CONFORMITE) expect(within(groupe).getByText(sousTitre, { exact: true })).toBeInTheDocument()
    for (const libelle of libellesEntrees('Conformité légale')) {
      expect(within(groupe).getByRole('button', { name: libelle })).toBeInTheDocument()
      expect(within(groupe).getByRole('button', { name: `Ajouter ${libelle} aux favoris` })).toBeInTheDocument()
    }
    expect(groupe.innerHTML).toBe(contenuDeplie)
  })

  it('l’ordre des groupes ne change pas quand un groupe est replié', async () => {
    await monterShell()
    const ordreInitial = titresDeGroupe().map((titre) => titre.textContent)
    expect(ordreInitial.map((texte) => texte?.replace('▼', ''))).toEqual(SECTIONS_NAVIGATION.map((section) => section.title))

    fireEvent.click(titreDeGroupe('Conformité légale'))

    expect(titresDeGroupe().map((titre) => titre.textContent)).toEqual(ordreInitial)
  })

  it('favori d’un groupe replié : son étoile est cachée avec le groupe, il reste dans « Favoris » et l’étoile revient au dépliage', async () => {
    await monterShell()
    fireEvent.click(
      within(groupeDe(titreDeGroupe('Comptabilité & finances'))).getByRole('button', {
        name: 'Ajouter Banque & recouvrement aux favoris',
      }),
    )
    expect(within(groupeDe(titreDeGroupe('Favoris'))).getByRole('button', { name: 'Banque & recouvrement' })).toBeInTheDocument()
    // Le groupe « Favoris » s'insère en tête du menu : le titre et le bloc du groupe sont relus après son apparition.
    const titre = titreDeGroupe('Comptabilité & finances')
    const groupe = groupeDe(titre)

    fireEvent.click(titre)

    expect(within(menu()).queryByRole('button', { name: 'Retirer Banque & recouvrement des favoris' })).toBeNull()
    expect(Array.from(groupe.children)).toEqual([titre])
    expect(within(groupeDe(titreDeGroupe('Favoris'))).getByRole('button', { name: 'Banque & recouvrement' })).toBeInTheDocument()

    fireEvent.click(titre)

    expect(within(groupe).getByRole('button', { name: 'Retirer Banque & recouvrement des favoris' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(menu()).getAllByRole('button', { name: 'Banque & recouvrement' })).toHaveLength(2)
  })
})

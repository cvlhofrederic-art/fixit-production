import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Décision du 09/12/2026, point #990 · c6 A : sur l'écran « Alfredo — Courriers », la liste des courriels gardait 340 px
 * à toutes les largeurs. À 375 px, il restait 9 px pour le courriel ouvert et le « Brouillon proposé par Alfredo » ; à
 * 320 px, plus rien, la liste elle-même était coupée à droite (l'heure des courriels cachée) et le bouton « Envoyer la
 * réponse » coupé lui aussi (mesures dans Chrome du 08/12/2026, capture 990-9).
 * Sur téléphone, la liste, puis le courriel ouvert et le brouillon en dessous, chacun sur toute la largeur ; le courriel
 * se lit dans le défilement de la page, sans cadre qui défile à part. Téléphone = sous 769 px, comme les autres écrans à
 * deux colonnes corrigés pour le téléphone (aj-correctifs.css : « Échéances prioritaires » / « État des mandats » du
 * tableau de bord, « AG élective »). Au-dessus de 768 px, rien ne change : liste de 340 px à gauche.
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur.
 */

beforeAll(async () => {
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
})

afterEach(() => {
  cleanup()
  retirerFeuilles()
})

async function rendreCourriers(): Promise<void> {
  await act(async () => {
    render(
      <div id="aj-root" lang="fr">
        <ToastProvider>
          <AlfredoCourriersModule />
        </ToastProvider>
      </div>,
    )
  })
}

const grille = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>('#aj-root .alf-grid')
  expect(element, 'grille .alf-grid introuvable').not.toBeNull()
  return element as HTMLElement
}

const liste = (): HTMLElement => screen.getByRole('list', { name: 'Messages reçus' })

const volet = (): HTMLElement => {
  const element = grille().querySelector<HTMLElement>('.alf-pane')
  expect(element, 'volet .alf-pane introuvable').not.toBeNull()
  return element as HTMLElement
}

/**
 * Filet d'un côté de cet élément, tel que les règles de l'écran (sélecteurs en « .alf- ») le déclarent : la déclaration
 * « border-<côté> » de la dernière règle des feuilles chargées (blocs @media déjà dépliés ou retirés) qui le vise, '' si
 * aucune, « none » si elle l'efface. jsdom ne calcule pas un filet écrit avec var() (il rend la valeur initiale) : les filets
 * se lisent donc dans les règles ; il écrit « border-right: none » sous la forme « medium », le style du filet valant
 * « none ». Seules les règles de l'écran sont lues (jsdom ne sait pas lire certains sélecteurs des autres,
 * « ::-moz-range-track » par exemple) ; elles ont la même spécificité, sauf « :last-child », plus forte et placée après :
 * l'ordre des feuilles suffit.
 */
const filet = (element: Element, cote: 'right' | 'bottom'): string => {
  let valeur = ''
  for (const feuille of Array.from(document.styleSheets))
    for (const regle of Array.from(feuille.cssRules))
      if (regle instanceof CSSStyleRule && regle.selectorText.includes('.alf-') && element.matches(regle.selectorText)) {
        const ecrite = regle.style.getPropertyValue(`border-${cote}`)
        if (ecrite) valeur = regle.style.getPropertyValue(`border-${cote}-style`) === 'none' ? 'none' : ecrite
      }
  return valeur
}

/** Disposition de l'écran : colonnes de la grille, bords de la liste, hauteur et défilement du volet du courriel. */
const disposition = () => {
  const styleVolet = getComputedStyle(volet())
  return {
    colonnes: getComputedStyle(grille()).gridTemplateColumns,
    bordDroitListe: filet(liste(), 'right'),
    bordBasListe: filet(liste(), 'bottom'),
    hauteurMaxVolet: styleVolet.maxHeight,
    defilementVolet: styleVolet.overflowY,
  }
}

const ORDINATEUR = {
  colonnes: '340px minmax(0,1fr)',
  bordDroitListe: '1px solid var(--line)',
  bordBasListe: '',
  hauteurMaxVolet: '660px',
  defilementVolet: 'auto',
}

const TELEPHONE = {
  colonnes: 'minmax(0,1fr)',
  bordDroitListe: 'none',
  bordBasListe: '1px solid var(--line)',
  hauteurMaxVolet: 'none',
  // Le volet garde le défilement de aj.css : sans hauteur maximale, il prend la hauteur de son contenu (pas de défilement à
  // part), et un mot ou une adresse plus longs que la colonne défilent au lieu d'être coupés (relecture du 15/12/2026).
  defilementVolet: 'auto',
}

/**
 * Déclarations des règles de l'écran dont le sélecteur contient ce morceau (blocs @media déjà dépliés ou retirés), dans
 * l'ordre des feuilles. Sert aux états qu'on ne peut pas produire dans jsdom (« :focus-visible »).
 */
const declarations = (morceau: string): CSSStyleDeclaration[] =>
  Array.from(document.styleSheets).flatMap((feuille) =>
    Array.from(feuille.cssRules)
      .filter((regle): regle is CSSStyleRule => regle instanceof CSSStyleRule && regle.selectorText.includes(morceau))
      .map((regle) => regle.style),
  )

/** Contour du focus clavier d'un courriel de la liste déclaré par les règles de l'écran, '' si aucun. */
const contourFocusCourriel = (): string =>
  declarations('.alf-item:focus-visible').reduce((valeur, style) => style.getPropertyValue('outline') || valeur, '')

/** Éléments atteints à la touche Tab dans la grille, dans l'ordre (aucun tabindex positif : l'ordre du document). */
const parcoursAuClavier = (): HTMLElement[] =>
  Array.from(grille().querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')).filter(
    (element) => element.tabIndex >= 0 && !element.hasAttribute('disabled'),
  )

describe('Alfredo — Courriers sur téléphone : la liste, puis le courriel ouvert et le brouillon (#990 · c6 A)', () => {
  for (const largeur of [320, 375, 768])
    it(`à ${largeur} px : une seule colonne, la liste au-dessus, le courriel ouvert dessous, sans défilement à part`, async () => {
      feuillesALargeur(largeur)
      await rendreCourriers()
      expect(disposition()).toEqual(TELEPHONE)
      // Un seul filet entre la liste et le courriel : celui de la liste, pas aussi celui de son dernier courriel.
      const messages = within(liste()).getAllByRole('button')
      expect(filet(messages[messages.length - 1], 'bottom')).toBe('none')
      expect(filet(messages[0], 'bottom')).toBe('1px solid var(--line)')
      // Sans filet, le dernier courriel ouvert ne montrait plus son focus clavier : contour intérieur, au-dessus de
      // « #aj-root button:focus-visible { outline: none } » (relecture du 15/12/2026).
      expect(contourFocusCourriel()).toBe('2px solid var(--navy-900)')
    })

  for (const largeur of [769, 1024, 1440])
    it(`à ${largeur} px : rien ne change (liste de 340 px à gauche, courriel à droite)`, async () => {
      feuillesALargeur(largeur)
      await rendreCourriers()
      expect(disposition()).toEqual(ORDINATEUR)
      const messages = within(liste()).getAllByRole('button')
      expect(filet(messages[messages.length - 1], 'bottom')).toBe('1px solid var(--line)')
      expect(contourFocusCourriel()).toBe('')
    })

  it('à 375 px, ordre de lecture et passage au clavier : les courriels, puis le courriel ouvert, le brouillon et ses boutons', async () => {
    feuillesALargeur(375)
    await rendreCourriers()
    // Ordre visuel = ordre du document : aucune règle ne déplace la liste ni le volet.
    expect(Array.from(grille().children)).toEqual([liste(), volet()])
    for (const colonne of [liste(), volet()]) {
      const style = getComputedStyle(colonne)
      expect(['', '0']).toContain(style.order)
      expect(style.display).not.toBe('none')
      expect(style.getPropertyValue('grid-row') || 'auto').toBe('auto')
    }
    expect(getComputedStyle(grille()).getPropertyValue('grid-auto-flow')).not.toContain('dense')

    const objets = within(liste())
      .getAllByRole('button')
      .map((bouton) => (bouton.children[1] as HTMLElement).textContent)
    expect(
      parcoursAuClavier().map((element) =>
        liste().contains(element) ? (element.children[1] as HTMLElement).textContent : element.textContent,
      ),
    ).toEqual([...objets, 'Envoyer la réponse', 'Modifier', 'Régénérer'])

    // Dans le volet : l'objet du courriel ouvert, le fil, le brouillon, puis « Envoyer la réponse ».
    const brouillon = within(volet()).getByText('Brouillon proposé par Alfredo')
    const envoyer = within(volet()).getByRole('button', { name: 'Envoyer la réponse' })
    const objetOuvert = within(volet()).getByText(objets[0] as string)
    expect(objetOuvert.compareDocumentPosition(brouillon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(brouillon.compareDocumentPosition(envoyer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

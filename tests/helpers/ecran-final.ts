/** Aides des essais d'un écran du design final : droits du compte, lecture de ce que l'écran montre et de ses infobulles. */
import { fireEvent, screen, within } from '@testing-library/react'
import { vi } from 'vitest'

/** Compte qui a tous les droits. */
export const toutOuvrir = { ouvre: () => true, modifie: () => true }
/** Compte à qui certains écrans sont fermés, ou certains modules en lecture seule. */
export const ferme = ({ ecrans = [], modules = [] }: { ecrans?: string[]; modules?: string[] }) => (
  { ouvre: (ecran: string) => !ecrans.includes(ecran), modifie: (module: string) => !modules.includes(module) })

/** Texte sur une ligne, toutes les espaces devenues ordinaires. */
export const propre = (texte: string | null | undefined): string | undefined => texte?.replace(/\s+/g, ' ').trim()

/** Texte d'un bloc, une espace entre deux morceaux, sans le texte des infobulles. */
export function texteDe(element: Element): string {
  const copie = element.cloneNode(true) as Element
  copie.querySelectorAll('.kx, .ax-tip').forEach((infobulle) => infobulle.remove())
  return [...copie.querySelectorAll(':scope > *')].map((e) => propre(e.textContent)).filter(Boolean).join(' ')
}

/** Chaque indicateur : « Contrats actifs 3/5 1 expiré ». */
export const indicateurs = (container: HTMLElement): string[] => [...container.querySelectorAll('.kpi')].map(texteDe)

/** Lignes du tableau de l'écran, une cellule après l'autre. */
export const lignesDuTableau = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
  .map((ligne) => within(ligne).queryAllByRole('cell').map((cellule) => propre(cellule.textContent)))

/** Chaque élément d'un mini graphique occupe dix pixels, dans l'ordre. */
export const poserLesMiniGraphiques = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
  const rang = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0
  return this.classList.contains('kx') ? new DOMRect(0, 0, 60, 40) : new DOMRect(rang * 10, 0, 10, 40)
})

/** Couleur et infobulle de chaque élément du mini graphique d'un indicateur, une fois `poserLesMiniGraphiques` appelé. */
export function bulles(indicateur: Element): Array<[couleur: string | undefined, texte: string | undefined]> {
  const zone = indicateur.querySelector('.kx')!
  return [...zone.querySelectorAll(':scope > *:not(.kx-tip)')].map((element, i) => {
    fireEvent.pointerMove(zone, { clientX: i * 10 + 5, clientY: 5 })
    return [element.className.split(' ').find((classe) => classe.startsWith('c-')), propre(zone.querySelector('.kx-tip')?.textContent)]
  })
}

/** Tout ce que l'écran dit : textes, infobulles et noms lus par un lecteur d'écran. Les chiffres seuls n'y sont pas. */
export function paroles(racine: Element): string[] {
  const textes: string[] = []
  const parcours = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT)
  while (parcours.nextNode()) textes.push(parcours.currentNode.textContent ?? '')
  racine.querySelectorAll('[title], [aria-label]').forEach((e) => textes.push(e.getAttribute('title') ?? '', e.getAttribute('aria-label') ?? ''))
  return textes.map((texte) => texte.trim()).filter((texte) => /\p{L}{2}/u.test(texte))
}

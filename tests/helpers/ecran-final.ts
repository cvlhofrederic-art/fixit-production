/** Lecture d'un écran du design final dans les essais : ce qu'un bloc montre, et tout ce que l'écran dit. */

/** Texte d'un bloc, une espace entre deux morceaux, sans le texte des infobulles. */
export function texteDe(element: Element): string {
  const copie = element.cloneNode(true) as Element
  copie.querySelectorAll('.kx, .ax-tip').forEach((infobulle) => infobulle.remove())
  return [...copie.querySelectorAll(':scope > *')].map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ')
}

/** Tout ce que l'écran dit : textes, infobulles et noms lus par un lecteur d'écran. Les chiffres seuls n'y sont pas. */
export function paroles(racine: Element): string[] {
  const textes: string[] = []
  const parcours = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT)
  while (parcours.nextNode()) textes.push(parcours.currentNode.textContent ?? '')
  racine.querySelectorAll('[title], [aria-label]').forEach((e) => textes.push(e.getAttribute('title') ?? '', e.getAttribute('aria-label') ?? ''))
  return textes.map((texte) => texte.trim()).filter((texte) => /\p{L}{2}/u.test(texte))
}

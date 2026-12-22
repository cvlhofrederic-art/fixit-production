// Lecture, dans un test, d'un titre du tableau de bord pro dont l'émoji de tête est mis à part pour le nouveau design
// (<span class="emoji-retro">, masqué là-bas) : le Rétro affiche le titre entier, émoji compris.

import { screen } from '@testing-library/react'

/** Texte entier du titre (ou texte contenu dans le titre, exact: false), émoji compris, comme le Rétro l'affiche. */
export function titre(texte: string, { exact = true } = {}): HTMLElement {
  return screen.getByText((_, element) => {
    if (!element?.textContent) return false
    const lu = exact ? element.textContent === texte : element.textContent.includes(texte)
    return lu && Array.from(element.children).some(enfant => enfant.classList.contains('emoji-retro'))
  })
}

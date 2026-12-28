/**
 * Un bouton « supprimer » disparaît avec sa ligne, et le clavier repartirait du haut de la page. Avant la suppression, il passe
 * au même bouton de la ligne suivante, sinon de la précédente. Pour la dernière ligne, il va au bouton qui en ajoute une, ou qui
 * ajoute un tableau si le sien est parti avec elle ; si rien n'a été retiré, il ne bouge pas.
 */
export function passerLeClavier(bouton: HTMLElement, groupe: string, freres: string, ajouter: string): void {
  const zone = bouton.closest(groupe)
  const colonne = bouton.closest('.oc-main')
  const boutons = [...zone?.querySelectorAll<HTMLElement>(freres) ?? []]
  const rang = boutons.indexOf(bouton)
  const voisin = boutons[rang + 1] ?? boutons[rang - 1]
  if (voisin) {
    voisin.focus({ preventScroll: true })
    return
  }
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    const repli = zone?.isConnected ? zone.querySelector<HTMLElement>(ajouter) : colonne?.querySelector<HTMLElement>('.oc-addt')
    repli?.focus({ preventScroll: true })
  })
}

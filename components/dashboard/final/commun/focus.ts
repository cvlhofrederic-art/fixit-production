/**
 * Rend le focus à l'élément qui a ouvert une fenêtre ou une bulle, ou à l'écran si cet élément a disparu (ligne supprimée,
 * demande acceptée) : Tab repart de là, pas du haut de la page. Dans une fenêtre encore ouverte, il y reste.
 */
export function rendreLeFocus(depart: Element | null, options?: FocusOptions): void {
  if (depart instanceof HTMLElement) depart.focus(options)
  // Après le rendu en cours, qui peut encore retirer la ligne ou ouvrir la fenêtre suivante.
  queueMicrotask(() => {
    const ecran = document.querySelector<HTMLElement>('.dlg-wrap') ?? document.querySelector<HTMLElement>('.vfx-main')
    if (!ecran || document.activeElement !== document.body) return
    ecran.tabIndex = -1
    ecran.focus({ preventScroll: true })
  })
}

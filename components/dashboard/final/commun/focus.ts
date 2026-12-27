/**
 * Rend le focus à l'élément qui a ouvert une fenêtre ou une bulle, ou à l'écran si cet élément a disparu (ligne supprimée,
 * demande acceptée) : Tab repart de là, pas du haut de la page. Dans une fenêtre encore ouverte, il y reste.
 */
export function rendreLeFocus(depart: Element | null, options?: FocusOptions): void {
  if (depart instanceof HTMLElement) {
    depart.focus(options)
    // Une colonne d'un graphique ne prend pas le focus : c'est le graphique qui l'a.
    if (document.activeElement !== depart) depart.closest<HTMLElement>('[tabindex="0"]')?.focus(options)
  }
  // Après le rendu en cours, qui peut encore retirer la ligne ou ouvrir la fenêtre suivante.
  queueMicrotask(() => {
    const ecran = document.querySelector<HTMLElement>('.dlg-wrap') ?? document.querySelector<HTMLElement>('.vfx-main')
    if (!ecran || document.activeElement !== document.body) return
    ecran.tabIndex = -1
    ecran.focus({ preventScroll: true })
  })
}

/** Grisé pendant l'envoi, le bouton a perdu le focus ; `null` s'il est parti avec le changement. */
export function reprendreLeFocus(bouton: HTMLButtonElement | null): void {
  requestAnimationFrame(() => { if (document.activeElement === document.body) rendreLeFocus(bouton) })
}

/** Le bouton qui vient de changer d'onglet a disparu avec son contenu : le focus va à l'onglet ouvert, et l'écran repart du haut. */
export function suivreLOnglet(): void {
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    const onglet = document.querySelector<HTMLElement>('.vfx-main .se-tabs .on')
    onglet?.focus({ preventScroll: true })
    // Seule la zone de l'écran défile : la page derrière elle ne bouge pas.
    const zone = onglet?.closest('.v5-ct')
    if (zone) zone.scrollTop = 0
  })
}

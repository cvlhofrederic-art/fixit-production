/**
 * Chrome retire le focus d'un bouton qui se grise (attribut disabled) : le focus tombe sur le document. jsdom le laisse sur
 * le bouton. Cette aide reproduit le retrait de Chrome pendant un test : dès qu'un bouton qui a le focus devient grisé, il
 * le perd (essai du 07/12/2026 dans Chrome 158 : fenêtre d'un compte, Entrée ou clic sur « Enregistrer », bouton grisé
 * pendant l'enregistrement, plus rien n'a le focus après le refus).
 * jsdom ignore blur() sur un élément devenu non focusable : le focus passe un instant sur un repère hors de toute fenêtre,
 * retiré aussitôt, ce qui le fait tomber sur le document comme dans Chrome.
 * Renvoie le nombre de retraits faits (la preuve que le cas s'est produit) et l'arrêt de l'aide.
 */
export function retirerLeFocusDesBoutonsGrises() {
  let retraits = 0
  const observateur = new MutationObserver(() => {
    const actif = document.activeElement
    if (!(actif instanceof HTMLButtonElement) || !actif.disabled) return
    const repere = document.createElement('span')
    repere.tabIndex = -1
    document.body.appendChild(repere)
    repere.focus()
    repere.remove()
    retraits++
  })
  observateur.observe(document.body, { attributes: true, attributeFilter: ['disabled'], subtree: true })
  return {
    retraits: () => retraits,
    arreter: () => observateur.disconnect(),
  }
}

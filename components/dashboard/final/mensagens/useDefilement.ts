import { useLayoutEffect, useRef } from 'react'
import type { Vue } from './useVues'

/** La feuille y montre une seule partie de l'écran à la fois. */
export const auTelephone = (): boolean => globalThis.innerWidth <= 760
const MARGE = 14
const DUREE_DE_LA_LUEUR = 1800

const ordreAffiche = (id: string): HTMLElement | undefined =>
  Array.from(document.querySelectorAll<HTMLElement>('.vfx-main [data-ordre]')).find((bloc) => bloc.dataset.ordre === id)

/** L'ordre qui vient de changer, ou dont on referme la fiche, s'éclaire un instant. */
export function eclairer(id: string): void {
  requestAnimationFrame(() => {
    const bloc = ordreAffiche(id)
    bloc?.classList.add('os-fl')
    setTimeout(() => bloc?.classList.remove('os-fl'), DUREE_DE_LA_LUEUR)
  })
}

/** Le bouton cliqué n'est plus à l'écran : au clavier, on repart du haut de la vue, son bouton de retour. */
function reprendreLeFocus(panneau: HTMLElement, vue: Vue | undefined): void {
  if (vue && (auTelephone() || vue.genre === 'fiche')) panneau.querySelector<HTMLElement>('.chat-r button')?.focus({ preventScroll: true })
}

/**
 * Place de la page quand la partie droite change. Une fiche se montre depuis son début ; refermée, la liste revient où
 * elle était. Au téléphone, chaque vue commence en haut. Seule la zone de l'écran défile, jamais la page derrière elle.
 */
export function useDefilementDesVues(vue: Vue | undefined): void {
  const precedente = useRef(vue)
  const placeDeLaListe = useRef(0)
  useLayoutEffect(() => {
    const avant = precedente.current
    precedente.current = vue
    const panneau = document.querySelector<HTMLElement>('.vfx-main .mg2')
    const zone = panneau?.closest<HTMLElement>('.v5-ct')
    if (!zone || !panneau || avant === vue) return
    if (avant?.genre !== vue?.genre) reprendreLeFocus(panneau, vue)
    const etaitUneFiche = avant?.genre === 'fiche'
    if (vue?.genre === 'fiche') {
      if (!etaitUneFiche) placeDeLaListe.current = zone.scrollTop
      const fiche = panneau.querySelector('.os-p')
      const haut = fiche ? fiche.getBoundingClientRect().top - zone.getBoundingClientRect().top : 0
      if (haut < 0 || haut > zone.clientHeight * 0.6) zone.scrollTop += haut - MARGE
    } else if (etaitUneFiche && vue?.genre !== 'conversation') {
      zone.scrollTop = placeDeLaListe.current
      eclairer(avant.ordre.id)
    } else if (auTelephone()) zone.scrollTop = 0
  }, [vue])
}

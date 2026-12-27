import { LARGEUR_TELEPHONE } from '../commun/largeurs'
import { mouvementReduit } from '../commun/pastille'
import type { CleDeSection } from './cadre'

/** Sous le haut de l'écran, la section garde la place de la barre des étapes. */
const MARGE_DU_HAUT = 84
const DUREE_DU_CONTOUR = 1500
/** Le temps du défilement : un champ qui prend le focus avant l'arrêterait. */
const AVANT_LE_FOCUS = 420

type ChampDeSaisie = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

const estVide = (champ: ChampDeSaisie): boolean => (
  !champ.disabled && !('readOnly' in champ && champ.readOnly) && champ.offsetParent !== null && champ.value.trim() === ''
)

/** L'écran défile jusqu'à la section, déjà dépliée, un contour jaune la montre, et son premier champ vide prend le clavier. */
export function allerALaSection(editeur: HTMLElement | null, cle: CleDeSection): void {
  const section = editeur?.querySelector<HTMLElement>(`[data-sec="${cle}"]`)
  const zone = section?.closest('.v5-ct')
  if (!section || !zone) return
  const haut = zone.scrollTop + section.getBoundingClientRect().top - zone.getBoundingClientRect().top - MARGE_DU_HAUT
  zone.scrollTo({ top: Math.max(0, haut), behavior: mouvementReduit() ? 'auto' : 'smooth' })
  section.classList.add('oc-foco')
  setTimeout(() => section.classList.remove('oc-foco'), DUREE_DU_CONTOUR)
  // Au téléphone, le clavier cacherait la section.
  if (window.innerWidth <= LARGEUR_TELEPHONE) return
  const champ = [...section.querySelectorAll<ChampDeSaisie>('input, select, textarea')].find(estVide)
  if (champ) setTimeout(() => champ.focus({ preventScroll: true }), AVANT_LE_FOCUS)
}

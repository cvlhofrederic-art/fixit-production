import { useCallback, useState } from 'react'
import { useRetourFerme } from '../commun/useRetourFerme'
import type { Ordre } from './ordre'
import { cleDuContact, type Contact } from './useEcritures'

/** Ce que montre la partie droite ; au téléphone, elle prend la place de la liste. */
export type Vue =
  | { genre: 'ordres' }
  /** `ordre` : tel qu'il était au clic ; la liste en donne ensuite l'état, sauf s'il est trop ancien pour y être. */
  | { genre: 'fiche'; ordre: Ordre }
  | { genre: 'conversation'; contact: Contact; ville?: string }

/** Sans rien d'ouvert : la liste des conversations, et les ordres de service à côté sur un grand écran. */
const RIEN: readonly Vue[] = []
const memeVue = (a: Vue | undefined, b: Vue): boolean => {
  if (a?.genre !== b.genre) return false
  if (a.genre === 'fiche') return a.ordre.id === (b as typeof a).ordre.id
  return a.genre !== 'conversation' || cleDuContact(a.contact) === cleDuContact((b as typeof a).contact)
}

/** Vues ouvertes l'une après l'autre. Le Retour du téléphone ou du navigateur en referme une. */
export function useVues() {
  const [vues, setVues] = useState(RIEN)
  const actuelle = vues[vues.length - 1] as Vue | undefined
  useRetourFerme(vues.length, useCallback(() => setVues((avant) => avant.slice(0, -1)), []))

  /** Par-dessus la vue ouverte ; d'une fiche à sa voisine, la seconde remplace la première. */
  const ouvrir = useCallback((vue: Vue) => setVues((avant) => {
    const dessus = avant[avant.length - 1]
    if (memeVue(dessus, vue)) return avant
    return dessus?.genre === vue.genre ? [...avant.slice(0, -1), vue] : [...avant, vue]
  }), [])
  /** À la place de tout : le choix vient de la liste. */
  const remplacer = useCallback((vue?: Vue) => setVues((avant) => {
    if (!vue) return RIEN
    return avant.length === 1 && memeVue(avant[0], vue) ? avant : [vue]
  }), [])
  /** Une fiche se referme sur la liste des ordres, d'où qu'on l'ait ouverte. */
  const tousLesOrdres = useCallback(() => setVues((avant) => {
    const rang = avant.findIndex(({ genre }) => genre === 'ordres')
    if (rang >= 0) return avant.slice(0, rang + 1)
    return avant.length > 1 ? [{ genre: 'ordres' }] : RIEN
  }), [])
  /** Le premier message d'un client vient de créer sa conversation : elle remplace la page blanche, si elle est encore ouverte. */
  const nommer = useCallback((contact: Contact, id: string) => setVues((avant) => avant.map((vue) => (
    vue.genre === 'conversation' && cleDuContact(vue.contact) === cleDuContact(contact) && !vue.contact.id ? { ...vue, contact: { ...vue.contact, id } } : vue
  ))), [])
  return { actuelle, ouvrir, remplacer, tousLesOrdres, nommer }
}

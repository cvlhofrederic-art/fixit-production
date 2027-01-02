'use client'

import { useCallback, useMemo, useSyncExternalStore } from 'react'

/**
 * Réglages d'affichage du menu du nouveau design, propres à l'appareil (06/12/2026) : menu réduit aux icônes, couleur du
 * menu et rubriques repliées. Rangés dans le stockage du navigateur sous des clés `vitfix_`, hors du miroir user_storage (qui ne
 * copie que les clés `fixit_`). Si le stockage est refusé, le réglage vaut pour la page ouverte.
 */

export const CLE_MENU_REDUIT = 'vitfix_menu_reduit'
export const CLE_COULEUR_MENU = 'vitfix_menu_couleur'
export const CLE_RUBRIQUES_REPLIEES = 'vitfix_menu_rubriques_repliees'

const EVENEMENT = 'vitfix:reglages-menu'

/** Valeurs gardées pour la page quand le stockage les refuse. */
const valeursDeLaPage = new Map<string, string>()

function lire(cle: string): string | null {
  if (valeursDeLaPage.has(cle)) return valeursDeLaPage.get(cle) ?? null
  try {
    return globalThis.localStorage?.getItem(cle) ?? null
  } catch {
    // Stockage illisible (navigation privée stricte) : réglage par défaut.
    return null
  }
}

function ecrire(cle: string, valeur: string): void {
  try {
    globalThis.localStorage?.setItem(cle, valeur)
    valeursDeLaPage.delete(cle)
  } catch {
    // Stockage plein ou refusé : le réglage est gardé pour la page ouverte.
    valeursDeLaPage.set(cle, valeur)
  }
  globalThis.dispatchEvent?.(new Event(EVENEMENT))
}

function abonner(rappel: () => void): () => void {
  globalThis.addEventListener?.('storage', rappel)
  globalThis.addEventListener?.(EVENEMENT, rappel)
  return () => {
    globalThis.removeEventListener?.('storage', rappel)
    globalThis.removeEventListener?.(EVENEMENT, rappel)
  }
}

const rienCoteServeur = (): string | null => null

/** Menu réduit aux icônes (grand écran seulement) et la fonction qui le bascule. */
export function useMenuReduit(): [boolean, () => void] {
  const brut = useSyncExternalStore(abonner, () => lire(CLE_MENU_REDUIT), rienCoteServeur)
  const reduit = brut === '1'
  const basculer = useCallback(() => ecrire(CLE_MENU_REDUIT, reduit ? '0' : '1'), [reduit])
  return [reduit, basculer]
}

/** Menu blanc du design final, blanc par défaut (maquette du 27/12/2026), et la fonction qui passe du blanc au noir. */
export function useMenuBlanc(): [boolean, () => void] {
  const blanc = useSyncExternalStore(abonner, () => lire(CLE_COULEUR_MENU), rienCoteServeur) !== 'noir'
  const basculer = useCallback(() => ecrire(CLE_COULEUR_MENU, blanc ? 'noir' : 'blanc'), [blanc])
  return [blanc, basculer]
}

/** Pour les tests : oublie les réglages gardés pour la page faute de stockage. */
export function oublierReglagesDeLaPage(): void {
  valeursDeLaPage.clear()
}

/**
 * Seuils du menu, les mêmes que design-nouveau.css : colonne au-dessus de 900 px, tiroir jusqu'à 900 px. Chaque requête
 * est une liste. Sa syntaxe d'intervalle couvre une largeur fractionnaire entre 900 et 901 px (zoom à 110 %, Windows à
 * 125 %), que « min-width: 901px » laissait sans tiroir ni grand écran. Sa forme classique sert aux navigateurs qui ne
 * lisent pas la première (Safari avant 16.4, iOS compris) : la syntaxe d'intervalle n'y correspond jamais, et le menu
 * en colonne d'un grand écran y était inerte.
 */
export const REQUETE_GRAND_ECRAN = '(width > 900px), (min-width: 901px)'
export const REQUETE_TIROIR = '(width <= 900px), (max-width: 900px)'

/** Abonnement aux changements d'une requête ; fonction créée une fois, pour que useSyncExternalStore ne se réabonne pas. */
function abonnerA(requete: string): (rappel: () => void) => () => void {
  return rappel => {
    const liste = globalThis.matchMedia?.(requete)
    liste?.addEventListener?.('change', rappel)
    return () => liste?.removeEventListener?.('change', rappel)
  }
}
const abonnerGrandEcran = abonnerA(REQUETE_GRAND_ECRAN)
const abonnerTiroir = abonnerA(REQUETE_TIROIR)

/**
 * Grand écran : le menu réduit aux icônes n'existe qu'à partir de là. Dans le tiroir d'un petit écran, le réglage
 * enregistré sur un ordinateur ne change rien (en-têtes de rubrique au clavier, pas de bulles).
 */
export function useGrandEcran(): boolean {
  return useSyncExternalStore(abonnerGrandEcran, () => globalThis.matchMedia?.(REQUETE_GRAND_ECRAN).matches ?? true, () => true)
}

/**
 * Petit écran : le menu y est un tiroir, inerte une fois fermé. Pas toujours le contraire de useGrandEcran : sur un
 * navigateur qui ne lit que la forme classique, une largeur entre 900 et 901 px n'est ni l'un ni l'autre, et le menu y
 * reste une colonne utilisable (ni réduit, ni inerte).
 */
export function usePetitEcran(): boolean {
  return useSyncExternalStore(abonnerTiroir, () => globalThis.matchMedia?.(REQUETE_TIROIR).matches ?? false, () => false)
}

/** Rubriques repliées (identifiants) et la fonction qui replie ou déplie une rubrique. */
export function useRubriquesRepliees(): [ReadonlySet<string>, (id: string) => void] {
  const brut = useSyncExternalStore(abonner, () => lire(CLE_RUBRIQUES_REPLIEES), rienCoteServeur)
  const repliees = useMemo(() => {
    try {
      const liste: unknown = JSON.parse(brut ?? '[]')
      return new Set(Array.isArray(liste) ? liste.filter((id): id is string => typeof id === 'string') : [])
    } catch {
      // Valeur abîmée : toutes les rubriques dépliées.
      return new Set<string>()
    }
  }, [brut])
  const basculer = useCallback((id: string) => {
    const suivantes = new Set(repliees)
    if (suivantes.has(id)) suivantes.delete(id)
    else suivantes.add(id)
    ecrire(CLE_RUBRIQUES_REPLIEES, JSON.stringify([...suivantes]))
  }, [repliees])
  return [repliees, basculer]
}

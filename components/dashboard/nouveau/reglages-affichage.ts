'use client'

import { useCallback, useMemo, useSyncExternalStore } from 'react'

/**
 * Réglages d'affichage du menu du nouveau design, propres à l'appareil (06/12/2026) : menu réduit aux icônes et
 * rubriques repliées. Rangés dans le stockage du navigateur sous des clés `vitfix_`, hors du miroir user_storage (qui ne
 * copie que les clés `fixit_`). Si le stockage est refusé, le réglage vaut pour la page ouverte.
 */

export const CLE_MENU_REDUIT = 'vitfix_menu_reduit'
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

/** Pour les tests : oublie les réglages gardés pour la page faute de stockage. */
export function oublierReglagesDeLaPage(): void {
  valeursDeLaPage.clear()
}

/**
 * Largeur où le menu est une colonne (au-dessous, c'est un tiroir) : même seuil que design-nouveau.css, en syntaxe
 * d'intervalle. « (width > 900px) » est l'exact contraire de « (width <= 900px) » ; avec min-width: 901px, une largeur
 * fractionnaire (zoom à 110 %, Windows à 125 %) entre 900 et 901 px n'était ni l'un ni l'autre : menu en colonne mais
 * inerte, sans ☰.
 */
const REQUETE_GRAND_ECRAN = '(width > 900px)'

function abonnerLargeur(rappel: () => void): () => void {
  const requete = globalThis.matchMedia?.(REQUETE_GRAND_ECRAN)
  requete?.addEventListener?.('change', rappel)
  return () => requete?.removeEventListener?.('change', rappel)
}

/**
 * Grand écran : le menu réduit aux icônes n'existe qu'à partir de là. Dans le tiroir d'un petit écran, le réglage
 * enregistré sur un ordinateur ne change rien (en-têtes de rubrique au clavier, pas de bulles).
 */
export function useGrandEcran(): boolean {
  return useSyncExternalStore(abonnerLargeur, () => globalThis.matchMedia?.(REQUETE_GRAND_ECRAN).matches ?? true, () => true)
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

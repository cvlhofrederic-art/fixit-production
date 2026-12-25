// Pays pour lesquels un dictionnaire existe. Fichier sans aucune donnée : la barre latérale du
// tableau de bord l'importe pour savoir si le module s'affiche, sans charger le catalogue.
// Garde : tests/dictionnaire-materiaux/donnees.test.ts (même liste que le registre de `index.ts`).

import type { Pays } from './types'

/** Identifiant du module dans le tableau de bord pro (clé `?p=`). */
export const ID_MODULE_DICTIONNAIRE = 'dictionnaire_materiaux'

export const PAYS_AVEC_DICTIONNAIRE: readonly Pays[] = ['PT']

/**
 * Modules du tableau de bord dont la présence dépend de la langue (leur contenu est propre à un pays) et, pour une
 * société BTP, du pays de sa fiche. Absents de la liste des modules, ils ne sont pas affichés, mais leurs réglages
 * enregistrés (allumé ou éteint, place) sont gardés pour la langue où ils existent.
 */
export const MODULES_SELON_LE_PAYS: ReadonlySet<string> = new Set([ID_MODULE_DICTIONNAIRE])

export function dictionnaireDisponible(pays: Pays): boolean {
  return PAYS_AVEC_DICTIONNAIRE.includes(pays)
}

/** Pays du dictionnaire pour une langue d'interface : même règle que l'estimation des matériaux. */
export function paysDeLaLangue(langue: string): Pays {
  return langue === 'pt' ? 'PT' : 'FR'
}

/**
 * Pays du dictionnaire à montrer, ou null. Un dictionnaire n'est écrit que dans la langue de son pays : une société BTP
 * (`paysSociete`, celui de sa fiche) ne voit donc celui de la langue affichée que si c'est aussi son pays. Artisan, sans
 * `paysSociete` : la langue seule, comme avant.
 */
export function paysDuDictionnaire(langue: string, paysSociete?: Pays): Pays | null {
  const pays = paysDeLaLangue(langue)
  return dictionnaireDisponible(pays) && (paysSociete ?? pays) === pays ? pays : null
}

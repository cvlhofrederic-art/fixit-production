import { PREFIXE_BASE_REELLE } from '@/lib/administrateur-judiciaire/db/base-active'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { MODE_ACTIF, enregistrerMode } from '@/lib/administrateur-judiciaire/mode'
import { rechargerPage } from '@/lib/administrateur-judiciaire/recharger'

/**
 * Bascule entre le mode démonstration et le mode données réelles, et remise à zéro de la démonstration.
 * Décision du 16/12/2026 du responsable du projet (note de sécurité du 20/11/2026, point 3 A et B) : chaque mode a sa
 * base, changer de mode n'efface plus rien, et aucune fonction ne vide la base des données réelles.
 */

/**
 * Vide toutes les tables de la base locale ouverte : base de démonstration du compte, ou base des tests. Une base de
 * données réelles (nom en « vitfix-aj-reel- ») est toujours refusée, quel que soit le mode enregistré.
 */
export async function viderBaseLocale(): Promise<void> {
  if (ajDb.name.startsWith(PREFIXE_BASE_REELLE)) throw new Error('Refus : la base des données réelles ne se vide pas.')
  await Promise.all(ajDb.tables.map((table) => table.clear()))
}

/** Passe en mode réel : mode enregistré, puis rechargement de la page, qui ouvre la base réelle du compte. Rien n'est vidé. */
export function passerEnModeReel(): void {
  enregistrerMode('reel')
  rechargerPage()
}

/** Revient à la démonstration : mode enregistré, puis rechargement. La base des données réelles reste intacte. */
export function revenirALaDemonstration(): void {
  enregistrerMode('demo')
  rechargerPage()
}

/**
 * Remet la démonstration à zéro, en mode démonstration seulement : la base de démonstration du compte est vidée, puis la
 * page est rechargée (le jeu de démonstration se réécrit au démarrage). La base des données réelles n'est pas touchée.
 */
export async function restaurerDemonstration(): Promise<void> {
  if (MODE_ACTIF !== 'demo') throw new Error('Refus : rien ne se restaure en mode données réelles.')
  await viderBaseLocale()
  rechargerPage()
}

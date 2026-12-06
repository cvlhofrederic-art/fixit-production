/**
 * Design du tableau de bord pro (artisan et société BTP), choisi dans « Mon profil » (06/12/2026) :
 * - « nouveau » : le design de la maquette « Vitfix Pro Painel » (menu noir, cartes blanches, accent jaune),
 *   par défaut ;
 * - « retro » : le design V5 d'avant, gardé tel quel (« mode Rétro »).
 *
 * Réglage d'affichage propre à l'appareil : rangé dans le stockage du navigateur sous une clé `vitfix_`, hors du
 * miroir user_storage (qui ne copie que les clés `fixit_`), comme les autres réglages d'affichage. Si le stockage est
 * refusé (navigation privée, stockage plein), le choix vaut pour la page ouverte.
 */

export type DesignPro = 'nouveau' | 'retro'

export const DESIGN_PRO_PAR_DEFAUT: DesignPro = 'nouveau'
export const CLE_DESIGN_PRO = 'vitfix_design_pro'

/** Événement de la page qui prévient les composants abonnés (même onglet) d'un changement de design. */
const EVENEMENT_DESIGN = 'vitfix:design-pro'

/** Choix fait dans cette page quand le stockage l'a refusé : il prime sur le stockage tant que la page vit. */
let choixDeLaPage: DesignPro | null = null

function stockage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    // Accès au stockage refusé par le navigateur (cookies tiers bloqués, iframe) : design par défaut.
    return null
  }
}

/** Design en vigueur : le choix enregistré, sinon le design par défaut (toute valeur inconnue compte comme absente). */
export function lireDesignPro(): DesignPro {
  if (choixDeLaPage) return choixDeLaPage
  let valeur: string | null = null
  try {
    valeur = stockage()?.getItem(CLE_DESIGN_PRO) ?? null
  } catch {
    // Lecture refusée : design par défaut.
    valeur = null
  }
  return valeur === 'retro' || valeur === 'nouveau' ? valeur : DESIGN_PRO_PAR_DEFAUT
}

/**
 * Enregistre le design choisi et prévient la page. Rend false si le stockage l'a refusé : le design change quand même
 * dans la page ouverte, mais ne sera pas retrouvé au prochain chargement.
 */
export function enregistrerDesignPro(design: DesignPro): boolean {
  let enregistre = false
  try {
    const zone = stockage()
    if (zone) {
      zone.setItem(CLE_DESIGN_PRO, design)
      enregistre = true
    }
  } catch {
    // Stockage plein ou refusé : le choix est gardé pour la page ouverte (choixDeLaPage).
    enregistre = false
  }
  choixDeLaPage = enregistre ? null : design
  globalThis.dispatchEvent?.(new Event(EVENEMENT_DESIGN))
  return enregistre
}

/** Abonnement pour useSyncExternalStore : changement dans cette page ou dans un autre onglet. */
export function abonnerDesignPro(rappel: () => void): () => void {
  const surStockage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== CLE_DESIGN_PRO) return
    choixDeLaPage = null
    rappel()
  }
  globalThis.addEventListener?.('storage', surStockage)
  globalThis.addEventListener?.(EVENEMENT_DESIGN, rappel)
  return () => {
    globalThis.removeEventListener?.('storage', surStockage)
    globalThis.removeEventListener?.(EVENEMENT_DESIGN, rappel)
  }
}

/** Remet l'état de la page à zéro (tests). */
export function oublierChoixDeLaPage(): void {
  choixDeLaPage = null
}

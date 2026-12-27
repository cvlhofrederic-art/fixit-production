import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

/**
 * Design du tableau de bord pro (artisan et société BTP), choisi dans « Mon profil » (06/12/2026). Deux par espace :
 * - « final » : la maquette validée le 23/12/2026, dans l'espace de la société BTP seulement ; par défaut pour toutes les
 *   sociétés depuis le 27/12/2026, où elle remplace « nouveau » ;
 * - « nouveau » : le design de la maquette « Vitfix Pro Painel » (menu noir, cartes blanches, accent jaune), par défaut
 *   dans l'espace artisan ;
 * - « retro » : le design V5 d'avant, gardé tel quel (« mode Rétro »), au choix dans les deux espaces.
 *
 * Choix propre au compte connecté, pas à l'appareil : deux comptes qui se partagent une tablette ont chacun le leur.
 * Rangé dans le stockage du navigateur (cleDesignPro), que le miroir user_storage copie sur le serveur : le compte
 * retrouve son design sur ses autres appareils, une fois la restauration du miroir faite (elle le signale par
 * EVENEMENT_STOCKAGE_RESTAURE). Tant que le compte n'est pas connu (chargement du tableau de bord) : design par défaut.
 * Si le stockage est refusé (navigation privée, stockage plein), le choix vaut pour la page ouverte.
 */

export type DesignPro = 'nouveau' | 'retro' | 'final'

/** Espace du tableau de bord : la société BTP et l'artisan n'ont ni les mêmes designs, ni le même par défaut. */
export type EspaceDesign = 'artisan' | 'societe'

/**
 * Début de la clé et designs de chaque espace, celui par défaut en premier. La société a sa propre clé : un choix fait
 * avant le 27/12/2026, quand seuls Nouveau et Rétro lui étaient proposés, ne la retient pas sur un ancien design.
 */
const ESPACES: Readonly<Record<EspaceDesign, { cle: string; designs: readonly [DesignPro, ...DesignPro[]] }>> = {
  artisan: { cle: 'fixit_design_pro_', designs: ['nouveau', 'retro'] },
  societe: { cle: 'fixit_design_societe_', designs: ['final', 'retro'] },
}

/** Espace d'un compte d'après son rôle : tout autre que la société BTP suit l'espace artisan. */
export const espaceDuDesign = (orgRole: string | undefined): EspaceDesign => (orgRole === 'pro_societe' ? 'societe' : 'artisan')

export const designParDefaut = (espace: EspaceDesign): DesignPro => ESPACES[espace].designs[0]

/** Clé du choix d'un compte (identifiant de l'utilisateur connecté) dans un espace. */
export const cleDesignPro = (compte: string, espace: EspaceDesign): string => `${ESPACES[espace].cle}${compte}`

/** Événement de la page qui prévient les composants abonnés (même onglet) d'un changement de design ou de compte. */
const EVENEMENT_DESIGN = 'vitfix:design-pro'

/** Compte connecté, donné par le tableau de bord dès qu'il le connaît (definirCompteDesignPro). */
let compteCourant: string | null = null

/** Choix fait dans cette page quand le stockage l'a refusé : il prime pour ce compte et cet espace tant que la page vit. */
let choixDeLaPage: { compte: string | null; espace: EspaceDesign; design: DesignPro } | null = null

function stockage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    // Accès au stockage refusé par le navigateur (cookies tiers bloqués, iframe) : design par défaut.
    return null
  }
}

/** Compte dont le design s'applique (null : aucun, design par défaut). Prévient la page quand il change. */
export function definirCompteDesignPro(compte: string | null): void {
  const nouveau = compte || null
  if (nouveau === compteCourant) return
  compteCourant = nouveau
  globalThis.dispatchEvent?.(new Event(EVENEMENT_DESIGN))
}

/**
 * Design en vigueur dans un espace : le choix du compte connecté, sinon le design par défaut. Une valeur que l'espace ne
 * propose pas (inconnue, « final » côté artisan, « nouveau » côté société) compte comme absente.
 */
export function lireDesignPro(espace: EspaceDesign): DesignPro {
  const parDefaut = designParDefaut(espace)
  if (choixDeLaPage?.compte === compteCourant && choixDeLaPage.espace === espace) return choixDeLaPage.design
  if (!compteCourant) return parDefaut
  let valeur: string | null = null
  try {
    valeur = stockage()?.getItem(cleDesignPro(compteCourant, espace)) ?? null
  } catch {
    // Lecture refusée : design par défaut.
    valeur = null
  }
  return ESPACES[espace].designs.find((design) => design === valeur) ?? parDefaut
}

/**
 * Enregistre le design choisi pour le compte connecté et prévient la page. Rend false si rien n'a pu être enregistré
 * (stockage refusé, compte pas encore connu) : le design change quand même dans la page ouverte, mais ne sera pas
 * retrouvé au prochain chargement.
 */
export function enregistrerDesignPro(design: DesignPro, espace: EspaceDesign): boolean {
  const compte = compteCourant
  let enregistre = false
  if (compte) {
    try {
      const zone = stockage()
      if (zone) {
        zone.setItem(cleDesignPro(compte, espace), design)
        enregistre = true
      }
    } catch {
      // Stockage plein ou refusé : le choix est gardé pour la page ouverte (choixDeLaPage).
      enregistre = false
    }
  }
  choixDeLaPage = enregistre ? null : { compte, espace, design }
  globalThis.dispatchEvent?.(new Event(EVENEMENT_DESIGN))
  return enregistre
}

/** Cette clé du stockage porte-t-elle le choix du compte connecté, dans l'un ou l'autre espace ? */
const estCleDuCompte = (cle: string): boolean =>
  compteCourant !== null && [cleDesignPro(compteCourant, 'societe'), cleDesignPro(compteCourant, 'artisan')].includes(cle)

/**
 * Abonnement pour useSyncExternalStore : changement dans cette page (choix, compte), dans un autre onglet, ou valeurs
 * rapportées du serveur par le miroir. Un choix gardé pour la page cède devant celui d'un autre onglet, pas devant la
 * restauration (qui rapporte ce que le serveur avait avant).
 */
export function abonnerDesignPro(rappel: () => void): () => void {
  const surStockage = (e: StorageEvent) => {
    // Seulement le choix du compte connecté, ou le stockage vidé (clé nulle).
    if (e.key !== null && !estCleDuCompte(e.key)) return
    choixDeLaPage = null
    rappel()
  }
  globalThis.addEventListener?.('storage', surStockage)
  globalThis.addEventListener?.(EVENEMENT_DESIGN, rappel)
  globalThis.addEventListener?.(EVENEMENT_STOCKAGE_RESTAURE, rappel)
  return () => {
    globalThis.removeEventListener?.('storage', surStockage)
    globalThis.removeEventListener?.(EVENEMENT_DESIGN, rappel)
    globalThis.removeEventListener?.(EVENEMENT_STOCKAGE_RESTAURE, rappel)
  }
}

/** Remet l'état de la page à zéro (tests) : ni compte connu, ni choix gardé. */
export function oublierChoixDeLaPage(): void {
  choixDeLaPage = null
  compteCourant = null
}

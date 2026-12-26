import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

/**
 * Design du tableau de bord pro (artisan et société BTP), choisi dans « Mon profil » (06/12/2026) :
 * - « nouveau » : le design de la maquette « Vitfix Pro Painel » (menu noir, cartes blanches, accent jaune),
 *   par défaut ;
 * - « retro » : le design V5 d'avant, gardé tel quel (« mode Rétro ») ;
 * - « final » : la maquette validée le 23/12/2026, intégrée écran par écran dans la société BTP. Réservé au super admin
 *   tant que Frédéric n'a pas donné son feu vert (designFinalPermis) ; ailleurs, ce choix vaut « nouveau ».
 *
 * Choix propre au compte connecté, pas à l'appareil : deux comptes qui se partagent une tablette ont chacun le leur.
 * Rangé dans le stockage du navigateur sous `fixit_design_pro_<compte>`, que le miroir user_storage copie sur le
 * serveur : le compte retrouve son design sur ses autres appareils, une fois la restauration du miroir faite (elle le
 * signale par EVENEMENT_STOCKAGE_RESTAURE). Tant que le compte n'est pas connu (chargement du tableau de bord) : design
 * par défaut. Si le stockage est refusé (navigation privée, stockage plein), le choix vaut pour la page ouverte.
 */

export type DesignPro = 'nouveau' | 'retro' | 'final'

export const DESIGN_PRO_PAR_DEFAUT: DesignPro = 'nouveau'

const DESIGNS_CONNUS: ReadonlySet<string> = new Set<DesignPro>(['nouveau', 'retro', 'final'])
const estDesignConnu = (valeur: string | null): valeur is DesignPro => valeur !== null && DESIGNS_CONNUS.has(valeur)

/** Le design final n'existe que pour la société BTP et, jusqu'au feu vert de Frédéric, que pour le super admin. */
export function designFinalPermis(orgRole: string | undefined, superAdmin: boolean): boolean {
  return orgRole === 'pro_societe' && superAdmin
}

/** Design réellement affiché : « final » vaut « nouveau » là où il n'est pas permis (espace artisan, autre compte). */
export function designAffiche(choix: DesignPro, finalPermis: boolean): DesignPro {
  return choix === 'final' && !finalPermis ? DESIGN_PRO_PAR_DEFAUT : choix
}

/** Clé du choix d'un compte (identifiant de l'utilisateur connecté). */
export const cleDesignPro = (compte: string): string => `fixit_design_pro_${compte}`

/** Événement de la page qui prévient les composants abonnés (même onglet) d'un changement de design ou de compte. */
const EVENEMENT_DESIGN = 'vitfix:design-pro'

/** Compte connecté, donné par le tableau de bord dès qu'il le connaît (definirCompteDesignPro). */
let compteCourant: string | null = null

/** Choix fait dans cette page quand le stockage l'a refusé : il prime pour ce compte tant que la page vit. */
let choixDeLaPage: { compte: string | null; design: DesignPro } | null = null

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
 * Design en vigueur : le choix du compte connecté, sinon le design par défaut (toute valeur inconnue compte comme
 * absente).
 */
export function lireDesignPro(): DesignPro {
  if (choixDeLaPage && choixDeLaPage.compte === compteCourant) return choixDeLaPage.design
  if (!compteCourant) return DESIGN_PRO_PAR_DEFAUT
  let valeur: string | null = null
  try {
    valeur = stockage()?.getItem(cleDesignPro(compteCourant)) ?? null
  } catch {
    // Lecture refusée : design par défaut.
    valeur = null
  }
  return estDesignConnu(valeur) ? valeur : DESIGN_PRO_PAR_DEFAUT
}

/**
 * Enregistre le design choisi pour le compte connecté et prévient la page. Rend false si rien n'a pu être enregistré
 * (stockage refusé, compte pas encore connu) : le design change quand même dans la page ouverte, mais ne sera pas
 * retrouvé au prochain chargement.
 */
export function enregistrerDesignPro(design: DesignPro): boolean {
  const compte = compteCourant
  let enregistre = false
  if (compte) {
    try {
      const zone = stockage()
      if (zone) {
        zone.setItem(cleDesignPro(compte), design)
        enregistre = true
      }
    } catch {
      // Stockage plein ou refusé : le choix est gardé pour la page ouverte (choixDeLaPage).
      enregistre = false
    }
  }
  choixDeLaPage = enregistre ? null : { compte, design }
  globalThis.dispatchEvent?.(new Event(EVENEMENT_DESIGN))
  return enregistre
}

/**
 * Abonnement pour useSyncExternalStore : changement dans cette page (choix, compte), dans un autre onglet, ou valeurs
 * rapportées du serveur par le miroir. Un choix gardé pour la page cède devant celui d'un autre onglet, pas devant la
 * restauration (qui rapporte ce que le serveur avait avant).
 */
export function abonnerDesignPro(rappel: () => void): () => void {
  const surStockage = (e: StorageEvent) => {
    // Seulement le choix du compte connecté, ou le stockage vidé (clé nulle).
    if (e.key !== null && (compteCourant === null || e.key !== cleDesignPro(compteCourant))) return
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

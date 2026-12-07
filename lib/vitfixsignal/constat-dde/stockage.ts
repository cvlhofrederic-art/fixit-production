// ── Vitfix Signal — constat amiable dégât des eaux : enregistrement local des réponses ───────────────────────────
//
// Relecture juridique du 07/12/2026 (conditions 5, 6 et 10) et décision du même jour :
//   - les réponses restent sur l'appareil (localStorage), jamais envoyées ni synchronisées ;
//   - clé propre à l'outil, JAMAIS préfixée « fixit_ » : ce préfixe est recopié vers le serveur par le miroir de
//     stockage (lib/storage-sync.ts) ;
//   - effacement automatique après 30 jours sans modification (annoncé à l'écran), contrôlé à chaque ouverture de la
//     page du QR code ; bouton « Effacer mes réponses » à chaque étape : plus aucune clé de l'outil ensuite ;
//   - un seul constat en cours par appareil, lié au QR code d'où il a été commencé : ouvert depuis un autre QR code, il
//     n'est pas repris (l'adresse pré-remplie serait celle d'un autre immeuble) ;
//   - les signatures ne sont PAS enregistrées (elles restent dans la page ouverte) : une image de signature ne doit pas
//     traîner sur un téléphone partagé ;
//   - aucune erreur de stockage ne porte de valeur saisie : les fonctions rendent vrai, faux ou null, sans rien écrire
//     dans la console.

import { nettoyerValeursConstatDde, type ValeursConstatDde } from '@/lib/vitfixsignal/constat-dde/formulaire'

/** Préfixe de toutes les clés de l'outil (effacement : tout ce qui commence par lui). */
export const PREFIXE_CLES_CONSTAT_DDE = 'vitfixsignal.constat-dde.'
export const CLE_BROUILLON_CONSTAT_DDE = `${PREFIXE_CLES_CONSTAT_DDE}v1`
/** Jours sans modification après lesquels les réponses sont effacées. */
export const DUREE_CONSTAT_DDE_JOURS = 30
const DUREE_MS = DUREE_CONSTAT_DDE_JOURS * 24 * 60 * 60 * 1000

export interface BrouillonConstatDde {
  /** Jeton du QR code d'où le constat a été commencé (déjà dans l'adresse de la page ; jamais dans le document). */
  jeton: string
  /** Index de l'étape affichée. */
  etape: number
  /** Dernière modification (millisecondes). */
  modifieLe: number
  valeurs: ValeursConstatDde
}

function stockages(): Storage[] {
  if (typeof window === 'undefined') return []
  const liste: Storage[] = []
  for (const nom of ['localStorage', 'sessionStorage'] as const) {
    try {
      liste.push(window[nom])
    } catch {
      // Stockage refusé par le navigateur (navigation privée, réglage) : il n'y a rien à lire ni à effacer là.
      continue
    }
  }
  return liste
}

function retirerCles(stockage: Storage): void {
  const cles: string[] = []
  for (let i = 0; i < stockage.length; i++) {
    const cle = stockage.key(i)
    if (cle?.startsWith(PREFIXE_CLES_CONSTAT_DDE)) cles.push(cle)
  }
  for (const cle of cles) stockage.removeItem(cle)
}

/** Efface tout ce que l'outil a enregistré sur l'appareil. Faux si un stockage a refusé l'effacement. */
export function effacerConstatDde(): boolean {
  let complet = true
  for (const stockage of stockages()) {
    try {
      retirerCles(stockage)
    } catch {
      complet = false
    }
  }
  return complet
}

function lireBrut(maintenant: number): BrouillonConstatDde | null {
  let texte: string | null
  try {
    texte = window.localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE)
  } catch {
    return null
  }
  if (texte === null) return null
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    // Contenu illisible : il ne sert plus à rien et ne doit pas rester.
    effacerConstatDde()
    return null
  }
  const b = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
  const modifieLe = typeof b.modifieLe === 'number' && Number.isFinite(b.modifieLe) ? b.modifieLe : 0
  if (typeof b.jeton !== 'string' || modifieLe <= 0 || maintenant - modifieLe > DUREE_MS) {
    effacerConstatDde()
    return null
  }
  const etape = typeof b.etape === 'number' && Number.isInteger(b.etape) && b.etape >= 0 ? b.etape : 0
  return { jeton: b.jeton, etape, modifieLe, valeurs: nettoyerValeursConstatDde(b.valeurs) }
}

/**
 * Efface les réponses restées plus de 30 jours sans modification (ou illisibles). À appeler à l'ouverture de la page
 * du QR code. Vrai s'il reste un constat en cours sur l'appareil.
 */
export function purgerConstatDdePerime(maintenant: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false
  return lireBrut(maintenant) !== null
}

/** Constat en cours pour ce QR code ; null : aucun, périmé (effacé), illisible (effacé) ou commencé depuis un autre QR code. */
export function lireBrouillonConstatDde(jeton: string, maintenant: number = Date.now()): BrouillonConstatDde | null {
  if (typeof window === 'undefined') return null
  const brouillon = lireBrut(maintenant)
  return brouillon && brouillon.jeton === jeton ? brouillon : null
}

/** Enregistre les réponses sur l'appareil. Faux si le navigateur refuse (stockage plein ou interdit). */
export function enregistrerBrouillonConstatDde(
  brouillon: Readonly<Pick<BrouillonConstatDde, 'jeton' | 'etape' | 'valeurs'>>, maintenant: number = Date.now(),
): boolean {
  if (typeof window === 'undefined') return false
  try {
    const contenu: BrouillonConstatDde = { jeton: brouillon.jeton, etape: brouillon.etape, modifieLe: maintenant, valeurs: brouillon.valeurs }
    window.localStorage.setItem(CLE_BROUILLON_CONSTAT_DDE, JSON.stringify(contenu))
    return true
  } catch {
    return false
  }
}

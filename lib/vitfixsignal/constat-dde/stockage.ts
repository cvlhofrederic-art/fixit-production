// ── Vitfix Signal — constat amiable dégât des eaux : enregistrement local des réponses ───────────────────────────
//
// Relecture juridique du 07/12/2026 (conditions 5, 6 et 10), décision du même jour, corrections du 08/12/2026 :
//   - les réponses restent sur l'appareil (localStorage), jamais envoyées ni synchronisées ;
//   - clés propres à l'outil, JAMAIS préfixées « fixit_ » : ce préfixe est recopié vers le serveur par le miroir de
//     stockage (lib/storage-sync.ts) ;
//   - UN constat par QR code (clé par jeton), trois au plus sur l'appareil : le constat d'un immeuble n'écrase pas
//     celui d'un autre, et n'est jamais repris depuis un autre QR code (l'adresse pré-remplie serait celle d'un autre
//     immeuble) ; un quatrième remplace le plus ancien ;
//   - chaque constat est gardé 30 jours AU PLUS après la dernière MODIFICATION d'une réponse : changer d'étape ou
//     reprendre le constat ne repousse pas ce délai. La purge n'a lieu qu'à l'ouverture d'une page de signalement
//     (AppSignalementQr), jamais ailleurs sur le site : passé le délai, les réponses restent donc sur l'appareil jusqu'à
//     cette ouverture — les textes d'écran le disent — et le navigateur peut les effacer plus tôt de lui-même ;
//   - « Effacer mes réponses » efface le constat du QR code ouvert : plus aucune clé pour lui ensuite ;
//   - les signatures ne sont PAS enregistrées (elles restent dans la page ouverte) : une image de signature ne doit pas
//     traîner sur un téléphone partagé ;
//   - aucune erreur de stockage ne porte de valeur saisie : les fonctions rendent vrai, faux ou null, sans rien écrire
//     dans la console.

import { nettoyerValeursConstatDde, type ValeursConstatDde } from '@/lib/vitfixsignal/constat-dde/formulaire'

/** Préfixe de toutes les clés de l'outil. */
export const PREFIXE_CLES_CONSTAT_DDE = 'vitfixsignal.constat-dde.'
/** Préfixe des constats en cours : suivi du jeton du QR code. */
const PREFIXE_BROUILLONS = `${PREFIXE_CLES_CONSTAT_DDE}v2.`
/** Clé du constat en cours d'un QR code. */
export const cleBrouillonConstatDde = (jeton: string): string => `${PREFIXE_BROUILLONS}${jeton}`
/** Constats gardés sur un appareil, au plus (un par QR code). */
export const NB_MAX_CONSTATS_DDE = 3
/** Jours après la dernière modification au-delà desquels les réponses ne sont plus gardées. */
export const DUREE_CONSTAT_DDE_JOURS = 30
const DUREE_MS = DUREE_CONSTAT_DDE_JOURS * 24 * 60 * 60 * 1000

export interface BrouillonConstatDde {
  /** Jeton du QR code d'où le constat a été commencé (déjà dans l'adresse de la page ; jamais dans le document). */
  jeton: string
  /** Index de l'étape affichée. */
  etape: number
  /** Dernière modification d'une réponse (millisecondes). */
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

/** Clés de l'outil dans un stockage. */
function clesOutil(stockage: Storage): string[] {
  const cles: string[] = []
  for (let i = 0; i < stockage.length; i++) {
    const cle = stockage.key(i)
    if (cle?.startsWith(PREFIXE_CLES_CONSTAT_DDE)) cles.push(cle)
  }
  return cles
}

/** Retire une clé ; faux si le stockage refuse. */
function retirer(stockage: Storage, cle: string): boolean {
  try {
    stockage.removeItem(cle)
    return true
  } catch {
    return false
  }
}

/** Efface le constat de ce QR code de l'appareil. Faux si un stockage a refusé l'effacement. */
export function effacerConstatDde(jeton: string): boolean {
  let complet = true
  for (const stockage of stockages()) {
    if (!retirer(stockage, cleBrouillonConstatDde(jeton))) complet = false
  }
  return complet
}

/** Constat rangé sous cette clé ; null (et clé retirée) s'il est illisible, incomplet, d'un autre QR code ou périmé. */
function lireCle(stockage: Storage, cle: string, maintenant: number): BrouillonConstatDde | null {
  let texte: string | null
  try {
    texte = stockage.getItem(cle)
  } catch {
    return null
  }
  if (texte === null) return null
  let brut: unknown = null
  try {
    brut = JSON.parse(texte)
  } catch {
    // Contenu illisible : il ne sert plus à rien et ne doit pas rester (retiré plus bas).
    brut = null
  }
  const b = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
  const modifieLe = typeof b.modifieLe === 'number' && Number.isFinite(b.modifieLe) ? b.modifieLe : 0
  if (typeof b.jeton !== 'string' || cleBrouillonConstatDde(b.jeton) !== cle || modifieLe <= 0 || maintenant - modifieLe > DUREE_MS) {
    retirer(stockage, cle)
    return null
  }
  const etape = typeof b.etape === 'number' && Number.isInteger(b.etape) && b.etape >= 0 ? b.etape : 0
  return { jeton: b.jeton, etape, modifieLe, valeurs: nettoyerValeursConstatDde(b.valeurs) }
}

function stockageLocal(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * Retire de l'appareil les constats gardés depuis plus de 30 jours sans modification, et toute clé de l'outil qui n'est
 * pas un constat lisible. Appelée à l'ouverture d'une page de signalement, et seulement là. Vrai s'il reste au moins un
 * constat en cours sur l'appareil.
 */
export function purgerConstatDdePerime(maintenant: number = Date.now()): boolean {
  let reste = false
  for (const stockage of stockages()) {
    let cles: string[]
    try {
      cles = clesOutil(stockage)
    } catch {
      continue
    }
    for (const cle of cles) {
      // Les constats ne vivent que dans localStorage, sous leur préfixe : tout le reste est retiré.
      const constat = stockage === stockageLocal() && cle.startsWith(PREFIXE_BROUILLONS)
      if (!constat) retirer(stockage, cle)
      else if (lireCle(stockage, cle, maintenant) !== null) reste = true
    }
  }
  return reste
}

/** Constat en cours pour ce QR code ; null : aucun, périmé (effacé) ou illisible (effacé). */
export function lireBrouillonConstatDde(jeton: string, maintenant: number = Date.now()): BrouillonConstatDde | null {
  const stockage = stockageLocal()
  return stockage ? lireCle(stockage, cleBrouillonConstatDde(jeton), maintenant) : null
}

/** Fait de la place pour un constat de plus : au-delà de la limite, le plus ancien (dernière modification) est retiré. */
function evincerLesPlusAnciens(stockage: Storage, cle: string, maintenant: number): void {
  const autres = clesOutil(stockage)
    .filter((c) => c !== cle && c.startsWith(PREFIXE_BROUILLONS))
    .map((c) => ({ cle: c, modifieLe: lireCle(stockage, c, maintenant)?.modifieLe ?? null }))
    .filter((a): a is { cle: string; modifieLe: number } => a.modifieLe !== null)
    .sort((a, b) => a.modifieLe - b.modifieLe)
  while (autres.length > NB_MAX_CONSTATS_DDE - 1) {
    const ancien = autres.shift()
    if (ancien) retirer(stockage, ancien.cle)
  }
}

/**
 * Enregistre les réponses sur l'appareil après la MODIFICATION d'une réponse : c'est elle qui date le constat. Faux si
 * le navigateur refuse (stockage plein ou interdit).
 */
export function enregistrerBrouillonConstatDde(
  brouillon: Readonly<Pick<BrouillonConstatDde, 'jeton' | 'etape' | 'valeurs'>>, maintenant: number = Date.now(),
): boolean {
  const stockage = stockageLocal()
  if (!stockage) return false
  try {
    const cle = cleBrouillonConstatDde(brouillon.jeton)
    evincerLesPlusAnciens(stockage, cle, maintenant)
    const contenu: BrouillonConstatDde = { jeton: brouillon.jeton, etape: brouillon.etape, modifieLe: maintenant, valeurs: brouillon.valeurs }
    stockage.setItem(cle, JSON.stringify(contenu))
    return true
  } catch {
    return false
  }
}

/**
 * Garde l'étape affichée, SANS toucher à la date de modification : changer d'étape ou reprendre un constat ne repousse
 * pas son effacement. Sans constat enregistré (aucune réponse modifiée, ou constat périmé), rien n'est créé. Faux si le
 * navigateur refuse l'écriture.
 */
export function enregistrerEtapeConstatDde(jeton: string, etape: number, maintenant: number = Date.now()): boolean {
  const stockage = stockageLocal()
  if (!stockage) return false
  try {
    const cle = cleBrouillonConstatDde(jeton)
    const brouillon = lireCle(stockage, cle, maintenant)
    if (brouillon) stockage.setItem(cle, JSON.stringify({ ...brouillon, etape }))
    return true
  } catch {
    return false
  }
}

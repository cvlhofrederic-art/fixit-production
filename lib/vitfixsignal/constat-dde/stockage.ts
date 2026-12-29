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
//   - format Signal'Eau (plan du 09/12/2026, tâche 11) : les réponses sont celles du modèle de questions Signal'Eau, avec la
//     preuve de signalement (qui permet de créer un lien ou de demander un devis sans nouveau signalement) et le lien
//     d'invitation en cours ; un brouillon de l'ancien questionnaire est lu comme absent puis effacé ;
//   - constat commencé = une origine CONNUE (constatDdeCommence) ; seul un constat commencé est proposé à la reprise. À
//     l'ouverture de l'outil, la preuve de signalement n'est écrite que dans un constat commencé de ce QR code
//     (garderPreuveConstatDde), sans changer sa date de modification ; sinon rien n'est écrit, et la preuve part avec la
//     première réponse. Un brouillon sans origine connue (version précédente de l'outil, donnée altérée) ne prend
//     jamais la place d'un constat commencé : pour faire de la place, il est retiré en premier (corrections du
//     10/12/2026) ;
//   - les signatures ne sont PAS enregistrées (elles restent dans la page ouverte) : une image de signature ne doit pas
//     traîner sur un téléphone partagé ;
//   - aucune erreur de stockage ne porte de valeur saisie : les fonctions rendent vrai, faux ou null, sans rien écrire
//     dans la console ;
//   - constat retiré de l'appareil par la purge, une lecture ou le manque de place, alors que son lien d'invitation
//     court encore (le lien est créé après la dernière modification : il expire plus tard) : ce lien est annulé au mieux
//     (annulation-lien.ts), sinon la réponse de l'invité resterait en ligne sans plus personne pour la lire ni l'annuler
//     (audit de sécurité du lot 2, B2).

import {
  FORMAT_JETON_LIEN_CONSTAT, FORMAT_PREUVE_CONSTAT_QR, ROLES_LIEN_CONSTAT, estOrigineSignalEau, reponseSignatureOuPhoto,
  type RoleLienConstatQr,
} from '@/lib/vitfixsignal/constat-dde/formes'
// Module sans import, lui aussi : il n'ajoute ni zod ni les règles des liens au paquet de la page du QR code.
import { annulerLienConstatQr } from '@/lib/vitfixsignal/constat-dde/annulation-lien'
// Type seul : le modèle Signal'Eau n'entre pas dans le paquet de la page du QR code (garde :
// tests/lib/vitfixsignal-constat-dde-formes.test.ts).
import type { ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'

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

/** Format des brouillons Signal'Eau : tout autre brouillon est celui de l'ancien questionnaire. */
export const FORMAT_BROUILLON_CONSTAT_DDE = 'signaleau-1'

/** Lien d'invitation en cours pour l'autre partie (jeton : celui du lien, 64 hex ; null pour le syndic, invité par e-mail). */
export interface LienBrouillonConstatDde {
  id: string
  /** Clé de suivi du lien (64 hex). */
  suivi: string
  role: RoleLienConstatQr
  partie: 'A' | 'B'
  jeton: string | null
  creeLe: string
  expireLe: string
  /**
   * Empreinte de ce que la personne invitée voit (empreintePourLien, liens.ts), posée à la création du lien (tâche 14,
   * tour 2) : sa signature n'est importée que si le constat en est encore là. Absente d'un brouillon d'avant : la
   * signature n'est pas importée.
   */
  empreinte?: string
}

export interface BrouillonConstatDde {
  format: typeof FORMAT_BROUILLON_CONSTAT_DDE
  /** Jeton du QR code d'où le constat a été commencé (déjà dans l'adresse de la page ; jamais dans le document). */
  jeton: string
  /** Index de l'étape affichée. */
  etape: number
  /** Dernière modification d'une réponse (millisecondes). */
  modifieLe: number
  valeurs: ValeursSignalEau
  /** Preuve de signalement reçue au dépôt du signalement (encore valable ou non : la reprise en décide) ; null : aucune. */
  preuve: string | null
  /** Lien d'invitation en cours ; null : aucun. */
  lien: LienBrouillonConstatDde | null
}

/**
 * Réponses sans aucune signature ni photo : règle de l'instantané d'un lien (reponseSignatureOuPhoto, formes.ts) ; une
 * liste qui porte un fichier embarqué n'est pas gardée. Ne modifie pas l'original ; Object.fromEntries pose chaque clé
 * comme une propriété propre (une clé « __proto__ » ne change pas le prototype de l'objet rendu).
 */
const sansSignatures = (valeurs: ValeursSignalEau): ValeursSignalEau =>
  Object.fromEntries(Object.entries(valeurs).filter(([cle, valeur]) => !reponseSignatureOuPhoto(cle, valeur)))

/** Réponses lues : valeurs de forme string, boolean ou liste de strings seulement ; null sinon. */
function lireValeurs(brut: unknown): ValeursSignalEau | null {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return null
  const entrees = Object.entries(brut as Record<string, unknown>)
  for (const [, valeur] of entrees) {
    const bon = typeof valeur === 'string' || typeof valeur === 'boolean' || (Array.isArray(valeur) && valeur.every((v) => typeof v === 'string'))
    if (!bon) return null
  }
  return sansSignatures(brut as ValeursSignalEau)
}

const dateLisible = (valeur: unknown): valeur is string => typeof valeur === 'string' && valeur !== '' && Number.isFinite(Date.parse(valeur))

/** Lien lu ; undefined : forme inattendue. */
function lireLien(brut: unknown): LienBrouillonConstatDde | null | undefined {
  if (brut === null) return null
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return undefined
  const l = brut as Record<string, unknown>
  const role = ROLES_LIEN_CONSTAT.find((r) => r === l.role)
  const partie = l.partie === 'A' || l.partie === 'B' ? l.partie : null
  const jetonBon = role === 'syndic' ? l.jeton === null : typeof l.jeton === 'string' && FORMAT_JETON_LIEN_CONSTAT.test(l.jeton)
  if (
    typeof l.id !== 'string' || l.id === '' || typeof l.suivi !== 'string' || !FORMAT_JETON_LIEN_CONSTAT.test(l.suivi) ||
    !role || !partie || !jetonBon || !dateLisible(l.creeLe) || !dateLisible(l.expireLe)
  ) return undefined
  const lien: LienBrouillonConstatDde = { id: l.id, suivi: l.suivi, role, partie, jeton: l.jeton as string | null, creeLe: l.creeLe, expireLe: l.expireLe }
  // Empreinte d'une autre forme (ou absente) : oubliée sans perdre le constat ; la signature de l'invité ne sera pas importée.
  return typeof l.empreinte === 'string' && l.empreinte !== '' ? { ...lien, empreinte: l.empreinte } : lien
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

/**
 * Retire un constat de l'appareil sans que la personne l'ait demandé (périmé, mal formé, manque de place) ; si son lien
 * d'invitation (`lienBrut`, tel que stocké) se lit et court encore, il est annulé au mieux : sans réponse attendue, sans
 * rien dire à l'écran. Un stockage qui refuse le retrait garde le constat : son lien n'est pas annulé.
 * La requête d'annulation ne part pas d'ici même, mais juste après (correction du tour 1 de la tâche 16, S5) : l'outil
 * lit le constat pendant son rendu (état initial), et une requête n'a pas à partir d'un rendu. Le constat, lui, est
 * retiré tout de suite : une lecture refaite aussitôt (rendu refait) ne trouve plus rien, donc n'annule pas deux fois.
 */
function retirerConstat(stockage: Storage, cle: string, lienBrut: unknown, maintenant: number): void {
  if (!retirer(stockage, cle)) return
  const lien = lireLien(lienBrut)
  if (lien) annulerAuMieux(lien, maintenant)
}

/**
 * Annule au mieux, juste après (jamais pendant un rendu), un lien qui court encore et dont l'appareil perd la clé de
 * suivi : sans réponse attendue, sans rien dire à l'écran.
 */
function annulerAuMieux(lien: LienBrouillonConstatDde, maintenant: number): void {
  if (Date.parse(lien.expireLe) > maintenant) void Promise.resolve().then(() => annulerLienConstatQr(lien.id, lien.suivi))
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
  const lu = examinerCle(stockage, cle, maintenant)
  if (lu.brouillon === null && lu.aRetirer) retirerConstat(stockage, cle, lu.lienBrut, maintenant)
  return lu.brouillon
}

/** Ce qu'il y a sous une clé : un constat lisible ; sinon rien, ou un contenu à retirer (avec son lien, tel que stocké). */
type ContenuCle = { brouillon: BrouillonConstatDde } | { brouillon: null; aRetirer: boolean; lienBrut: unknown }

/**
 * Lit le constat rangé sous cette clé SANS rien retirer ni annuler : illisible, incomplet, d'un autre QR code ou périmé,
 * il est seulement dit « à retirer ». lireCle le retire ; l'enregistrement d'une réponse, lui, le remplace.
 */
function examinerCle(stockage: Storage, cle: string, maintenant: number): ContenuCle {
  const rien: ContenuCle = { brouillon: null, aRetirer: false, lienBrut: null }
  let texte: string | null
  try {
    texte = stockage.getItem(cle)
  } catch {
    return rien
  }
  if (texte === null) return rien
  let brut: unknown = null
  try {
    brut = JSON.parse(texte)
  } catch {
    // Contenu illisible : il ne sert plus à rien et ne doit pas rester (dit « à retirer » plus bas).
    brut = null
  }
  const b = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
  const modifieLe = typeof b.modifieLe === 'number' && Number.isFinite(b.modifieLe) ? b.modifieLe : 0
  const aRetirer: ContenuCle = { brouillon: null, aRetirer: true, lienBrut: b.lien }
  if (typeof b.jeton !== 'string' || cleBrouillonConstatDde(b.jeton) !== cle || modifieLe <= 0 || maintenant - modifieLe > DUREE_MS) return aRetirer
  const valeurs = b.format === FORMAT_BROUILLON_CONSTAT_DDE ? lireValeurs(b.valeurs) : null
  const preuve = typeof b.preuve === 'string' && FORMAT_PREUVE_CONSTAT_QR.test(b.preuve) ? b.preuve : b.preuve === null ? null : undefined
  const lien = lireLien(b.lien)
  if (!valeurs || preuve === undefined || lien === undefined) return aRetirer
  const etape = typeof b.etape === 'number' && Number.isInteger(b.etape) && b.etape >= 0 ? b.etape : 0
  return { brouillon: { format: FORMAT_BROUILLON_CONSTAT_DDE, jeton: b.jeton, etape, modifieLe, valeurs, preuve, lien } }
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

/** Constat commencé : une origine connue choisie (« D'où vient l'eau ? »). */
const commence = (brouillon: BrouillonConstatDde | null): boolean => estOrigineSignalEau(brouillon?.valeurs.origin)

/**
 * Constat commencé pour ce QR code : une origine connue. Un brouillon sans origine, ou dont l'origine n'est pas l'une de
 * celles de l'outil (donnée altérée), n'en est pas un : la page ne propose pas de le reprendre.
 */
export function constatDdeCommence(jeton: string, maintenant: number = Date.now()): boolean {
  return commence(lireBrouillonConstatDde(jeton, maintenant))
}

/**
 * Fait de la place pour un constat de plus : au-delà de la limite, les brouillons sans origine connue partent d'abord
 * (ils ne prennent jamais la place d'un constat commencé), puis les plus anciens (dernière modification).
 */
function evincerLesPlusAnciens(stockage: Storage, cle: string, maintenant: number): void {
  const autres = clesOutil(stockage)
    .filter((c) => c !== cle && c.startsWith(PREFIXE_BROUILLONS))
    .map((c) => ({ cle: c, brouillon: lireCle(stockage, c, maintenant) }))
    .filter((a): a is { cle: string; brouillon: BrouillonConstatDde } => a.brouillon !== null)
    .map(({ cle: c, brouillon }) => ({ cle: c, commence: commence(brouillon), modifieLe: brouillon.modifieLe, lien: brouillon.lien }))
    .sort((a, b) => Number(a.commence) - Number(b.commence) || a.modifieLe - b.modifieLe)
  while (autres.length > NB_MAX_CONSTATS_DDE - 1) {
    const ancien = autres.shift()
    if (ancien) retirerConstat(stockage, ancien.cle, ancien.lien, maintenant)
  }
}

/**
 * Ce qu'une réponse modifiée enregistre. La preuve et le lien ne se donnent que pour être POSÉS : ni l'un ni l'autre
 * n'accepte `null`. Sans eux, ceux qui sont déjà gardés sur l'appareil restent (revue finale de la branche, I1) ; un
 * lien ne s'oublie que par oublierLienConstatDde, qui le nomme, et une preuve qu'avec tout le constat (effacerConstatDde).
 * `lienConnu` et `preuveConnue` : ceux que la page qui enregistre connaît (null : aucun). Ce n'est qu'un REPLI, pris
 * seulement quand rien de lisible n'est gardé sur l'appareil (constat périmé, illisible ou évincé pendant que la page
 * est restée ouverte) ; un constat gardé lisible l'emporte toujours, lien oublié compris (dernier commit de la revue
 * finale, N1).
 */
export type BrouillonAEnregistrerConstatDde = Readonly<
  Pick<BrouillonConstatDde, 'jeton' | 'etape' | 'valeurs'> & {
    preuve?: string
    lien?: LienBrouillonConstatDde
    preuveConnue?: string | null
    lienConnu?: LienBrouillonConstatDde | null
  }
>

/**
 * Enregistre les réponses sur l'appareil après la MODIFICATION d'une réponse : c'est elle qui date le constat. Faux si
 * le navigateur refuse (stockage plein ou interdit).
 * La preuve et le lien que l'appelant ne donne pas sont ceux du constat déjà gardé, relu ici (I1, deux onglets : la page
 * qui enregistre peut ne pas connaître le lien créé depuis par une autre page ouverte sur le même constat ; son
 * identifiant et sa clé de suivi ne vivent que là, et sans eux plus personne ne peut lire la réponse de l'invité ni
 * annuler le lien). Un constat gardé périmé ou illisible ne donne rien : la réponse enregistrée le remplace, avec le
 * lien et la preuve que la page connaît (lienConnu, preuveConnue), s'il y en a ; son propre lien, s'il court encore et
 * n'est pas celui qui est écrit, est annulé au mieux (sa clé de suivi est perdue). Rien n'est retiré ni annulé si le
 * navigateur refuse l'écriture.
 */
export function enregistrerBrouillonConstatDde(brouillon: BrouillonAEnregistrerConstatDde, maintenant: number = Date.now()): boolean {
  const stockage = stockageLocal()
  if (!stockage) return false
  try {
    const cle = cleBrouillonConstatDde(brouillon.jeton)
    evincerLesPlusAnciens(stockage, cle, maintenant)
    const lu = examinerCle(stockage, cle, maintenant)
    const garde = lu.brouillon
    const contenu: BrouillonConstatDde = {
      format: FORMAT_BROUILLON_CONSTAT_DDE, jeton: brouillon.jeton, etape: brouillon.etape, modifieLe: maintenant,
      valeurs: sansSignatures(brouillon.valeurs),
      preuve: brouillon.preuve ?? (garde ? garde.preuve : brouillon.preuveConnue ?? null),
      lien: brouillon.lien ?? (garde ? garde.lien : brouillon.lienConnu ?? null),
    }
    stockage.setItem(cle, JSON.stringify(contenu))
    // Constat périmé ou illisible remplacé : son lien, s'il n'est pas celui qui vient d'être écrit, n'a plus de clé.
    const remplace = lu.brouillon === null && lu.aRetirer ? lireLien(lu.lienBrut) : null
    if (remplace && remplace.id !== contenu.lien?.id) annulerAuMieux(remplace, maintenant)
    return true
  } catch {
    return false
  }
}

/**
 * Garde la preuve de signalement dans le constat COMMENCÉ de ce QR code (constat repris qui reçoit une nouvelle preuve),
 * à l'ouverture de l'outil, SANS toucher à sa date de modification, ses réponses, son étape ni son lien. Sans constat
 * commencé, rien n'est écrit : la preuve attend la première réponse (aucun brouillon vide, aucune place prise). Vrai si
 * la preuve est gardée ; faux sinon, ou si le navigateur refuse l'écriture (rien n'est retiré).
 */
export function garderPreuveConstatDde(jeton: string, preuve: string, maintenant: number = Date.now()): boolean {
  const stockage = stockageLocal()
  if (!stockage) return false
  try {
    const cle = cleBrouillonConstatDde(jeton)
    const garde = lireCle(stockage, cle, maintenant)
    if (!garde || !commence(garde)) return false
    if (garde.preuve !== preuve) stockage.setItem(cle, JSON.stringify({ ...garde, preuve }))
    return true
  } catch {
    // Stockage plein ou refusé : la preuve n'est pas écrite, rien n'a été retiré.
    return false
  }
}

/**
 * Change l'étape ou le lien du constat enregistré de ce QR code SANS toucher à sa date de modification. Vrai si c'est
 * écrit ; null sans constat enregistré (rien n'est créé) ; faux si le navigateur refuse l'écriture.
 */
function modifierSansDater(
  jeton: string, champs: Readonly<{ etape: number } | { lien: LienBrouillonConstatDde }>, maintenant: number,
): boolean | null {
  const stockage = stockageLocal()
  if (!stockage) return false
  try {
    const cle = cleBrouillonConstatDde(jeton)
    // Changer d'étape ne retire rien : sur une page restée ouverte, un constat périmé garde son lien (non annulé) jusqu'à
    // la réponse suivante, qui le remplace avec ce que la page connaît, ou jusqu'à la purge d'une page qui s'ouvre (N1).
    const brouillon = 'etape' in champs ? examinerCle(stockage, cle, maintenant).brouillon : lireCle(stockage, cle, maintenant)
    if (!brouillon) return null
    stockage.setItem(cle, JSON.stringify({ ...brouillon, ...champs }))
    // Lien écrit par-dessus un autre (page qui n'a pas su qu'une autre en avait créé un) : la clé de suivi du lien
    // remplacé est perdue, il est annulé au mieux, comme celui d'un constat retiré de l'appareil.
    if ('lien' in champs && brouillon.lien && brouillon.lien.id !== champs.lien.id) annulerAuMieux(brouillon.lien, maintenant)
    return true
  } catch {
    return false
  }
}

/**
 * Garde l'étape affichée, SANS toucher à la date de modification : changer d'étape ou reprendre un constat ne repousse
 * pas son effacement. Sans constat enregistré (aucune réponse modifiée, ou constat périmé), rien n'est créé, et rien
 * n'est retiré : un constat périmé reste tel quel. Faux si le navigateur refuse l'écriture.
 */
export function enregistrerEtapeConstatDde(jeton: string, etape: number, maintenant: number = Date.now()): boolean {
  return modifierSansDater(jeton, { etape }, maintenant) !== false
}

/**
 * Garde le lien d'invitation de l'autre partie, qui vient d'être créé, SANS toucher à la date de modification : seule
 * une réponse modifiée date le constat (plan Signal'Eau, tâche 13). Sans constat enregistré, rien n'est créé : le lien
 * ne peut pas être gardé (faux). Faux aussi si le navigateur refuse l'écriture. Un AUTRE lien déjà gardé là, qui court
 * encore, est annulé au mieux : remplacé, plus personne ne pourrait lire sa réponse ni l'annuler (revue finale, I1).
 */
export function enregistrerLienConstatDde(jeton: string, lien: LienBrouillonConstatDde, maintenant: number = Date.now()): boolean {
  return modifierSansDater(jeton, { lien }, maintenant) === true
}

/**
 * Oublie VOLONTAIREMENT le lien `id` du constat de ce QR code (reprise faite après le PDF, annulation, lien expiré,
 * nouveau constat), sans toucher à la date de modification. Seul ce lien est oublié : si le constat en garde un autre
 * (créé depuis par une autre page ouverte sur le même constat), il reste, avec sa clé de suivi (revue finale, I1).
 * Vrai si plus rien n'est à faire (lien oublié, autre lien, aucun lien, aucun constat) ; faux si le navigateur refuse
 * l'écriture.
 */
export function oublierLienConstatDde(jeton: string, id: string, maintenant: number = Date.now()): boolean {
  const stockage = stockageLocal()
  if (!stockage) return false
  try {
    const cle = cleBrouillonConstatDde(jeton)
    const brouillon = lireCle(stockage, cle, maintenant)
    if (brouillon?.lien?.id === id) stockage.setItem(cle, JSON.stringify({ ...brouillon, lien: null }))
    return true
  } catch {
    return false
  }
}
